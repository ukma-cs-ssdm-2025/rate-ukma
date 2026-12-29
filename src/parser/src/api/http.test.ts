import { assert, layer } from "@effect/vitest";
import { ConfigProvider, Effect, Layer, Redacted } from "effect";
import { NodeHttpServer } from "@effect/platform-node";
import {
	HttpClient,
	HttpClientRequest,
	HttpRouter,
	HttpServer,
} from "effect/http";
import { HttpApiError, HttpApiMiddleware, HttpApiTest } from "effect/http-api";
import { SqlClient } from "effect/sql";
import { ChangeLog } from "../changes/ChangeLog.ts";
import { CourseStore } from "../courses/CourseStore.ts";
import { TestDatabase, testDatabaseUrl } from "../db/testing.ts";
import { Keys } from "../keys/Keys.ts";
import type { Scope } from "../keys/scopes.ts";
import { ListReader } from "../lists/ListReader.ts";
import { studentEntry, studentsPage } from "../saz/studentsPage.fixture.ts";
import { StudentCaseStore } from "../students/StudentCaseStore.ts";
import { StatsReader } from "../stats/StatsReader.ts";
import { Api, ApiKeyAuth } from "./Api.ts";
import {
	ApiRoutes,
	AuthLive,
	CatalogApiHandlers,
	InstructorApiHandlers,
	StudentApiHandlers,
	ReviewApiHandlers,
	SystemApiHandlers,
} from "./http.ts";

const RefuseEveryKey = Layer.succeed(
	ApiKeyAuth,
	ApiKeyAuth.of({
		bearer: () => Effect.fail(new HttpApiError.Unauthorized({})),
	}),
);

const makeClient = HttpApiTest.groups(Api, ["system"]);

layer(
	Layer.mergeAll(SystemApiHandlers, RefuseEveryKey, HttpServer.layerServices),
)("GET /health", (it) => {
	it.effect("returns 200 without a key", () =>
		Effect.gen(function* () {
			const client = yield* makeClient;

			const response = yield* client.health({
				responseMode: "response-only",
			});

			assert.strictEqual(response.status, 200);
		}),
	);
});

const FROM_START = { after: 0, limit: 500 };

const FINISHED_AT = new Date("2031-09-01T10:00:00Z");

/** Invented catalog rows: three offerings, the second one removed after the
 *  third was added, so it comes last; two courses, the first merged into the
 *  second after both were added, so it comes last too. */
const seedRows = Effect.gen(function* () {
	const sql = yield* SqlClient.SqlClient;
	const next = sql`nextval('change_no_seq')`;

	const [run] = yield* sql<{ readonly id: bigint }>`
		INSERT INTO runs (source_part, status, finished_at)
		VALUES ('saz-courses:2031-32', 'succeeded', ${FINISHED_AT})
		RETURNING id
	`;

	const [snapshot] = yield* sql<{ readonly id: bigint }>`
		INSERT INTO page_snapshots (path, kind, content_hash, content, run_id)
		VALUES ('/course/930001', 'course', 'hash', '<html></html>', ${run?.id ?? 0n})
		RETURNING id
	`;

	yield* sql`
		INSERT INTO terms (id, code, academic_year, season, change_no)
		VALUES ('trm_fall', '2031-32-FALL', 2031, 'FALL', ${next})
	`;
	yield* sql`
		INSERT INTO faculties (id, name, change_no)
		VALUES ('fac_one', 'Факультет уявних наук', ${next})
	`;
	yield* sql`
		INSERT INTO departments (id, name, faculty_id, change_no)
		VALUES ('dep_one', 'Кафедра вигаданих систем', 'fac_one', ${next})
	`;
	yield* sql`
		INSERT INTO programmes (id, name, level, change_no)
		VALUES ('prg_one', 'Уявна інженерія', 'bachelor', ${next})
	`;

	for (const id of ["crs_a", "crs_b"]) {
		yield* sql`
			INSERT INTO courses (id, title, department_id, level, change_no)
			VALUES (${id}, 'Вигаданий курс 930001', 'dep_one', 'bachelor', ${next})
		`;
	}

	for (const code of ["930001", "930002", "930003"]) {
		yield* sql`
			INSERT INTO offerings (
				id, saz_code, academic_year, title, faculty_id, department_id, level,
				format, credits, hours, study_year, status, is_practical, saz_teachers,
				group_size_min, group_size_max, snapshot_id, change_no
			)
			VALUES (
				${`off_${code}`}, ${code}, 2031, ${`Вигаданий курс ${code}`}, 'fac_one',
				'dep_one', 'bachelor', '2015', 4.5, 135, 2, 'held', false,
				'Викладач Вигаданий', 10, 20, ${snapshot?.id ?? 0n}, ${next}
			)
		`;
	}

	yield* sql`
		INSERT INTO offering_terms (offering_id, term_id, semesters, credits, control)
		VALUES ('off_930001', 'trm_fall', '{1, 2}', 4.5, 'exam')
	`;
	yield* sql`
		INSERT INTO offering_programmes (offering_id, programme_id, kind)
		VALUES ('off_930001', 'prg_one', 'elective')
	`;
	yield* sql`
		UPDATE offerings
		SET removed_at = '2031-09-02T00:00:00Z', change_no = ${next}
		WHERE id = 'off_930002'
	`;
	yield* sql`
		UPDATE offerings SET course_id = 'crs_b' WHERE id = 'off_930001'
	`;
	yield* sql`
		UPDATE courses
		SET merged_into = 'crs_b', merge_source = 'decision', removed_at = '2031-09-02T00:00:00Z',
			change_no = ${next}
		WHERE id = 'crs_a'
	`;
});

