import { Clock, DateTime, Duration, Effect } from "effect";
import { RESUME_AFTER } from "../crawl/crawl.ts";

/** How a try went, for what comes next. `site failed`: Microsoft accepted the
 *  account and the site did not. `refused`: any other failed sign-in.
 *  `crawled`: the rest, a crawl that failed for another reason included. */
export type CrawlOutcome = "crawled" | "site failed" | "refused";

/** How many tries in a row follow a `site failed` by the hour; then the source
 *  goes back to its schedule, so a long outage does not post the password
 *  every hour for good. */
const HOURLY_TRIES = 24;

/** The steps the crawl loop runs. `nextWait` takes the time of this worker's
 *  last try, if any. */
export interface CrawlSteps<RWait, RCrawl, RParse> {
	/** The system crawled, for the logs: `САЗ` or `smart.ukma`. */
	readonly source: string;
	readonly nextWait: (
		triedAt: number | undefined,
	) => Effect.Effect<Duration.Duration, never, RWait>;
	readonly crawl: Effect.Effect<CrawlOutcome, never, RCrawl>;
	readonly parse: Effect.Effect<void, never, RParse>;
}

/** Crawls whenever `nextWait` says one is due, or an hour after the site failed
 *  a sign-in, and parses after each, until a sign-in is refused: another try
 *  would send the password again. */
// oxlint-disable-next-line anti-slop-effect/require-named-effect-fn -- the loop runs until shutdown, so a span would stay open for the whole process.
export const crawlLoop = Effect.fnUntraced(function* <RWait, RCrawl, RParse>({
	source,
	nextWait,
	crawl,
	parse,
}: CrawlSteps<RWait, RCrawl, RParse>) {
	// A restart between a crawl and its parse would leave the stored pages
	// unapplied until the next crawl.
	if (!Duration.isZero(yield* nextWait(undefined))) yield* parse;

	let triedAt: number | undefined;
	let siteFailures = 0;

	while (true) {
		const wait =
			siteFailures > 0 && siteFailures <= HOURLY_TRIES
				? RESUME_AFTER
				: yield* nextWait(triedAt);

		if (!Duration.isZero(wait)) {
			const at = DateTime.addDuration(yield* DateTime.now, wait);

			yield* Effect.logInfo("Next crawl scheduled", {
				source,
				at: DateTime.formatIso(at),
			});
			yield* Effect.sleep(wait);
		}

		triedAt = yield* Clock.currentTimeMillis;

		const outcome = yield* crawl;

		yield* parse;

		siteFailures = outcome === "site failed" ? siteFailures + 1 : 0;

		if (outcome === "refused") {
			return yield* Effect.logError(
				`Crawling stopped until the worker restarts: the ${source} sign-in failed`,
			);
		}
	}
});
