import { Cause, type Duration, Effect, Layer, Schedule } from "effect";
import { SqlClient } from "effect/sql";
import { ChangeLog } from "../changes/ChangeLog.ts";
import { CourseStore } from "../courses/CourseStore.ts";
import {
	CrawlInterval,
	crawlYears,
	type SiteFailures,
	untilNextCrawl,
} from "../crawl/crawl.ts";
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
import { type CrawlOutcome, crawlLoop, outcomeOfSignIn } from "./crawlLoop.ts";

// A crash, such as a lost database, leaves the runs open, so a later try
// resumes them.
const sazCrawl = crawlYears().pipe(
	Effect.as<CrawlOutcome>("done"),
	Effect.catchTags({
		SazSignInFailed: (error) =>
			Effect.logError("Crawl failed", error).pipe(
				Effect.as(outcomeOfSignIn(error)),
			),
		// Only the crawl's first request, for the list of years, ends it so.
		SazRequestFailed: (error) =>
			Effect.logError("Crawl failed", error).pipe(
				Effect.as<CrawlOutcome>(error.status >= 500 ? "siteFailed" : "done"),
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
			Effect.as<CrawlOutcome>("done"),
		),
	),
);

/** The САЗ steps of the crawl loop, without the parse. */
export const sazSteps = (interval: Duration.Duration) => {
	// A lost database must not end the loop, so a failed read is tried
	// again a minute later.
	const nextWait = (
		triedAt: number | undefined,
		siteFailures: SiteFailures | undefined,
	): Effect.Effect<Duration.Duration, never, CrawlStore> =>
		untilNextCrawl(interval, triedAt, siteFailures).pipe(
			Effect.catchCause((cause) =>
				Effect.logError("Reading the crawl schedule failed", cause).pipe(
					Effect.andThen(Effect.sleep("1 minute")),
					Effect.andThen(Effect.suspend(() => nextWait(triedAt, siteFailures))),
				),
			),
		);

	return { source: "САЗ", nextWait, crawl: sazCrawl };
};

const smartWait = (
	triedAt: number | undefined,
	siteFailures: SiteFailures | undefined,
): Effect.Effect<Duration.Duration, never, CrawlStore> =>
	untilNextSmartCrawl(triedAt, siteFailures).pipe(
		Effect.catchCause((cause) =>
			Effect.logError("Reading the smart.ukma schedule failed", cause).pipe(
				Effect.andThen(Effect.sleep("1 minute")),
				Effect.andThen(Effect.suspend(() => smartWait(triedAt, siteFailures))),
			),
		),
	);

const smartCrawl = crawlSmart().pipe(
	Effect.as<CrawlOutcome>("done"),
	Effect.catchTags({
		SmartSignInFailed: (error) =>
			Effect.logError("smart.ukma crawl failed", error).pipe(
				Effect.as(outcomeOfSignIn(error)),
			),
		SmartCrawlFailed: (error) =>
			Effect.logError("smart.ukma crawl failed", error).pipe(
				Effect.as<CrawlOutcome>(error.siteFailed ? "siteFailed" : "done"),
			),
	}),
	Effect.catchCause((cause) =>
		Effect.logError("smart.ukma crawl failed", cause).pipe(
			Effect.as<CrawlOutcome>("done"),
		),
	),
);

/** The smart.ukma steps of the crawl loop, without the parse. */
export const smartSteps = {
	source: "smart.ukma",
	nextWait: smartWait,
	crawl: smartCrawl,
};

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

		yield* crawlLoop({ ...sazSteps(interval), parse }).pipe(Effect.forkScoped);

		// smart.ukma runs beside САЗ with its own lock, sign-in and schedule.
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

		yield* crawlLoop({ ...smartSteps, parse: smartParse }).pipe(
			Effect.forkScoped,
		);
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
