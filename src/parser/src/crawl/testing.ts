import { Clock, Duration, Effect, Layer } from "effect";
import {
	CrawlStore,
	type OpenRun,
	type PageCounts,
	PageKind,
	type QueuedPage,
	type RunReport,
} from "./CrawlStore.ts";

interface MemoryPage extends QueuedPage {
	readonly id: bigint;
	readonly runId: bigint;
	status: string;
	attempts: number;
	error?: string;
}

/** The run queue in memory; completing `crashOn` dies, as a lost database
 *  would. */
export const makeMemoryStore = (crashOn?: string, locked = true) => {
	const runs: Array<OpenRun & { status: string; startedAt: number }> = [];
	const pages: Array<MemoryPage> = [];
	const finished: Array<{ sourcePart: string; status: string }> = [];

	const queue = (runId: bigint, page: QueuedPage, status = "pending") => {
		if (!pages.some((row) => row.runId === runId && row.path === page.path)) {
			pages.push({
				...page,
				id: BigInt(pages.length + 1),
				runId,
				status,
				attempts: 0,
			});
		}
	};

	const mark = (id: bigint, status: string) =>
		Effect.sync(() => {
			const row = pages.find((page) => page.id === id);

			if (row) row.status = status;
		});

	const startRun = Effect.fnUntraced(function* (
		sourcePart: string,
		queued: ReadonlyArray<QueuedPage>,
	) {
		const run = {
			id: BigInt(runs.length + 1),
			sourcePart,
			status: "running",
			startedAt: yield* Clock.currentTimeMillis,
		};

		runs.push(run);
		queued.forEach((page) => queue(run.id, page));

		return { id: run.id, sourcePart };
	});

	const countsOf = (runId: bigint, kind: PageCounts["kind"]): PageCounts => {
		const ofKind = pages.filter(
			(page) => page.runId === runId && page.kind === kind,
		);

		return {
			kind,
			done: ofKind.filter((page) => page.status === "done").length,
			failed: ofKind.filter((page) => page.status === "failed").length,
			stored: 0,
		};
	};

	const report = (runId: bigint): RunReport => ({
		seconds: 0,
		pages: PageKind.literals.map((kind) => countsOf(runId, kind)),
		failures: pages.flatMap(({ runId: of, path, status, error = "" }) =>
			of === runId && status === "failed" ? [{ path, error }] : [],
		),
	});

	const layer = Layer.succeed(CrawlStore, {
		lockCrawl: () => Effect.succeed(locked),
		startRuns: (open) =>
			Effect.forEach(open, ({ sourcePart, pages }) =>
				startRun(sourcePart, pages),
			),
		openRuns: (source) =>
			Effect.sync(() => {
				const open = runs.flatMap(({ id, sourcePart, status }) =>
					status === "running" && sourcePart.startsWith(`${source}:`)
						? [{ id, sourcePart }]
						: [],
				);

				for (const page of pages) {
					if (
						page.status === "claimed" &&
						open.some(({ id }) => id === page.runId)
					) {
						page.status = "pending";
					}
				}

				return open;
			}),
		lastStarts: () => Effect.succeed([]),
		lastCrawl: Effect.fnUntraced(function* (source) {
			const now = yield* Clock.currentTimeMillis;

			const ofSource = runs.filter(({ sourcePart }) =>
				sourcePart.startsWith(`${source}:`),
			);

			if (ofSource.length === 0) return undefined;

			const latest = Math.max(...ofSource.map(({ startedAt }) => startedAt));

			return {
				ago: Duration.millis(now - latest),
				open: ofSource.some(({ status }) => status === "running"),
			};
		}),
		claim: (runId) =>
			Effect.sync(() => {
				const next = pages.find(
					(page) => page.runId === runId && page.status === "pending",
				);

				if (next) {
					next.status = "claimed";
					next.attempts += 1;
				}

				return next;
			}),
		complete: (runId, page, _, next) =>
			(page.path === crashOn
				? Effect.die(new Error("connection lost"))
				: mark(page.id, "done")
			).pipe(
				Effect.andThen(
					Effect.sync(() => next.forEach((linked) => queue(runId, linked))),
				),
			),
		fail: (page, error) =>
			mark(page.id, "failed").pipe(
				Effect.andThen(
					Effect.sync(() => {
						const row = pages.find((queued) => queued.id === page.id);

						if (row) row.error = error;
					}),
				),
			),
		requeue: (runId, errors) =>
			Effect.sync(() => {
				const failed = pages.filter(
					(page) =>
						page.runId === runId &&
						page.status === "failed" &&
						errors.includes(page.error ?? "") &&
						page.attempts === 1,
				);

				for (const page of failed) page.status = "pending";

				return failed.length;
			}),
		report: (runId) => Effect.sync(() => report(runId)),
		finishRun: (runId, status) =>
			Effect.sync(() => {
				const run = runs.find((open) => open.id === runId);

				if (run) {
					run.status = status;
					finished.push({ sourcePart: run.sourcePart, status });
				}
			}),
	});

	return { pages, finished, queue, startRun, layer };
};
