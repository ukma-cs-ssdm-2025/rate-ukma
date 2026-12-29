import {
	Context,
	Duration,
	Effect,
	Layer,
	Option,
	Schema,
	type Scope,
} from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { sessionLock } from "../db/locks.ts";
import type { Snapshot } from "./snapshot.ts";

export const PageKind = Schema.Literals([
	"catalog",
	"course",
	"students",
	"smart_departments",
	"smart_teachers",
	"smart_disciplines",
	"smart_teacher_disciplines",
]);

export type PageKind = typeof PageKind.Type;

export interface QueuedPage {
	readonly kind: PageKind;
	readonly path: string;
}

const ClaimedPage = Schema.Struct({
	id: Schema.BigInt,
	kind: PageKind,
	path: Schema.String,
});

export type ClaimedPage = typeof ClaimedPage.Type;

/** One line of a run report: the counts of one page kind, done, failed, and
 *  how many of them stored a new snapshot. */
const PageCounts = Schema.Struct({
	kind: PageKind,
	done: Schema.Number,
	failed: Schema.Number,
	stored: Schema.Number,
});

export type PageCounts = typeof PageCounts.Type;

const PageFailure = Schema.Struct({
	path: Schema.String,
	error: Schema.String,
});

export type PageFailure = typeof PageFailure.Type;

/** `seconds` runs from the first claim, so a resumed run counts the time it
 *  was down; `failures` lists the first `MAX_LISTED_FAILURES` failed pages. */
export interface RunReport {
	readonly seconds: number;
	readonly pages: ReadonlyArray<PageCounts>;
	readonly failures: ReadonlyArray<PageFailure>;
}

const MAX_LISTED_FAILURES = 100;

const OpenRun = Schema.Struct({ id: Schema.BigInt, sourcePart: Schema.String });

export type OpenRun = typeof OpenRun.Type;

const RunId = Schema.Struct({ id: Schema.BigInt });

const PartStart = Schema.Struct({
	sourcePart: Schema.String,
	secondsAgo: Schema.Number,
});

export type PartStart = typeof PartStart.Type;

/** How long ago a source's latest run started and its latest crawl last asked
 *  for a page, whether any of its runs is still open, and whether a run of the
 *  latest crawl failed. */
export interface LastCrawl {
	readonly ago: Duration.Duration;
	readonly askedAgo: Duration.Duration;
	readonly open: boolean;
	readonly failed: boolean;
}

export class CrawlStore extends Context.Service<
	CrawlStore,
	{
		/** Takes the lock `key` of one source's crawl for the scope; `false` when
		 *  another crawl holds it, since two would reset each other's claimed pages. */
		lockCrawl(key: number): Effect.Effect<boolean, never, Scope.Scope>;
		/** Opens the runs with their first pages queued, all or none, so a crash
		 *  cannot leave some runs open and the others never started. */
		startRuns(
			runs: ReadonlyArray<{
				sourcePart: string;
				pages: ReadonlyArray<QueuedPage>;
			}>,
		): Effect.Effect<ReadonlyArray<OpenRun>>;
		/** The runs of one source that a crash left open, oldest first, with the
		 *  pages they had claimed back in the queue. `source` is the part of
		 *  `source_part` before the colon. */
		openRuns(source: string): Effect.Effect<ReadonlyArray<OpenRun>>;
		/** How long ago each `source_part` of the source last started a run. */
		lastStarts(source: string): Effect.Effect<ReadonlyArray<PartStart>>;
		/** The source's latest crawl, or `undefined` before its first run. */
		lastCrawl(source: string): Effect.Effect<LastCrawl | undefined>;
		/** The next pending page of the run, claimed so another worker skips it. */
		claim(runId: bigint): Effect.Effect<ClaimedPage | undefined>;
		/** Marks the page done, stores its snapshot when the content hash differs
		 *  from the path's latest one, and queues the pages it links to. */
		complete(
			runId: bigint,
			page: ClaimedPage,
			snapshot: Snapshot,
			next: ReadonlyArray<QueuedPage>,
		): Effect.Effect<void>;
		fail(page: ClaimedPage, error: string): Effect.Effect<void>;
		/** Puts the run's pages that failed once with one of `errors` back in the
		 *  queue, and returns how many. */
		requeue(
			runId: bigint,
			errors: ReadonlyArray<string>,
		): Effect.Effect<number>;
		report(runId: bigint): Effect.Effect<RunReport>;
		finishRun(
			runId: bigint,
			status: "succeeded" | "failed",
			report: RunReport,
		): Effect.Effect<void>;
	}