const seed = Effect.gen(function* () {
	const changes = yield* ChangeLog;

	yield* changes.withTurn(seedRows);
});

const TestLive = Layer.mergeAll(
	CatalogApiHandlers,
	InstructorApiHandlers,
	StudentApiHandlers,
	ReviewApiHandlers,
	// serve's router stays out of the context, where HttpApiTest would add the
	// routes to it a second time.
	Layer.empty.pipe(Layer.provide(HttpRouter.serve(ApiRoutes))),
).pipe(
	Layer.provideMerge(
		Layer.mergeAll(
			ListReader.layer,
			CourseStore.layer,
			StudentCaseStore.layer,
			StatsReader.layer,
			AuthLive,
		),
	),
	Layer.provideMerge(NodeHttpServer.layerTest),
	Layer.provideMerge(Layer.effectDiscard(seed)),
	Layer.provideMerge(ChangeLog.layer),
	Layer.provideMerge(TestDatabase(testDatabaseUrl)),
	// The stats test expects the default interval, whatever the shell sets.
	Layer.provideMerge(
		ConfigProvider.layer(
			ConfigProvider.fromEnvRecord({ CRAWL_INTERVAL: "24 hours" }),
		),
	),
);

const clientAs = Effect.fnUntraced(function* (scopes: ReadonlyArray<Scope>) {
	const keys = yield* Keys;

	const key = yield* keys.create({
		name: "test reader",
		scopes,
		expiresInDays: 30,
		createdBy: null,
	});

	const client = yield* HttpApiTest.groups(Api, [
		"catalog",
		"instructors",
		"students",
		"review",
	]).pipe(
		Effect.provide(
			HttpApiMiddleware.layerClient(ApiKeyAuth, ({ next, request }) =>
				next(HttpClientRequest.bearerToken(request, Redacted.value(key.token))),
			),
		),
	);

	return { client, keyId: key.id, token: key.token };
});

