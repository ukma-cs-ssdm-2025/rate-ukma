import { Context, Effect, Layer, Schema, SchemaTransformation } from "effect";
import { SqlClient, SqlSchema, type Statement } from "effect/sql";
import {
	Course,
	Department,
	Enrollment,
	Faculty,
	Offering,
	OfferingTeachers,
	type PageOf,
	type PageRequest,
	Programme,
	ReviewCase,
	type ReviewCasePageOf,
	type ReviewCaseRequest,
	Term,
	toPage,
	type YearPageRequest,
} from "./lists.ts";

const Request = Schema.Struct({ after: Schema.Int, limit: Schema.Int });

/** pg returns bigint as a JS bigint; change numbers stay far below 2^53. */
const numbered = Schema.fieldsAssign({
	changeNo: Schema.BigInt.pipe(
		Schema.decodeTo(
			Schema.Int,
			SchemaTransformation.transform({ decode: Number, encode: BigInt }),
		),
	),
});

type Read<S extends Schema.Top> = (
	request: PageRequest,
) => Effect.Effect<PageOf<S["Type"]>>;

/** Each list in change-number order, removed rows included, so a reader
 *  applies removals as it syncs. */
export class ListReader extends Context.Service<
	ListReader,
	{
		terms: Read<typeof Term>;
		faculties: Read<typeof Faculty>;
		departments: Read<typeof Department>;
		programmes: Read<typeof Programme>;
		courses: Read<typeof Course>;
		offerings: Read<typeof Offering>;
		/** Each offering's linked teachers, of one academic year or all. */
		offeringTeachers: (
			request: YearPageRequest,
		) => Effect.Effect<PageOf<typeof OfferingTeachers.Type>>;
		/** Enrollments of one academic year's offerings, or all, each with
		 *  its student's identity. */
		enrollments: (
			request: YearPageRequest,
		) => Effect.Effect<PageOf<typeof Enrollment.Type>>;
		/** Cases of one status and kind, or all, with how many match. */
		reviewCases: (
			request: ReviewCaseRequest,
		) => Effect.Effect<ReviewCasePageOf>;
	}