>()("ukma-data/crawl/CrawlStore") {
	static readonly layer = Layer.effect(
		CrawlStore,
		Effect.gen(function* () {
			const sql = yield* SqlClient.SqlClient;

			const lockCrawl = (key: number) =>
				sessionLock(key).pipe(Effect.provideService(SqlClient.SqlClient, sql));

			const insertRun = SqlSchema.findOne({
				Request: Schema.String,
				Result: RunId,
				execute: (sourcePart) =>
					sql`INSERT INTO runs (source_part) VALUES (${sourcePart}) RETURNING id`,
			});

			const queue = (runId: bigint, pages: ReadonlyArray<QueuedPage>) =>
				pages.length === 0
					? Effect.void
					: sql`
							INSERT INTO run_pages ${sql.insert(
								pages.map((page) => ({
									run_id: runId,
									kind: page.kind,
									path: page.path,
								})),
							)}
							ON CONFLICT (run_id, path) DO NOTHING
						`.pipe(Effect.asVoid);

			const startRuns = (
				runs: ReadonlyArray<{
					sourcePart: string;
					pages: ReadonlyArray<QueuedPage>;
				}>,
			) =>
				Effect.forEach(runs, ({ sourcePart, pages }) =>
					insertRun(sourcePart).pipe(
						Effect.tap(({ id }) => queue(id, pages)),
						Effect.map(({ id }) => ({ id, sourcePart })),
					),
				).pipe(sql.withTransaction, Effect.orDie);

			const findOpenRuns = SqlSchema.findAll({
				Request: Schema.String,
				Result: OpenRun,
				execute: (source) => sql`
					SELECT id, source_part AS "sourcePart" FROM runs
					WHERE status = 'running' AND split_part(source_part, ':', 1) = ${source}
					ORDER BY id
				`,
			});

			// A claim the crash cut short gives back its attempt, so the page keeps
			// its one requeue.
			const openRuns = (source: string) =>
				sql`
					UPDATE run_pages SET status = 'pending', attempts = attempts - 1
					WHERE status = 'claimed'
						AND run_id IN (
							SELECT id FROM runs
							WHERE status = 'running' AND split_part(source_part, ':', 1) = ${source}
						)
				`.pipe(
					Effect.andThen(findOpenRuns(source)),
					sql.withTransaction,
					Effect.orDie,
				);

			const findLastStarts = SqlSchema.findAll({
				Request: Schema.String,
				Result: PartStart,
				execute: (source) => sql`
					SELECT
						source_part AS "sourcePart",
						extract(epoch FROM now() - max(started_at))::float8 AS "secondsAgo"
					FROM runs
					WHERE split_part(source_part, ':', 1) = ${source}
					GROUP BY source_part
				`,
			});

			const lastStarts = (source: string) =>
				findLastStarts(source).pipe(Effect.orDie);

			const findLastCrawl = SqlSchema.findOne({
				Request: Schema.String,
				Result: Schema.Struct({
					secondsAgo: Schema.NullOr(Schema.Number),
					askedSecondsAgo: Schema.NullOr(Schema.Number),
					open: Schema.Boolean,
					failed: Schema.Boolean,
				}),
				// The runs of one crawl start in one transaction, at the same time.
				execute: (source) => sql`
					SELECT
						extract(epoch FROM now() - max(started_at))::float8 AS "secondsAgo",
						extract(epoch FROM now() - greatest(max(started_at), max(
							CASE WHEN latest THEN (
								SELECT max(claimed_at) FROM run_pages WHERE run_id = source_runs.id
							) END
						)))::float8 AS "askedSecondsAgo",
						coalesce(bool_or(status = 'running'), false) AS open,
						coalesce(bool_or(status = 'failed') FILTER (WHERE latest), false) AS failed
					FROM (
						SELECT id, status, started_at, rank() OVER (ORDER BY started_at DESC) = 1 AS latest
						FROM runs
						WHERE split_part(source_part, ':', 1) = ${source}
					) AS source_runs
				`,
			});

			const lastCrawl = (source: string) =>
				findLastCrawl(source).pipe(
					Effect.map(({ secondsAgo, askedSecondsAgo, open, failed }) =>
						secondsAgo === null || askedSecondsAgo === null
							? undefined
							: {
									ago: Duration.seconds(secondsAgo),
									askedAgo: Duration.seconds(askedSecondsAgo),
									open,
									failed,
								},
					),
					Effect.orDie,
				);

			const claimNext = SqlSchema.findOneOption({
				Request: Schema.BigInt,
				Result: ClaimedPage,
				execute: (runId) => sql`
					UPDATE run_pages
					SET status = 'claimed', claimed_at = now(), attempts = attempts + 1
					WHERE id = (
						SELECT id FROM run_pages
						WHERE run_id = ${runId} AND status = 'pending'
						ORDER BY id
						LIMIT 1
						FOR UPDATE SKIP LOCKED
					)
					RETURNING id, kind, path
				`,
			});

			const claim = (runId: bigint) =>
				claimNext(runId).pipe(Effect.map(Option.getOrUndefined), Effect.orDie);

			const latestSnapshot = SqlSchema.findOneOption({
				Request: Schema.String,
				Result: Schema.Struct({
					id: Schema.BigInt,
					content_hash: Schema.String,
				}),
				execute: (path) => sql`
					SELECT id, content_hash FROM page_snapshots
					WHERE path = ${path}
					ORDER BY id DESC
					LIMIT 1
				`,
			});

			const insertSnapshot = SqlSchema.findOne({
				Request: Schema.Struct({
					runId: Schema.BigInt,
					path: Schema.String,
					kind: PageKind,
					hash: Schema.String,
					content: Schema.String,
				}),
				Result: RunId,
				execute: (row) => sql`
					INSERT INTO page_snapshots (path, kind, content_hash, content, run_id)
					VALUES (${row.path}, ${row.kind}, ${row.hash}, ${row.content}, ${row.runId})
					RETURNING id
				`,
			});

			const complete = (
				runId: bigint,
				page: ClaimedPage,
				snapshot: Snapshot,
				next: ReadonlyArray<QueuedPage>,
			) =>
				Effect.gen(function* () {
					const latest = yield* latestSnapshot(page.path);

					const snapshotId =
						Option.isSome(latest) && latest.value.content_hash === snapshot.hash
							? latest.value.id
							: (yield* insertSnapshot({
									runId,
									path: page.path,
									kind: page.kind,
									hash: snapshot.hash,
									content: snapshot.content,
								})).id;

					yield* sql`
						UPDATE run_pages
						SET status = 'done', snapshot_id = ${snapshotId}, error = NULL, finished_at = now()
						WHERE id = ${page.id}
					`;
					yield* queue(runId, next);
				}).pipe(sql.withTransaction, Effect.orDie);

			const fail = (page: ClaimedPage, error: string) =>
				sql`
					UPDATE run_pages SET status = 'failed', error = ${error}, finished_at = now()
					WHERE id = ${page.id}
				`.pipe(Effect.asVoid, Effect.orDie);

			const requeue = (runId: bigint, errors: ReadonlyArray<string>) =>
				sql`
					UPDATE run_pages SET status = 'pending', error = NULL, finished_at = NULL
					WHERE run_id = ${runId} AND status = 'failed' AND error IN ${sql.in(errors)} AND attempts = 1
					RETURNING id
				`.pipe(
					Effect.map((rows) => rows.length),
					Effect.orDie,
				);

			const pageCountsOf = SqlSchema.findAll({
				Request: Schema.BigInt,
				Result: PageCounts,
				execute: (runId) => sql`
					SELECT p.kind,
						count(*) FILTER (WHERE p.status = 'done')::int AS done,
						count(*) FILTER (WHERE p.status = 'failed')::int AS failed,
						count(s.id)::int AS stored
					FROM run_pages p
					LEFT JOIN page_snapshots s ON s.id = p.snapshot_id AND s.run_id = p.run_id
					WHERE p.run_id = ${runId}
					GROUP BY p.kind
					ORDER BY p.kind
				`,
			});

			const failuresOf = SqlSchema.findAll({
				Request: Schema.BigInt,
				Result: PageFailure,
				execute: (runId) => sql`
					SELECT path, error FROM run_pages
					WHERE run_id = ${runId} AND status = 'failed'
					ORDER BY id
					LIMIT ${MAX_LISTED_FAILURES}
				`,
			});

			const secondsOf = SqlSchema.findOne({
				Request: Schema.BigInt,
				Result: Schema.Struct({ seconds: Schema.Number }),
				execute: (runId) => sql`
					SELECT coalesce(extract(epoch FROM now() - min(claimed_at)), 0)::int AS seconds
					FROM run_pages
					WHERE run_id = ${runId}
				`,
			});

			const report = (runId: bigint) =>
				Effect.all({
					seconds: secondsOf(runId).pipe(Effect.map(({ seconds }) => seconds)),
					pages: pageCountsOf(runId),
					failures: failuresOf(runId),
				}).pipe(Effect.orDie);

			const finishRun = (
				runId: bigint,
				status: "succeeded" | "failed",
				report: RunReport,
			) =>
				sql`
					UPDATE runs
					SET status = ${status}, finished_at = now(), report = ${JSON.stringify(report)}::jsonb
					WHERE id = ${runId}
				`.pipe(Effect.asVoid, Effect.orDie);

			return CrawlStore.of({
				lockCrawl,
				startRuns,
				openRuns,
				lastStarts,
				lastCrawl,
				claim,
				complete,
				fail,
				requeue,
				report,
				finishRun,
			});
		}),
	);
}
