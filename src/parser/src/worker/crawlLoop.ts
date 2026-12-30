import { Clock, DateTime, Duration, Effect } from "effect";
import type { SiteFailures } from "../crawl/crawl.ts";

/** How a crawl ended, as far as the loop cares. `done`: no sign-in failed,
 *  though the crawl may have failed or crashed otherwise. `siteFailed`: the site
 *  itself answered with a 5xx, after Microsoft accepted the account or to the
 *  crawl's first request, so it is tried again an hour later. `signInFailed`:
 *  any other failed sign-in, which is not tried again, as each try sends the
 *  password. */
export type CrawlOutcome = "done" | "siteFailed" | "signInFailed";

/** The outcome of a crawl a failed sign-in ended. */
export const outcomeOfSignIn = (error: {
	readonly siteFailed: boolean;
}): CrawlOutcome => (error.siteFailed ? "siteFailed" : "signInFailed");

/** The steps the crawl loop runs. `nextWait` takes the time of this worker's
 *  last try, if any, and the site failures it has seen. */
export interface CrawlSteps<RWait, RCrawl, RParse> {
	/** The system crawled, for the logs: `САЗ` or `smart.ukma`. */
	readonly source: string;
	readonly nextWait: (
		triedAt: number | undefined,
		siteFailures: SiteFailures | undefined,
	) => Effect.Effect<Duration.Duration, never, RWait>;
	readonly crawl: Effect.Effect<CrawlOutcome, never, RCrawl>;
	readonly parse: Effect.Effect<void, never, RParse>;
}

/** Crawls whenever `nextWait` says one is due and parses after each, until a
 *  sign-in fails other than by the site: another try would send the password
 *  again. */
// oxlint-disable-next-line anti-slop-effect/require-named-effect-fn -- the loop runs until shutdown, so a span would stay open for the whole process.
export const crawlLoop = Effect.fnUntraced(function* <RWait, RCrawl, RParse>({
	source,
	nextWait,
	crawl,
	parse,
}: CrawlSteps<RWait, RCrawl, RParse>) {
	// A restart between a crawl and its parse would leave the stored pages
	// unapplied until the next crawl.
	if (!Duration.isZero(yield* nextWait(undefined, undefined))) yield* parse;

	let triedAt: number | undefined;
	let siteFailures: SiteFailures | undefined;

	while (true) {
		const wait = yield* nextWait(triedAt, siteFailures);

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

		// The sign-in alert reads both lines.
		if (outcome === "signInFailed") {
			return yield* Effect.logError(
				`Crawling stopped until the worker restarts: the ${source} sign-in failed`,
			);
		}

		if (outcome === "siteFailed") {
			siteFailures = {
				inARow: (siteFailures?.inARow ?? 0) + 1,
				firstAt: siteFailures?.firstAt ?? triedAt,
			};
			yield* Effect.logWarning(
				`Crawling waits for the next crawl: the ${source} site failed after the sign-in`,
			);
		} else if (siteFailures) {
			siteFailures = { ...siteFailures, inARow: 0 };
		}
	}
});