layer(TestLive, { timeout: 30_000, excludeTestServices: true })(
	"list endpoints",
	(it) => {
		it.effect(
			"syncs offerings page by page in change-number order, removed rows included",
			() =>
				Effect.gen(function* () {
					const { client } = yield* clientAs(["catalog:read"]);

					const first = yield* client.catalog.offerings({
						query: { after: 0, limit: 2 },
					});

					const second = yield* client.catalog.offerings({
						query: { after: first.cursor, limit: 2 },
					});

					const last = yield* client.catalog.offerings({
						query: { after: second.cursor, limit: 2 },
					});

					assert.deepStrictEqual(
						[...first.items, ...second.items].map(({ id, removedAt }) => [
							id,
							removedAt?.toISOString() ?? null,
						]),
						[
							["off_930001", null],
							["off_930003", null],
							["off_930002", "2031-09-02T00:00:00.000Z"],
						],
					);
					assert.isTrue(first.hasMore);
					assert.isFalse(second.hasMore);
					assert.strictEqual(second.cursor, second.items.at(-1)?.changeNo);
					assert.deepStrictEqual(last.items, []);
					assert.strictEqual(last.cursor, second.cursor);
					assert.deepStrictEqual(first.dataUpdatedAt, FINISHED_AT);

					const [offering] = first.items;

					assert.deepStrictEqual(offering?.terms, [
						{
							termId: "trm_fall",
							semesters: [1, 2],
							credits: 4.5,
							hoursPerWeek: null,
							lectureHours: null,
							seminarHours: null,
							practiceHours: null,
							control: "exam",
						},
					]);
					assert.deepStrictEqual(offering?.programmes, [
						{ programmeId: "prg_one", kind: "elective" },
					]);
					assert.strictEqual(offering?.credits, 4.5);
					assert.deepStrictEqual(
						[...first.items, ...second.items].map(({ courseId }) => courseId),
						["crs_b", null, null],
					);
					assert.notProperty(offering, "sazTeachers");
				}),
		);

		it.effect(
			"serves linked teachers on their own route, only to a key with instructors:read",
			() =>
				Effect.gen(function* () {
					const sql = yield* SqlClient.SqlClient;
					const changes = yield* ChangeLog;

					yield* changes.withTurn(
						Effect.gen(function* () {
							const [snapshot] = yield* sql<{ readonly id: bigint }>`
								SELECT id FROM page_snapshots LIMIT 1
							`;

							yield* sql`
								INSERT INTO instructors (
									id, smart_id, last_name, first_name, email, row_hash,
									snapshot_id, change_no
								)
								VALUES (
									'ins_one', 7101, 'Вигаданенко', 'Марта', 'm.v@example.edu',
									'hash', ${snapshot?.id ?? 0n}, nextval('change_no_seq')
								)
							`;
							yield* sql`
								INSERT INTO offering_instructors (offering_id, instructor_id, role)
								VALUES ('off_930001', 'ins_one', 'LECTURER_AND_PRACTICE_TEACHER')
							`;
						}),
					);

					const catalogOnly = yield* clientAs(["catalog:read"]);

					const plain = yield* catalogOnly.client.catalog.offerings({
						query: FROM_START,
					});

					assert.isTrue(plain.items.every((item) => !("instructors" in item)));

					const denied = yield* Effect.flip(
						catalogOnly.client.instructors.offeringTeachers({
							query: { ...FROM_START, year: 0 },
						}),
					);

					assert.strictEqual(denied._tag, "Forbidden");

					const both = yield* clientAs(["catalog:read", "instructors:read"]);

					assert.deepStrictEqual(
						yield* both.client.catalog.offerings({ query: FROM_START }),
						plain,
					);

					const staff = yield* clientAs(["instructors:read"]);

					const page = yield* staff.client.instructors.offeringTeachers({
						query: { ...FROM_START, year: 2031 },
					});

					assert.deepStrictEqual(
						page.items.map(({ id, sazCode, academicYear, instructors }) => [
							id,
							sazCode,
							academicYear,
							instructors,
						]),
						[
							[
								"off_930001",
								"930001",
								2031,
								[
									{
										id: "ins_one",
										lastName: "Вигаданенко",
										firstName: "Марта",
										middleName: null,
										email: "m.v@example.edu",
										role: "lecturer_and_practice_teacher",
									},
								],
							],
							["off_930003", "930003", 2031, []],
							["off_930002", "930002", 2031, []],
						],
					);

					const otherYear = yield* staff.client.instructors.offeringTeachers({
						query: { ...FROM_START, year: 2030 },
					});

					assert.deepStrictEqual(otherYear.items, []);

					const catalogDenied = yield* Effect.flip(
						staff.client.catalog.offerings({ query: FROM_START }),
					);

					assert.strictEqual(catalogDenied._tag, "Forbidden");
				}),
		);

		it.effect("serves each reference list above the saved number", () =>
			Effect.gen(function* () {
				const { client } = yield* clientAs(["catalog:read"]);

				const terms = yield* client.catalog.terms({ query: FROM_START });

				const faculties = yield* client.catalog.faculties({
					query: { ...FROM_START, after: terms.cursor },
				});

				const departments = yield* client.catalog.departments({
					query: FROM_START,
				});

				const programmes = yield* client.catalog.programmes({
					query: FROM_START,
				});

				assert.deepStrictEqual(
					terms.items.map(({ code }) => code),
					["2031-32-FALL"],
				);
				assert.deepStrictEqual(
					faculties.items.map(({ id }) => id),
					["fac_one"],
				);
				assert.strictEqual(departments.items[0]?.facultyId, "fac_one");
				assert.strictEqual(programmes.items[0]?.level, "bachelor");
			}),
		);

		it.effect(
			"counts each year's offerings, courses, students and teacher share",
			() =>
				Effect.gen(function* () {
					const sql = yield* SqlClient.SqlClient;
					const changes = yield* ChangeLog;
					const next = sql`nextval('change_no_seq')`;

					yield* changes.withTurn(
						Effect.gen(function* () {
							yield* sql`
								INSERT INTO students (id, full_name, snapshot_id, change_no)
								SELECT 'stu_one', 'Студент Вигаданий', snapshot_id, ${next}
								FROM offerings WHERE id = 'off_930001'
							`;
							yield* sql`
								INSERT INTO student_programmes (
									id, saz_cdoc, student_id, spec_name, snapshot_id, change_no
								)
								SELECT 'spr_one', '990001', 'stu_one', 'Уявна інженерія',
									snapshot_id, ${next}
								FROM offerings WHERE id = 'off_930001'
							`;
							yield* sql`
								INSERT INTO enrollments (
									offering_id, student_programme_id, kind, status,
									is_student_active, is_forced, grade, change_no
								)
								VALUES ('off_930001', 'spr_one', 'elective', 'enrolled',
									true, false, 2, ${next})
							`;
							// Neither an unenrolled nor a removed enrollment counts.
							yield* sql`
								INSERT INTO student_programmes (
									id, saz_cdoc, student_id, spec_name, snapshot_id, change_no
								)
								SELECT 'spr_two', '990002', 'stu_one', 'Уявна інженерія',
									snapshot_id, ${next}
								FROM offerings WHERE id = 'off_930001'
							`;
							yield* sql`
								INSERT INTO enrollments (
									offering_id, student_programme_id, kind, status,
									is_student_active, is_forced, grade, change_no
								)
								VALUES ('off_930003', 'spr_one', 'elective', 'unenrolled',
									true, false, 2, ${next}),
									('off_930001', 'spr_two', 'elective', 'enrolled',
									true, false, 2, ${next})
							`;
							yield* sql`
								UPDATE enrollments SET removed_at = now(), change_no = ${next}
								WHERE student_programme_id = 'spr_two'
							`;
							yield* sql`
								INSERT INTO courses (
									id, title, department_id, level, merged_into, merge_source,
									change_no
								)
								VALUES ('crs_rule', 'Вигаданий курс 930009', 'dep_one',
									'bachelor', 'crs_b', 'rule', ${next})
							`;
							yield* sql`
								INSERT INTO review_cases (
									kind, subject_id, candidates, safe_answer, status, change_no
								)
								VALUES
									('student_match', 'stu_one', '[]', '{}', 'open', ${next}),
									('course_match', 'crs_b', '[]', '{}', 'obsolete', ${next})
							`;
							yield* sql`
								UPDATE offerings SET saz_teachers = ' ', change_no = ${next}
								WHERE id = 'off_930003'
							`;
						}),
					);
					// A later smart.ukma run is not a САЗ crawl.
					yield* sql`
						INSERT INTO runs (source_part, status, finished_at)
						VALUES ('smart-ukma:teachers', 'failed', ${new Date("2031-09-03T00:00:00Z")})
					`;

					const { client } = yield* clientAs(["catalog:read"]);
					const before = Date.now();
					const stats = yield* client.catalog.stats();

					assert.deepStrictEqual(stats.years, [
						{
							academicYear: 2031,
							offerings: 2,
							courses: 1,
							students: 1,
							enrollments: 1,
							teacherShare: 0.5,
						},
					]);
					assert.deepStrictEqual(stats.mergedCourses, {
						rule: 1,
						decision: 1,
					});
					assert.deepStrictEqual(stats.openReviewCases, {
						courseMatch: 0,
						instructorMatch: 0,
						studentMatch: 1,
						removalsHeld: 0,
					});
					assert.deepStrictEqual(stats.lastCrawl, {
						finishedAt: FINISHED_AT,
						status: "succeeded",
					});

					// The seeded run started at insert, so the next one is a day later.
					const nextIn = stats.nextCrawlAt.getTime() - before;
					const day = 24 * 60 * 60 * 1000;

					assert.isTrue(nextIn > day - 60_000 && nextIn <= day, `${nextIn}`);

					yield* sql`
						INSERT INTO runs (source_part, status, started_at, finished_at)
						VALUES ('saz-courses:2032-33', 'failed', now() + interval '1 minute', now())
					`;

					const failed = yield* client.catalog.stats();

					yield* sql`DELETE FROM runs WHERE source_part = 'saz-courses:2032-33'`;

					// A failed run is due at once only for a worker that restarts.
					assert.isAbove(failed.nextCrawlAt.getTime() - before, day - 60_000);

					// The later tests read the courses, review cases and runs.
					yield* changes.withTurn(
						Effect.gen(function* () {
							yield* sql`DELETE FROM review_cases`;
							yield* sql`DELETE FROM courses WHERE id = 'crs_rule'`;
							yield* sql`
								DELETE FROM runs WHERE source_part LIKE 'smart-ukma:%'
							`;
						}),
					);
				}),
		);

		it.effect(
			"syncs courses in change-number order, merged ones included",
			() =>
				Effect.gen(function* () {
					const { client } = yield* clientAs(["catalog:read"]);

					const page = yield* client.catalog.courses({ query: FROM_START });

					assert.deepStrictEqual(
						page.items.map(({ id, mergedInto, mergeSource, removedAt }) => [
							id,
							mergedInto,
							mergeSource,
							removedAt?.toISOString() ?? null,
						]),
						[
							["crs_b", null, null, null],
							["crs_a", "crs_b", "decision", "2031-09-02T00:00:00.000Z"],
						],
					);
					assert.deepStrictEqual(
						page.items.map(({ title, departmentId, level }) => [
							title,
							departmentId,
							level,
						]),
						[
							["Вигаданий курс 930001", "dep_one", "bachelor"],
							["Вигаданий курс 930001", "dep_one", "bachelor"],
						],
					);
					assert.strictEqual(page.cursor, page.items.at(-1)?.changeNo);
				}),
		);

		it.effect(
			"lets review:read or review:decide list cases and audits the row count",
			() =>
				Effect.gen(function* () {
					const sql = yield* SqlClient.SqlClient;
					const changes = yield* ChangeLog;

					yield* changes.withTurn(sql`
						INSERT INTO review_cases (
							kind, subject_id, candidates, safe_answer, run_id, change_no
						)
						SELECT 'removals_held', 'run_' || id,
							'{"offeringIds": ["off_930001"]}', '{"removals": "held"}', id,
							nextval('change_no_seq')
						FROM runs
					`);

					const catalog = yield* clientAs(["catalog:read"]);

					const error = yield* Effect.flip(
						catalog.client.review.reviewCases({ query: FROM_START }),
					);

					assert.strictEqual(error._tag, "Forbidden");

					for (const scopes of [["review:read"], ["review:decide"]] as const) {
						const reader = yield* clientAs(scopes);

						const page = yield* reader.client.review.reviewCases({
							query: FROM_START,
						});

						assert.deepStrictEqual(
							page.items.map(({ kind, candidates, runId }) => ({
								kind,
								candidates,
								runId: runId?.startsWith("run_"),
							})),
							[
								{
									kind: "removals_held",
									candidates: { offeringIds: ["off_930001"] },
									runId: true,
								},
							],
						);

						const audit = yield* sql<{
							readonly route: string;
							readonly rowCount: number;
						}>`
							SELECT route, row_count AS "rowCount" FROM audit_log
							WHERE key_id = ${reader.keyId} AND action = 'request'
						`;

						assert.deepStrictEqual(audit, [
							{ route: "GET /v1/review-cases", rowCount: 1 },
						]);
					}
				}),
		);

		it.effect(
			"filters review cases by status and kind and counts every match",
			() =>
				Effect.gen(function* () {
					const sql = yield* SqlClient.SqlClient;
					const changes = yield* ChangeLog;

					const [{ after }] = yield* sql<{ readonly after: number }>`
						SELECT coalesce(max(change_no), 0)::int AS after FROM review_cases
					`;

					yield* changes.withTurn(sql`
						INSERT INTO review_cases (
							kind, subject_id, candidates, safe_answer, status, change_no
						)
						SELECT kind, 'sub_' || n, '[]', '{}', status,
							nextval('change_no_seq')
						FROM (VALUES
							(1, 'student_match', 'open'),
							(2, 'student_match', 'open'),
							(3, 'student_match', 'open'),
							(4, 'course_match', 'open'),
							(5, 'student_match', 'decided')
						) AS c (n, kind, status)
					`);

					const reviewer = yield* clientAs(["review:decide"]);

					const openStudents = yield* reviewer.client.review.reviewCases({
						query: { after, limit: 2, status: "open", kind: "student_match" },
					});

					assert.deepStrictEqual(
						openStudents.items.map(({ subjectId }) => subjectId),
						["sub_1", "sub_2"],
					);
					assert.isTrue(openStudents.hasMore);
					assert.strictEqual(openStudents.total, 3);

					const open = yield* reviewer.client.review.reviewCases({
						query: { after, limit: 500, status: "open" },
					});

					assert.deepStrictEqual(
						open.items.map(({ kind }) => kind),
						["student_match", "student_match", "student_match", "course_match"],
					);
					assert.strictEqual(open.total, 4);

					const all = yield* reviewer.client.review.reviewCases({
						query: { after, limit: 500 },
					});

					assert.strictEqual(all.total, 5);
					assert.strictEqual(all.items.length, 5);
				}),
		);

		it.effect(
			"needs review:decide to merge or unmerge a course and answers 404 or 409",
			() =>
				Effect.gen(function* () {
					const catalog = yield* clientAs(["catalog:read"]);

					const denied = yield* Effect.flip(
						catalog.client.review.unmergeCourse({ params: { id: "crs_a" } }),
					);

					assert.strictEqual(denied._tag, "Forbidden");

					const { client } = yield* clientAs(["review:decide", "catalog:read"]);

					yield* client.review.unmergeCourse({ params: { id: "crs_a" } });

					const missing = yield* Effect.flip(
						client.review.mergeCourse({
							params: { id: "crs_missing" },
							payload: { into: "crs_b" },
						}),
					);

					const self = yield* Effect.flip(
						client.review.mergeCourse({
							params: { id: "crs_a" },
							payload: { into: "crs_a" },
						}),
					);

					assert.strictEqual(missing._tag, "CourseNotFound");
					assert.deepInclude(self, { reason: "same_course" });

					yield* client.review.mergeCourse({
						params: { id: "crs_a" },
						payload: { into: "crs_b" },
					});

					const page = yield* client.catalog.courses({ query: FROM_START });

					assert.deepInclude(page.items.at(-1), {
						id: "crs_a",
						mergedInto: "crs_b",
						mergeSource: "decision",
					});
				}),
		);

		it.effect("refuses a bad `after` or `limit` with 400", () =>
			Effect.gen(function* () {
				const { token } = yield* clientAs(["catalog:read"]);
				const http = yield* HttpClient.HttpClient;
				const statuses: Array<number> = [];

				for (const query of [
					"after=-1",
					"after=1.5",
					"after=abc",
					"limit=0",
					"limit=1001",
					"limit=abc",
				]) {
					const response = yield* http.execute(
						HttpClientRequest.get(`/v1/offerings?${query}`).pipe(
							HttpClientRequest.bearerToken(Redacted.value(token)),
						),
					);

					statuses.push(response.status);
				}

				assert.deepStrictEqual(statuses, [400, 400, 400, 400, 400, 400]);
			}),
		);

		it.effect(
			"reads a student_match case with both people and closes it as the same person",
			() =>
				Effect.gen(function* () {
					const sql = yield* SqlClient.SqlClient;
					const changes = yield* ChangeLog;
					const next = sql`nextval('change_no_seq')`;

					// One student: an older record, then a newer one with another
					// surname that joined by email and first name.
					yield* changes.withTurn(
						Effect.gen(function* () {
							const pages = [
								[
									"older",
									studentsPage(
										studentEntry({
											cdoc: 600201,
											name: "Вигадана Олена Петрівна",
											grade: 2,
										}),
									),
								],
								[
									"newer",
									studentsPage(
										studentEntry({
											cdoc: 600202,
											name: "Зразкова Олена Петрівна",
											grade: 1,
											isStudentActive: false,
										}),
									),
								],
							] as const;

							for (const [label, content] of pages) {
								yield* sql`
									INSERT INTO page_snapshots (path, kind, content_hash, content, run_id)
									SELECT ${`/students/${label}`}, 'students', ${label}, ${content}, id
									FROM runs LIMIT 1
								`;
							}

							yield* sql`
								INSERT INTO students (id, full_name, snapshot_id, change_no)
								SELECT 'stu_case', 'Зразкова Олена Петрівна', id, ${next}
								FROM page_snapshots WHERE path = '/students/newer'
							`;
							yield* sql`
								INSERT INTO student_programmes (
									id, saz_cdoc, student_id, spec_name, programme_id,
									snapshot_id, change_no
								)
								SELECT 'spr_older', '600201', 'stu_case', 'Вигадана інженерія',
									'prg_one', id, ${next}
								FROM page_snapshots WHERE path = '/students/older'
							`;
							yield* sql`
								INSERT INTO student_programmes (
									id, saz_cdoc, student_id, spec_name, snapshot_id, change_no
								)
								SELECT 'spr_newer', '600202', 'stu_case', 'Вигадана інженерія',
									id, ${next}
								FROM page_snapshots WHERE path = '/students/newer'
							`;
							yield* sql`
								INSERT INTO review_cases (
									id, kind, subject_id, candidates, safe_answer, change_no
								)
								VALUES ('rev_case', 'student_match', 'spr_newer',
									'{"studentIds": ["stu_case"]}', '{"studentId": "stu_case"}',
									${next})
							`;
						}),
					);

					const catalog = yield* clientAs(["catalog:read"]);

					const denied = yield* Effect.flip(
						catalog.client.review.studentCase({ params: { id: "rev_case" } }),
					);

					assert.strictEqual(denied._tag, "Forbidden");

					const reader = yield* clientAs(["review:read"]);

					const readDetails = yield* reader.client.review.studentCase({
						params: { id: "rev_case" },
					});

					assert.strictEqual(readDetails.status, "open");

					const readerDenied = yield* Effect.flip(
						reader.client.review.decideCase({
							params: { id: "rev_case" },
							payload: { decision: "same_person" },
						}),
					);

					assert.strictEqual(readerDenied._tag, "Forbidden");

					const { client, keyId, token } = yield* clientAs(["review:decide"]);

					const details = yield* client.review.studentCase({
						params: { id: "rev_case" },
					});

					assert.deepInclude(details, {
						status: "open",
						joinedStudentId: "stu_case",
					});
					assert.deepStrictEqual(details.record, {
						studentId: "stu_case",
						recordId: "spr_newer",
						firstName: "Олена",
						lastName: "Зразкова",
						middleName: "Петрівна",
						programme: "Вигадана інженерія",
						studyYear: 1,
						status: "inactive",
					});
					assert.deepStrictEqual(details.candidates, [
						{
							studentId: "stu_case",
							recordId: "spr_older",
							firstName: "Олена",
							lastName: "Вигадана",
							middleName: "Петрівна",
							programme: "Уявна інженерія",
							studyYear: 2,
							status: "active",
						},
					]);

					const http = yield* HttpClient.HttpClient;

					const split = yield* http.execute(
						HttpClientRequest.post("/v1/review-cases/rev_case/decide").pipe(
							HttpClientRequest.bearerToken(Redacted.value(token)),
							HttpClientRequest.bodyJsonUnsafe({ decision: "split" }),
						),
					);

					assert.strictEqual(split.status, 400);

					yield* client.review.decideCase({
						params: { id: "rev_case" },
						payload: { decision: "same_person" },
					});

					const again = yield* Effect.flip(
						client.review.decideCase({
							params: { id: "rev_case" },
							payload: { decision: "same_person" },
						}),
					);

					const missing = yield* Effect.flip(
						client.review.studentCase({ params: { id: "rev_missing" } }),
					);

					assert.deepInclude(again, { reason: "not_open" });
					assert.strictEqual(missing._tag, "ReviewCaseNotFound");

					const closed = yield* client.review.studentCase({
						params: { id: "rev_case" },
					});

					assert.strictEqual(closed.status, "decided");

					const audit = yield* sql<{
						readonly targetId: string;
						readonly relatedId: string;
					}>`
						SELECT target_id AS "targetId", related_id AS "relatedId"
						FROM audit_log
						WHERE key_id = ${keyId} AND action = 'student_case_decided'
					`;

					assert.deepStrictEqual(audit, [
						{ targetId: "rev_case", relatedId: "stu_case" },
					]);
				}),
		);
	},
);

