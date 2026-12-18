import { createServer } from "node:http";
import { NodeHttpServer } from "@effect/platform-node";
import { Config, Effect, Layer } from "effect";
import { HttpMiddleware, HttpRouter } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { Audit } from "../audit/Audit.ts";
import { ChangeLog } from "../changes/ChangeLog.ts";
import { CourseStore } from "../courses/CourseStore.ts";
import { mergeCourse, unmergeCourse } from "../courses/decisions.ts";
import { Keys } from "../keys/Keys.ts";
import { ListReader } from "../lists/ListReader.ts";
import { decideSamePerson, studentCase } from "../students/cases.ts";
import { StudentCaseStore } from "../students/StudentCaseStore.ts";
import type { PageOf } from "../lists/lists.ts";
import { StatsReader } from "../stats/StatsReader.ts";
import { Api, Caller } from "./Api.ts";
import { ServerSpanNames } from "../telemetry/telemetry.ts";
import { ApiKeyAuthLive } from "./auth.ts";

export const SystemApiHandlers = HttpApiBuilder.group(
	Api,
	"system",
	(handlers) =>
		handlers.handle("health", () =>
			HttpMiddleware.withLoggerDisabled(Effect.void),
		),
);

export const KeyApiHandlers = HttpApiBuilder.group(Api, "key", (handlers) =>
	handlers.handle("current", () =>
		Effect.gen(function* () {
			const caller = yield* Caller;

			return {
				id: caller.keyId,
				scopes: caller.scopes,
				expiresAt: caller.expiresAt.toISOString(),
			};
		}),
	),
);

/** Counts the page's rows for the request's audit row. */
const served = <P extends PageOf<unknown>>(page: Effect.Effect<P>) =>
	page.pipe(
		Effect.tap(({ items }) =>
			Caller.use((caller) => caller.countRows(items.length)),
		),
	);

export const CatalogApiHandlers = HttpApiBuilder.group(
	Api,
	"catalog",
	(handlers) =>
		Effect.gen(function* () {
			const lists = yield* ListReader;
			const stats = yield* StatsReader;

			return handlers
				.handle("terms", ({ query }) => served(lists.terms(query)))
				.handle("faculties", ({ query }) => served(lists.faculties(query)))
				.handle("departments", ({ query }) => served(lists.departments(query)))
				.handle("programmes", ({ query }) => served(lists.programmes(query)))
				.handle("courses", ({ query }) => served(lists.courses(query)))
				.handle("offerings", ({ query }) => served(lists.offerings(query)))
				.handle("stats", () => stats.stats());
		}),
);

export const InstructorApiHandlers = HttpApiBuilder.group(
	Api,
	"instructors",
	(handlers) =>
		Effect.gen(function* () {
			const lists = yield* ListReader;

			return handlers.handle("offeringTeachers", ({ query }) =>
				served(lists.offeringTeachers(query)),
			);
		}),
);

export const StudentApiHandlers = HttpApiBuilder.group(
	Api,
	"students",
	(handlers) =>
		Effect.gen(function* () {
			const lists = yield* ListReader;

			return handlers.handle("enrollments", ({ query }) =>
				served(lists.enrollments(query)),
			);
		}),
);

export const ReviewApiHandlers = HttpApiBuilder.group(
	Api,
	"review",
	(handlers) =>
		Effect.gen(function* () {
			const lists = yield* ListReader;

			const decisions = yield* Effect.context<
				CourseStore | StudentCaseStore | ChangeLog | Audit
			>();

			return handlers
				.handle("reviewCases", ({ query }) => served(lists.reviewCases(query)))
				.handle("studentCase", ({ params }) =>
					studentCase(params.id).pipe(
						Effect.tap(({ candidates }) =>
							Caller.use((caller) => caller.countRows(candidates.length + 1)),
						),
						Effect.provide(decisions),
					),
				)
				.handle("decideCase", ({ params }) =>
					Caller.use(({ keyId }) => decideSamePerson(keyId, params.id)).pipe(
						Effect.provide(decisions),
					),
				)
				.handle("mergeCourse", ({ params, payload }) =>
					Caller.use(({ keyId }) =>
						mergeCourse(keyId, params.id, payload.into),
					).pipe(Effect.provide(decisions)),
				)
				.handle("unmergeCourse", ({ params }) =>
					Caller.use(({ keyId }) => unmergeCourse(keyId, params.id)).pipe(
						Effect.provide(decisions),
					),
				);
		}),
);

/** Needs a `SqlClient`: keys and the audit log live in the database. */
export const AuthLive = ApiKeyAuthLive.pipe(
	Layer.provideMerge(Keys.layer),
	Layer.provideMerge(Audit.layer),
);

export const ApiRoutes = HttpApiBuilder.layer(Api).pipe(
	Layer.provide([
		SystemApiHandlers,
		KeyApiHandlers,
		CatalogApiHandlers,
		InstructorApiHandlers,
		StudentApiHandlers,
		ReviewApiHandlers,
	]),
	Layer.provide([
		ListReader.layer,
		CourseStore.layer,
		StudentCaseStore.layer,
		StatsReader.layer,
	]),
	Layer.provide(AuthLive),
	Layer.provide(ChangeLog.layer),
);

export const HttpServerLive = HttpRouter.serve(ApiRoutes).pipe(
	// Probes call /health every few seconds; their spans would be noise.
	Layer.provide(HttpMiddleware.layerTracerDisabledForUrls(["/health"])),
	Layer.provide(ServerSpanNames),
	Layer.provide(
		NodeHttpServer.layerConfig(createServer, {
			port: Config.Port("PORT").pipe(Config.withDefault(8080)),
		}),
	),
);
