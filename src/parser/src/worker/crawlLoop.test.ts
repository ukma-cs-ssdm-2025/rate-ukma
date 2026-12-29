import { assert, describe, it } from "@effect/vitest";
import { Duration, Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { type CrawlOutcome, crawlLoop, outcomeOfSignIn } from "./crawlLoop.ts";

/** The loop with fake steps: `waits` are what `nextWait` answers in turn,
 *  then a day; `outcomes` what the crawls end with in turn, then `crawled`;
 *  `log` records each step and the `triedAt` it was asked with. */
const makeSteps = (
	waits: ReadonlyArray<Duration.Input>,
	outcomes: ReadonlyArray<CrawlOutcome> = [],
) => {
	const log: Array<string> = [];
	const pending = waits.map(Duration.fromInputUnsafe);
	const ends = [...outcomes];

	const steps = {
		source: "САЗ",
		nextWait: (triedAt: number | undefined) =>
			Effect.sync(() => {
				log.push(`wait ${triedAt ?? "none"}`);

				return pending.shift() ?? Duration.hours(24);
			}),
		crawl: Effect.sync(() => {
			log.push("crawl");

			return ends.shift() ?? "crawled";
		}),
		parse: Effect.sync(() => {
			log.push("parse");
		}),
	};

	return { log, steps };
};

describe("crawlLoop", () => {
	it.effect("parses on start, reads the wait again, then crawls", () => {
		const { log, steps } = makeSteps(["6 hours", "5 hours"]);

		return Effect.gen(function* () {
			const fiber = yield* Effect.forkChild(crawlLoop(steps));

			yield* TestClock.adjust(Duration.minutes(299));
			const beforeDue = [...log];

			yield* TestClock.adjust("1 minute");
			yield* Fiber.interrupt(fiber);

			assert.deepStrictEqual(beforeDue, ["wait none", "parse", "wait none"]);
			assert.deepStrictEqual(log.slice(3), [
				"crawl",
				"parse",
				`wait ${Duration.toMillis(Duration.hours(5))}`,
			]);
		});
	});

	it.effect("crawls at once, with no startup parse, when one is due", () => {
		const { log, steps } = makeSteps([0, 0]);

		return Effect.gen(function* () {
			const fiber = yield* Effect.forkChild(crawlLoop(steps));

			yield* TestClock.adjust("1 millis");
			yield* Fiber.interrupt(fiber);

			assert.deepStrictEqual(log.slice(0, 4), [
				"wait none",
				"wait none",
				"crawl",
				"parse",
			]);
		});
	});

	it.effect("parses and stops after a failed sign-in", () => {
		const { log, steps } = makeSteps([0, 0, 0, 0], ["signInFailed"]);

		return Effect.gen(function* () {
			const fiber = yield* Effect.forkChild(crawlLoop(steps));

			yield* TestClock.adjust("2 days");
			yield* Fiber.join(fiber);

			assert.deepStrictEqual(log, ["wait none", "wait none", "crawl", "parse"]);
		});
	});

	it.effect("crawls again at the next wait after the site failed", () => {
		const { log, steps } = makeSteps([0, 0, "1 day"], ["siteFailed"]);

		return Effect.gen(function* () {
			const fiber = yield* Effect.forkChild(crawlLoop(steps));

			yield* TestClock.adjust(Duration.hours(23));
			const beforeDue = log.filter((step) => step === "crawl").length;

			yield* TestClock.adjust(Duration.hours(1));
			yield* Fiber.interrupt(fiber);

			assert.strictEqual(beforeDue, 1);
			assert.strictEqual(log.filter((step) => step === "crawl").length, 2);
		});
	});
});

// TODO(#1068): run the real session, client and loop against a fake Microsoft and a fake site for several days on a test clock.
// Cover each ending of the sign-in: refused, another host, site 5xx, and unknown.
// Count the password posts: at most one per regular crawl, also when a failed run is left open and after several bad days in a row.
describe("outcomeOfSignIn", () => {
	it("tries again only when the site failed after the account was accepted", () => {
		assert.strictEqual(outcomeOfSignIn({ siteFailed: true }), "siteFailed");
		assert.strictEqual(outcomeOfSignIn({ siteFailed: false }), "signInFailed");
		assert.strictEqual(outcomeOfSignIn({}), "signInFailed");
	});
});
