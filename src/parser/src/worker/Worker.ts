import { Cause, type Duration, Effect, Layer, Schedule } from "effect";
import { SqlClient } from "effect/sql";
import { ChangeLog } from "../changes/ChangeLog.ts";
import { CourseStore } from "../courses/CourseStore.ts";
import { CrawlInterval, crawlYears, untilNextCrawl } from "../crawl/crawl.ts";
import { CrawlStore } from "../crawl/CrawlStore.ts";
import { parseOfferings, storeFailureOf } from "../offerings/offerings.ts";
import { OfferingStore } from "../offerings/OfferingStore.ts";
import { RemovalStore } from "../offerings/RemovalStore.ts";
import { RemovalThreshold, removeOfferings } from "../offerings/removals.ts";
import { SazClient } from "../saz/SazClient.ts";
import { parseStudents } from "../students/students.ts";
import { StudentStore } from "../students/StudentStore.ts";
import { crawlSmart, untilNextSmartCrawl } from "../smart/crawl.ts";
import { parseSmart, relinkTeachers } from "../smart/parse.ts";
import { SmartClient } from "../smart/SmartClient.ts";
import { OfferingTeacherStore } from "../smart/OfferingTeacherStore.ts";
import { SmartStore } from "../smart/SmartStore.ts";
import { crawlLoop, type CrawlOutcome } from "./crawlLoop.ts";

const afterSignIn = (error: {
	readonly passing?: boolean | undefined;
}): CrawlOutcome => (error.passing === true ? "site failed" : "refused");

const afterCrawl = (siteFailed: boolean): CrawlOutcome =>
	siteFailed ? "site failed" : "crawled";

export const WorkerLive = Layer.effectDiscard(
	Effect.gen(function* () {
		const sql = yield* SqlClient.SqlClient;
		const threshold = yield* RemovalThreshold;

		yield* sql`SELECT 1`;
		yield* Effect.logInfo("Worker connected to Postgres");

		yield* sql`SELECT 1`.pipe(
			Effect.andThen(Effect.logInfo("Worker tick")),
			Effect.withSpan("Worker.tick"),
			Effect.catch((error) => Effect.logError("Postgres check failed", error)),
			Effect.repeat(Schedule.spaced("1 minute")),
			Effect.forkScoped,
		);

		const interval = yield* CrawlInterval;

		// A crash, such as a lost database, leaves the runs open, so a later try
		// resumes them.
		const crawl = crawlYears().pipe(
			Effect.as<CrawlOutcome>("crawled"),
			Effect.catchTags({
				SazSignInFailed: (error) =>
					Effect.logError("Crawl failed", error).pipe(
						Effect.as(afterSignIn(error)),
					),
				SazRequestFailed: (error) =>
					Effect.logError("Crawl failed", error).pipe(
						Effect.as(afterCrawl(error.status >= 500)),
					),
			}),
			Effect.sandbox,
			Effect.tapError((cause) =>
				Cause.hasDies(cause)
					? Effect.logError("Crawl crashed, resuming later", cause)
					: Effect.void,
			),
			Effect.retry({
				while: Cause.hasDies,
				schedule: Schedule.exponential("1 minute").pipe(
					Schedule.upTo({ times: 5 }),
				),
			}),
			Effect.catch((cause) =>
				Effect.logError("Crawl failed", cause).pipe(
					Effect.as<CrawlOutcome>("crawled"),
				),
			),
		);

		const parse = parseOfferings("crawl").pipe(
			Effect.catchCause((cause) =>
				Effect.logError("Parsing offerings failed", cause),
			),
			Effect.andThen(parseStudents("crawl")),
			Effect.catchCause((cause) =>
				Effect.logError("Parsing students failed", {
					error: storeFailureOf(cause),
				}),
			),
			Effect.andThen(removeOfferings(threshold)),
			Effect.catchCause((cause) =>
				Effect.logError("Removing offerings failed", cause),
			),
			Effect.andThen(relinkTeachers()),
			// The reason only: a cause can quote a row with a teacher's name.
			Effect.catchCause(() =>
				Effect.logError("Relinking teachers failed", {
					reason: "write failed",
				}),
			),
			Effect.asVoid,
		);

		// A lost database must not end the loop, so a failed read is tried
		// again a minute later.
		const nextWait = (
			triedAt: number | undefined,
		): Effect.Effect<Duration.Duration, never, CrawlStore> =>
			untilNextCrawl(interval, triedAt).pipe(
				Effect.catchCause((cause) =>
					Effect.logError("Reading the crawl schedule failed", cause).pipe(
						Effect.andThen(Effect.sleep("1 minute")),
						Effect.andThen(Effect.suspend(() => nextWait(triedAt))),
					),
				),
			);

		yield* crawlLoop({ source: "САЗ", nextWait, crawl, parse }).pipe(
			Effect.forkScoped,
		);

		// smart.ukma runs beside САЗ with its own lock, sign-in and schedule.
		const smartWait = (
			triedAt: number | undefined,
		): Effect.Effect<Duration.Duration, never, CrawlStore> =>
			untilNextSmartCrawl(triedAt).pipe(
				Effect.catchCause((cause) =>
					Effect.logError("Reading the smart.ukma schedule failed", cause).pipe(
						Effect.andThen(Effect.sleep("1 minute")),
						Effect.andThen(Effect.suspend(() => smartWait(triedAt))),
					),
				),
			);

		const smartCrawl = crawlSmart().pipe(
			Effect.as<CrawlOutcome>("crawled"),
			Effect.catchTags({
				SmartSignInFailed: (error) =>
					Effect.logError("smart.ukma crawl failed", error).pipe(
						Effect.as(afterSignIn(error)),
					),
				SmartCrawlFailed: (error) =>
					Effect.logError("smart.ukma crawl failed", error).pipe(
						Effect.as(afterCrawl(error.siteFailed)),
					),
			}),
			Effect.catchCause((cause) =>
				Effect.logError("smart.ukma crawl failed", cause).pipe(
					Effect.as<CrawlOutcome>("crawled"),
				),
			),
		);

		// A failed write's cause may quote a row, names and emails included, so
		// only the list error's reason is logged.
		const smartParse = parseSmart("crawl").pipe(
			Effect.catchTag("SmartListError", ({ reason }) =>
				Effect.logError("Parsing smart.ukma lists failed", { reason }),
			),
			Effect.catchCause(() =>
				Effect.logError("Parsing smart.ukma lists failed", {
					reason: "write failed",
				}),
			),
		);

		yield* crawlLoop({
			source: "smart.ukma",
			nextWait: smartWait,
			crawl: smartCrawl,
			parse: smartParse,
		}).pipe(Effect.forkScoped);
	}),
).pipe(
	Layer.provide([
		CourseStore.layer,
		CrawlStore.layer,
		OfferingStore.layer,
		RemovalStore.layer,
		SazClient.layer,
		OfferingTeacherStore.layer,
		SmartClient.layer,
		SmartStore.layer,
		StudentStore.layer,
	]),
	Layer.provide(ChangeLog.layer),
);
