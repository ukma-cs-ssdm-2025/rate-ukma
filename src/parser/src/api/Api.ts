import { Context, type Effect, Schema } from "effect";
import {
	HttpApi,
	HttpApiEndpoint,
	HttpApiError,
	HttpApiGroup,
	HttpApiMiddleware,
	HttpApiSchema,
	HttpApiSecurity,
	OpenApi,
} from "effect/http-api";
import { CourseDecisionRefused, CourseNotFound } from "../courses/decisions.ts";
import { Scope } from "../keys/scopes.ts";
import {
	ReviewCaseNotFound,
	ReviewCaseRefused,
	StudentCase,
} from "../students/cases.ts";
import {
	Course,
	Department,
	Enrollment,
	Faculty,
	Offering,
	OfferingTeachers,
	Page,
	PageQuery,
	Programme,
	ReviewCasePage,
	ReviewCaseQuery,
	Term,
	YearPageQuery,
} from "../lists/lists.ts";
import { Stats } from "../stats/stats.ts";

/** The key behind a request that passed `ApiKeyAuth`. */
export class Caller extends Context.Service<
	Caller,
	{
		readonly keyId: string;
		readonly scopes: ReadonlyArray<Scope>;
		readonly expiresAt: Date;
		/** Rows the response returns, for the audit row. */
		countRows(rows: number): Effect.Effect<void>;
	}
>()("ukma-data/api/Caller") {}

/** The scopes an endpoint behind `ApiKeyAuth` needs, all of them. An endpoint
 *  with neither this annotation nor `RequiredAnyScopes` refuses every key. */
export class RequiredScopes extends Context.Service<
	RequiredScopes,
	ReadonlyArray<Scope>
>()("ukma-data/api/RequiredScopes") {}

/** The scopes an endpoint behind `ApiKeyAuth` needs at least one of, as a
 *  reader may hold either the read or the decide scope. */
export class RequiredAnyScopes extends Context.Service<
	RequiredAnyScopes,
	ReadonlyArray<Scope>
>()("ukma-data/api/RequiredAnyScopes") {}

/** `Authorization: Bearer ukd_...`. An unknown, revoked or expired key or a
 *  wrong secret gets 401; a valid key without a required scope gets 403.
 *  Every request whose key exists writes one audit row, a refused one with
 *  its reason. */
export class ApiKeyAuth extends HttpApiMiddleware.Service<
	ApiKeyAuth,
	{ provides: Caller }
>()("ukma-data/api/ApiKeyAuth", {
	security: { bearer: HttpApiSecurity.bearer },
	error: [HttpApiError.Unauthorized, HttpApiError.Forbidden],
}) {}

export class SystemApi extends HttpApiGroup.make("system", {
	topLevel: true,
})
	.add(
		HttpApiEndpoint.get("health", "/health", {
			success: HttpApiSchema.Empty(200),
		}).annotate(OpenApi.Summary, "Liveness probe, keyless"),
	)
	.annotate(OpenApi.Description, "Probes") {}

export const CurrentKey = Schema.Struct({
	id: Schema.String,
	scopes: Schema.Array(Scope),
	expiresAt: Schema.String,
});

export class KeyApi extends HttpApiGroup.make("key")
	.add(
		HttpApiEndpoint.get("current", "/key", { success: CurrentKey })
			.annotate(RequiredScopes, [])
			.annotate(OpenApi.Summary, "The calling key's id, scopes and expiry"),
	)
	.annotate(OpenApi.Description, "The calling key")
	.middleware(ApiKeyAuth)
	.prefix("/v1") {}

export class CatalogApi extends HttpApiGroup.make("catalog")
	.add(
		HttpApiEndpoint.get("terms", "/terms", {
			query: PageQuery,
			success: Page(Term, "TermPage"),
		}).annotate(OpenApi.Summary, "Terms"),
		HttpApiEndpoint.get("faculties", "/faculties", {
			query: PageQuery,
			success: Page(Faculty, "FacultyPage"),
		}).annotate(OpenApi.Summary, "Faculties"),
		HttpApiEndpoint.get("departments", "/departments", {
			query: PageQuery,
			success: Page(Department, "DepartmentPage"),
		}).annotate(OpenApi.Summary, "Departments"),
		HttpApiEndpoint.get("programmes", "/programmes", {
			query: PageQuery,
			success: Page(Programme, "ProgrammePage"),
		}).annotate(OpenApi.Summary, "Programmes"),
		HttpApiEndpoint.get("courses", "/courses", {
			query: PageQuery,
			success: Page(Course, "CoursePage"),
		}).annotate(
			OpenApi.Summary,
			"Courses, each grouping offerings of one subject across years",
		),
		HttpApiEndpoint.get("offerings", "/offerings", {
			query: PageQuery,
			success: Page(Offering, "OfferingPage"),
		}).annotate(
			OpenApi.Summary,
			"Offerings, each with its terms and programmes",
		),
		HttpApiEndpoint.get("stats", "/stats", { success: Stats }).annotate(
			OpenApi.Summary,
			"Totals per academic year, merged courses, open review cases and the crawl schedule",
		),
	)
	.annotate(
		OpenApi.Description,
		"Reference lists, courses, offerings and their totals: `catalog:read`",
	)
	.annotateEndpoints(RequiredScopes, ["catalog:read"])
	.middleware(ApiKeyAuth)
	.prefix("/v1") {}