>()("ukma-data/lists/ListReader") {
	static readonly layer = Layer.effect(
		ListReader,
		Effect.gen(function* () {
			const sql = yield* SqlClient.SqlClient;

			const findUpdatedAt = SqlSchema.findOne({
				Request: Schema.Void,
				Result: Schema.Struct({ at: Schema.NullOr(Schema.Date) }),
				execute: () => sql`
					SELECT max(finished_at) AS at FROM runs
					WHERE status = 'succeeded' AND source_part LIKE 'saz-courses:%'
				`,
			});

			const countCases = (matching: Statement.Fragment) =>
				SqlSchema.findOne({
					Request: Schema.Void,
					Result: Schema.Struct({ total: Schema.Int }),
					execute: () => sql`
						SELECT count(*)::int AS total FROM review_cases WHERE ${matching}
					`,
				})();

			const reader = <A extends { readonly changeNo: number }>(
				item: Schema.Decoder<A>,
				select: (after: number, rows: number) => Statement.Statement<object>,
			) => {
				const find = SqlSchema.findAll({
					Request,
					Result: item,
					execute: ({ after, limit }) => select(after, limit + 1),
				});

				return (request: PageRequest): Effect.Effect<PageOf<A>> =>
					Effect.all([find(request), findUpdatedAt()]).pipe(
						Effect.map(([rows, { at }]) => toPage(rows, request, at)),
						Effect.orDie,
					);
			};

			return ListReader.of({
				terms: reader(
					Term.pipe(numbered),
					(after, rows) => sql`
						SELECT id, code, academic_year AS "academicYear", season,
							change_no AS "changeNo"
						FROM terms
						WHERE change_no > ${after} ORDER BY change_no LIMIT ${rows}
					`,
				),
				faculties: reader(
					Faculty.pipe(numbered),
					(after, rows) => sql`
						SELECT id, name, saz_filter_id AS "sazFilterId",
							change_no AS "changeNo", removed_at AS "removedAt"
						FROM faculties
						WHERE change_no > ${after} ORDER BY change_no LIMIT ${rows}
					`,
				),
				departments: reader(
					Department.pipe(numbered),
					(after, rows) => sql`
						SELECT id, name, saz_filter_id AS "sazFilterId",
							faculty_id AS "facultyId", change_no AS "changeNo",
							removed_at AS "removedAt"
						FROM departments
						WHERE change_no > ${after} ORDER BY change_no LIMIT ${rows}
					`,
				),
				programmes: reader(
					Programme.pipe(numbered),
					(after, rows) => sql`
						SELECT id, name, level, saz_filter_id AS "sazFilterId",
							change_no AS "changeNo", removed_at AS "removedAt"
						FROM programmes
						WHERE change_no > ${after} ORDER BY change_no LIMIT ${rows}
					`,
				),
				courses: reader(
					Course.pipe(numbered),
					(after, rows) => sql`
						SELECT id, title, department_id AS "departmentId", level,
							merged_into AS "mergedInto", merge_source AS "mergeSource",
							change_no AS "changeNo",
							removed_at AS "removedAt"
						FROM courses
						WHERE change_no > ${after} ORDER BY change_no LIMIT ${rows}
					`,
				),
				offerings: reader(
					Offering.pipe(numbered),
					(after, rows) => sql`
						SELECT o.id, o.saz_code AS "sazCode",
							o.academic_year AS "academicYear", o.title,
							o.faculty_id AS "facultyId", o.department_id AS "departmentId",
							o.level, o.format, o.credits::float8 AS credits, o.hours,
							o.study_year AS "studyYear", o.status,
							o.is_practical AS "isPractical", o.annotation,
							o.max_students AS "maxStudents", o.max_groups AS "maxGroups",
							o.computed_max_students AS "computedMaxStudents",
							o.group_size_min AS "groupSizeMin",
							o.group_size_max AS "groupSizeMax",
							o.enrolled_active AS "enrolledActive",
							o.course_id AS "courseId",
							coalesce(t.terms, '[]') AS terms,
							coalesce(p.programmes, '[]') AS programmes,
							o.change_no AS "changeNo", o.removed_at AS "removedAt"
						FROM offerings o
						LEFT JOIN LATERAL (
							SELECT jsonb_agg(jsonb_build_object(
								'termId', ot.term_id, 'semesters', ot.semesters,
								'credits', ot.credits, 'hoursPerWeek', ot.hours_per_week,
								'lectureHours', ot.lecture_hours,
								'seminarHours', ot.seminar_hours,
								'practiceHours', ot.practice_hours, 'control', ot.control
							) ORDER BY ot.term_id) AS terms
							FROM offering_terms ot WHERE ot.offering_id = o.id
						) t ON true
						LEFT JOIN LATERAL (
							SELECT jsonb_agg(jsonb_build_object(
								'programmeId', op.programme_id, 'kind', op.kind
							) ORDER BY op.programme_id) AS programmes
							FROM offering_programmes op WHERE op.offering_id = o.id
						) p ON true
						WHERE o.change_no > ${after} ORDER BY o.change_no LIMIT ${rows}
					`,
				),
				offeringTeachers: ({ year, ...request }) =>
					reader(
						OfferingTeachers.pipe(numbered),
						(after, rows) => sql`
							SELECT o.id, o.saz_code AS "sazCode",
								o.academic_year AS "academicYear",
								coalesce(i.instructors, '[]') AS instructors,
								o.change_no AS "changeNo", o.removed_at AS "removedAt"
							FROM offerings o
							LEFT JOIN LATERAL (
								SELECT jsonb_agg(jsonb_build_object(
									'id', ins.id, 'lastName', ins.last_name,
									'firstName', ins.first_name, 'middleName', ins.middle_name,
									'email', ins.email, 'role', lower(oi.role)
								) ORDER BY ins.last_name, ins.first_name, ins.id) AS instructors
								FROM offering_instructors oi
								JOIN instructors ins ON ins.id = oi.instructor_id
								WHERE oi.offering_id = o.id
							) i ON true
							WHERE o.change_no > ${after}
								${year === 0 ? sql`` : sql`AND o.academic_year = ${year}`}
							ORDER BY o.change_no LIMIT ${rows}
						`,
					)(request),
				enrollments: ({ year, ...request }) =>
					reader(
						Enrollment.pipe(numbered),
						(after, rows) => sql`
							SELECT e.id, e.offering_id AS "offeringId", o.saz_code AS "sazCode",
								o.academic_year AS "academicYear",
								e.student_programme_id AS "programmeRecordId",
								jsonb_build_object(
									'id', s.id, 'email', s.email,
									'firstNameKey', s.first_name_key, 'fullName', s.full_name,
									'programme', sp.spec_name
								) AS student,
								e.kind, e.status, e.is_student_active AS "isStudentActive",
								e.is_forced AS "isForced", e.group_no AS "groupNo",
								e.grade AS "studyYear",
								e.change_no AS "changeNo", e.removed_at AS "removedAt"
							FROM enrollments e
							JOIN offerings o ON o.id = e.offering_id
							JOIN student_programmes sp ON sp.id = e.student_programme_id
							JOIN students s ON s.id = sp.student_id
							WHERE e.change_no > ${after}
								${year === 0 ? sql`` : sql`AND o.academic_year = ${year}`}
							ORDER BY e.change_no LIMIT ${rows}
						`,
					)(request),
				reviewCases: ({ status, kind, ...request }) => {
					const matching = sql.and([
						sql`change_no > ${request.after}`,
						...(status === undefined ? [] : [sql`status = ${status}`]),
						...(kind === undefined ? [] : [sql`kind = ${kind}`]),
					]);

					const page = reader(
						ReviewCase.pipe(numbered),
						(_after, rows) => sql`
							SELECT id, kind, subject_id AS "subjectId", candidates,
								safe_answer AS "safeAnswer", status,
								'run_' || run_id AS "runId", decision_id AS "decisionId",
								opened_at AS "openedAt", change_no AS "changeNo"
							FROM review_cases
							WHERE ${matching} ORDER BY change_no LIMIT ${rows}
						`,
					)(request);

					return Effect.all([page, countCases(matching)]).pipe(
						Effect.map(([rows, { total }]) => ({ ...rows, total })),
						Effect.orDie,
					);
				},
			});
		}),
	);
}