// Its own database: the students it adds would change the totals other
// list tests count.
layer(TestLive, { timeout: 30_000, excludeTestServices: true })(
	"enrollments endpoint",
	(it) => {
		it.effect(
			"serves enrollments with their students, removed ones included, only to a key with students:read",
			() =>
				Effect.gen(function* () {
					const sql = yield* SqlClient.SqlClient;
					const changes = yield* ChangeLog;
					const next = sql`nextval('change_no_seq')`;

					yield* changes.withTurn(
						Effect.gen(function* () {
							const [snapshot] = yield* sql<{ readonly id: bigint }>`
								SELECT id FROM page_snapshots LIMIT 1
							`;

							const snapshotId = snapshot?.id ?? 0n;

							for (const [n, email, key, name] of [
								[
									"1",
									"o.vyhadana@example.edu",
									"олена",
									"Вигадана Олена Петрівна",
								],
								["2", null, null, "Уявний Іван Іванович"],
							] as const) {
								yield* sql`
									INSERT INTO students (
										id, email, first_name_key, full_name, snapshot_id, change_no
									)
									VALUES (
										${`stu_${n}`}, ${email}, ${key}, ${name}, ${snapshotId}, ${next}
									)
								`;
								yield* sql`
									INSERT INTO student_programmes (
										id, saz_cdoc, student_id, spec_name, programme_id,
										snapshot_id, change_no
									)
									VALUES (
										${`spr_${n}`}, ${`9900${n}`}, ${`stu_${n}`}, 'Уявна інженерія',
										'prg_one', ${snapshotId}, ${next}
									)
								`;
							}

							for (const [n, offering, forced] of [
								["1", "off_930001", false],
								["2", "off_930001", true],
								["3", "off_930003", false],
							] as const) {
								yield* sql`
									INSERT INTO enrollments (
										id, offering_id, student_programme_id, kind, status,
										is_student_active, is_forced, grade, change_no
									)
									VALUES (
										${`enr_${n}`}, ${offering}, ${n === "2" ? "spr_2" : "spr_1"},
										'elective', 'enrolled', true, ${forced}, 2, ${next}
									)
								`;
							}

							yield* sql`
								UPDATE enrollments
								SET removed_at = '2031-10-01T00:00:00Z', change_no = ${next}
								WHERE id = 'enr_1'
							`;
						}),
					);

					const catalog = yield* clientAs(["catalog:read", "instructors:read"]);

					const denied = yield* Effect.flip(
						catalog.client.students.enrollments({
							query: { ...FROM_START, year: 0 },
						}),
					);

					assert.strictEqual(denied._tag, "Forbidden");

					const reader = yield* clientAs(["students:read"]);

					const first = yield* reader.client.students.enrollments({
						query: { after: 0, limit: 2, year: 2031 },
					});

					const rest = yield* reader.client.students.enrollments({
						query: { after: first.cursor, limit: 2, year: 2031 },
					});

					assert.isTrue(first.hasMore);
					assert.isFalse(rest.hasMore);
					assert.deepStrictEqual(
						[...first.items, ...rest.items].map(
							({ id, sazCode, isForced, removedAt }) => [
								id,
								sazCode,
								isForced,
								removedAt?.toISOString() ?? null,
							],
						),
						[
							["enr_2", "930001", true, null],
							["enr_3", "930003", false, null],
							["enr_1", "930001", false, "2031-10-01T00:00:00.000Z"],
						],
					);
					assert.deepStrictEqual(rest.items[0]?.student, {
						id: "stu_1",
						email: "o.vyhadana@example.edu",
						firstNameKey: "олена",
						fullName: "Вигадана Олена Петрівна",
						programme: "Уявна інженерія",
					});
					assert.strictEqual(first.items[0]?.programmeRecordId, "spr_2");
					assert.strictEqual(first.items[0]?.studyYear, 2);
					assert.isNull(first.items[0]?.student.email);

					const otherYear = yield* reader.client.students.enrollments({
						query: { ...FROM_START, year: 2030 },
					});

					assert.deepStrictEqual(otherYear.items, []);

					const [audit] = yield* sql<{ readonly rows: number }>`
						SELECT row_count AS rows FROM audit_log
						WHERE key_id = ${reader.keyId} AND action = 'request'
						ORDER BY id LIMIT 1
					`;

					assert.strictEqual(audit?.rows, 2);

					const catalogDenied = yield* Effect.flip(
						reader.client.catalog.offerings({ query: FROM_START }),
					);

					assert.strictEqual(catalogDenied._tag, "Forbidden");
				}),
		);
	},
);