export class InstructorApi extends HttpApiGroup.make("instructors")
	.add(
		HttpApiEndpoint.get("offeringTeachers", "/offerings/instructors", {
			query: YearPageQuery,
			success: Page(OfferingTeachers, "OfferingTeachersPage"),
		}).annotate(
			OpenApi.Summary,
			"Each offering's smart.ukma teachers with their emails and roles",
		),
	)
	.annotate(
		OpenApi.Description,
		"Teachers linked to offerings, with emails: `instructors:read`",
	)
	.annotateEndpoints(RequiredScopes, ["instructors:read"])
	.middleware(ApiKeyAuth)
	.prefix("/v1") {}

export class StudentApi extends HttpApiGroup.make("students")
	.add(
		HttpApiEndpoint.get("enrollments", "/enrollments", {
			query: YearPageQuery,
			success: Page(Enrollment, "EnrollmentPage"),
		}).annotate(
			OpenApi.Summary,
			"Enrollments of the year's offerings, each with its student's identity",
		),
	)
	.annotate(
		OpenApi.Description,
		"Students and their enrollments, with personal data: `students:read`",
	)
	.annotateEndpoints(RequiredScopes, ["students:read"])
	.middleware(ApiKeyAuth)
	.prefix("/v1") {}

export class ReviewApi extends HttpApiGroup.make("review")
	.add(
		HttpApiEndpoint.get("reviewCases", "/review-cases", {
			query: ReviewCaseQuery,
			success: ReviewCasePage,
		})
			.annotate(
				OpenApi.Summary,
				"Review cases with their safe answers, optionally of one status and kind, with how many match",
			)
			.annotate(RequiredAnyScopes, ["review:read", "review:decide"]),
		HttpApiEndpoint.get("studentCase", "/review-cases/:id", {
			params: { id: Schema.String },
			success: StudentCase,
			error: [ReviewCaseNotFound, ReviewCaseRefused],
		})
			.annotate(
				OpenApi.Summary,
				"A `student_match` case with each person's name, programme, study year and status",
			)
			.annotate(RequiredAnyScopes, ["review:read", "review:decide"]),
		HttpApiEndpoint.post("decideCase", "/review-cases/:id/decide", {
			params: { id: Schema.String },
			payload: Schema.Struct({
				decision: Schema.Literal("same_person").annotate({
					description:
						"The record is the student it joined; the only decision for now",
				}),
			}),
			success: HttpApiSchema.NoContent,
			error: [ReviewCaseNotFound, ReviewCaseRefused],
		})
			.annotate(
				OpenApi.Summary,
				"Close an open `student_match` case: the record is the student it joined",
			)
			.annotate(RequiredScopes, ["review:decide"]),
		HttpApiEndpoint.post("mergeCourse", "/courses/:id/merge", {
			params: { id: Schema.String },
			payload: Schema.Struct({ into: Schema.String }),
			success: HttpApiSchema.NoContent,
			error: [CourseNotFound, CourseDecisionRefused],
		})
			.annotate(
				OpenApi.Summary,
				"Merge a course into another of its level; the course rule keeps the decision",
			)
			.annotate(RequiredScopes, ["review:decide"]),
		HttpApiEndpoint.post("unmergeCourse", "/courses/:id/unmerge", {
			params: { id: Schema.String },
			success: HttpApiSchema.NoContent,
			error: [CourseNotFound, CourseDecisionRefused],
		})
			.annotate(
				OpenApi.Summary,
				"Undo a course's merge; it takes back the offerings of its title, department and level",
			)
			.annotate(RequiredScopes, ["review:decide"]),
	)
	.annotate(
		OpenApi.Description,
		"Review cases: `review:read` or `review:decide`; decisions: `review:decide`",
	)
	.middleware(ApiKeyAuth)
	.prefix("/v1") {}

export class Api extends HttpApi.make("ukma-data")
	.add(SystemApi)
	.add(KeyApi)
	.add(CatalogApi)
	.add(InstructorApi)
	.add(StudentApi)
	.add(ReviewApi)
	.annotateMerge(
		OpenApi.annotations({
			title: "UKMA Data",
			version: "1",
			license: {
				name: "GPL-3.0-or-later",
				url: "https://www.gnu.org/licenses/gpl-3.0.html",
			},
			servers: [{ url: "/" }],
			description:
				"Every list returns its rows in change-number order, removed rows included. A reader saves one change number per list, asks for `?after=<number>`, stores every page and saves the last page's `cursor` once `hasMore` is false. A bad `after` or `limit` gets 400. New fields may appear in a response without a new version.",
		}),
	) {}
