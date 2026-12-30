import { assert, describe, it } from "@effect/vitest";
import { Clock, Duration, Effect, Fiber, Layer } from "effect";
import { TestClock } from "effect/testing";
import { CrawlStore } from "../crawl/CrawlStore.ts";
import { makeMemoryStore } from "../crawl/testing.ts";
import { catalogPath } from "../saz/catalog.ts";
import * as saz from "../saz/testing.ts";
import { SMART_PAGES } from "../smart/crawl.ts";
import * as smart from "../smart/testing.ts";
import { crawlLoop } from "./crawlLoop.ts";
import { sazSteps, smartSteps } from "./Worker.ts";

const PASSWORD = "POST login.microsoftonline.com/common/login";

const MFA = "https://mfa.example.com/setup";

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** The real САЗ client and loop over a fake САЗ and Microsoft. */
const sazWorker = (
	options: Mutable<saz.FakeOptions> = {},
	password = "right-password",
	interval = Duration.hours(24),
) => {
	const fake = saz.makeFakeFetch(options);

	const loop = crawlLoop({
		...sazSteps(interval),
		parse: Effect.void,
	}).pipe(Effect.provide(saz.clientWith(password, fake)));

	return { loop, visits: fake.visits };
};

/** The real smart.ukma client and loop over a fake smart.ukma and Microsoft. */
const smartWorker = (options: Mutable<smart.FakeOptions> = {}) => {
	const fake = smart.makeFakeFetch(options);

	const loop = crawlLoop({ ...smartSteps, parse: Effect.void }).pipe(
		Effect.provide(smart.clientWith(fake)),
	);

	return { loop, visits: fake.visits };
};

/** Lets the fake sites answer: their promises settle outside the test clock. */
const settle = Effect.promise(
	() => new Promise<void>((resolve) => setImmediate(resolve)),
).pipe(Effect.repeat({ times: 20 }));

/** Passes the time in steps, so a request is answered before its time limit. */
const pass = (hours: number) =>
	TestClock.adjust("10 minutes").pipe(
		Effect.andThen(settle),
		Effect.repeat({ times: hours * 6 - 1 }),
	);

/** Runs the loop for `days` and returns how many times the password had been
 *  posted by the end of each, and whether the loop stopped. `beforeDay` runs
 *  before the crawl of each day after the first. */
const postsByDay = Effect.fnUntraced(function* <E>(
	worker: {
		readonly loop: Effect.Effect<void, E, CrawlStore>;
		readonly visits: ReadonlyArray<string>;
	},
	days: number,
	beforeDay: (day: number) => void = () => {},
) {
	const fiber = yield* Effect.forkChild(worker.loop);
	const posts: Array<number> = [];

	yield* settle;

	for (let day = 1; day <= days; day++) {
		// The first count comes an hour before the second crawl.
		yield* pass(day === 1 ? 23 : 24);
		posts.push(smart.count(worker.visits, PASSWORD));
		beforeDay(day + 1);
	}

	const stopped = fiber.pollUnsafe() !== undefined;

	yield* Fiber.interrupt(fiber);

	return { posts, stopped };
});

/** Runs the loop until half past the last of `hours` and returns the hours, from
 *  0, around which it asked the site for anything. `beforeHour` runs half an
 *  hour before each. */
const triedHours = Effect.fnUntraced(function* <E>(
	worker: {
		readonly loop: Effect.Effect<void, E, CrawlStore>;
		readonly visits: ReadonlyArray<string>;
	},
	hours: number,
	beforeHour: (hour: number) => void = () => {},
) {
	const tried: Array<number> = [];

	const fiber = yield* Effect.forkChild(worker.loop);

	for (let hour = 0; hour < hours; hour++) {
		const before = hour === 0 ? 0 : worker.visits.length;

		beforeHour(hour);
		yield* settle;

		// Short steps, as the clients wait a few seconds before they ask again
		// for a page that answered 5xx.
		yield* TestClock.adjust("20 seconds").pipe(
			Effect.andThen(settle),
			Effect.repeat({ times: (hour === 0 ? 30 : 60) * 3 - 1 }),
		);

		if (worker.visits.length > before) tried.push(hour);
	}

	yield* Fiber.interrupt(fiber);

	return tried;
});

/** The hours from `first` up to `end`. */
const hourly = (first: number, end: number) =>
	Array.from({ length: end - first }, (_, index) => first + index);

/** The store of a worker that cannot end runs in its first 25 hours, as in a
 *  database outage, so the runs that fail then stay open. */
const losesFirstFinishes = (store: Layer.Layer<CrawlStore>) =>
	Layer.effect(
		CrawlStore,
		Effect.gen(function* () {
			const real = yield* CrawlStore;

			return CrawlStore.of({
				...real,
				finishRun: Effect.fnUntraced(function* (...args) {
					const now = yield* Clock.currentTimeMillis;

					if (now < Duration.toMillis("25 hours")) {
						return yield* Effect.die(new Error("connection lost"));
					}

					yield* real.finishRun(...args);
				}),
			});
		}),
	).pipe(Layer.provide(store));

const SAZ_RUNS = ["saz-courses:2031-32", "saz-courses:2032-33"].map(
	(sourcePart, index) => ({
		sourcePart,
		pages: [{ kind: "catalog" as const, path: catalogPath(2031 + index, 1) }],
	}),
);

const SMART_RUNS = [
	{ sourcePart: "smart-ukma:2031-09-01", pages: SMART_PAGES },
];

/** Opens runs as a worker that restarted mid-crawl finds them. */
const leaveOpen = (runs: typeof SAZ_RUNS | typeof SMART_RUNS) =>
	CrawlStore.use((store) => store.startRuns(runs));

const SOURCES = [
	{
		source: "САЗ",
		openRuns: SAZ_RUNS,
		refused: () => sazWorker({}, "wrong-password"),
		stops: {
			"it ends on another host": () => sazWorker({ detour: MFA }),
			"САЗ keeps no session": () => sazWorker({ callback: "no session" }),
		},
		siteDown: () => {
			const options: Mutable<saz.FakeOptions> = { callback: "error" };

			return {
				worker: sazWorker(options),
				recover: () => {
					options.callback = "session";
				},
			};
		},
		firstRequest: () => {
			const options: Mutable<saz.FakeOptions> = {};

			return {
				worker: sazWorker(options),
				answer: (status: number) => {
					options.pages = {
						"/course/catalog": () => new Response("error", { status }),
					};
				},
			};
		},
	},
	{
		source: "smart.ukma",
		openRuns: SMART_RUNS,
		refused: () => smartWorker({ refused: true }),
		stops: {
			"it ends on another host": () => smartWorker({ detour: MFA }),
			"the connection breaks": () => smartWorker({ callbackDown: true }),
			"the site turns the token down": () => smartWorker({ apiStatus: 401 }),
		},
		siteDown: () => {
			const options: Mutable<smart.FakeOptions> = { callbackStatus: 500 };

			return {
				worker: smartWorker(options),
				recover: () => {
					delete options.callbackStatus;
				},
			};
		},
		firstRequest: () => {
			const options: Mutable<smart.FakeOptions> = {};

			return {
				worker: smartWorker(options),
				answer: (status: number) => {
					options.listStatus = { "/api/department": status };
				},
			};
		},
	},
];

for (const {
	source,
	openRuns,
	refused,
	stops,
	siteDown,
	firstRequest,
} of SOURCES) {
	describe(`password posts of the ${source} loop`, () => {
		for (const [ending, worker] of Object.entries({
			"Microsoft refuses the password": refused,
			...stops,
		})) {
			it.effect(`stops after one when ${ending}`, () =>
				Effect.gen(function* () {
					const { posts, stopped } = yield* postsByDay(worker(), 3);

					assert.deepStrictEqual(posts, [1, 1, 1]);
					assert.isTrue(stopped);
				}).pipe(Effect.provide(makeMemoryStore().layer)),
			);
		}

		it.effect("stops after one when the refused run is left open", () =>
			Effect.gen(function* () {
				yield* leaveOpen(openRuns);
				const { posts, stopped } = yield* postsByDay(refused(), 3);

				assert.deepStrictEqual(posts, [1, 1, 1]);
				assert.isTrue(stopped);
			}).pipe(Effect.provide(losesFirstFinishes(makeMemoryStore().layer))),
		);

		it.effect(
			"sends one an hour for 24 tries while the site fails, then one a day until it recovers",
			() => {
				const { worker, recover } = siteDown();

				return Effect.gen(function* () {
					const { posts, stopped } = yield* postsByDay(worker, 5, (day) => {
						if (day === 4) recover();
					});

					// The fifth day's crawl still holds the session of the fourth's.
					assert.deepStrictEqual(posts, [24, 25, 26, 27, 27]);
					assert.isFalse(stopped);
				}).pipe(Effect.provide(makeMemoryStore().layer));
			},
		);

		it.effect("sends as many when the site fails on resumed runs", () => {
			const { worker } = siteDown();

			return Effect.gen(function* () {
				yield* leaveOpen(openRuns);
				const { posts } = yield* postsByDay(worker, 3);

				assert.deepStrictEqual(posts, [24, 25, 26]);
			}).pipe(Effect.provide(makeMemoryStore().layer));
		});

		it.effect("sends as many when the failed run is left open", () => {
			const { worker } = siteDown();

			return Effect.gen(function* () {
				yield* leaveOpen(openRuns);
				const { posts } = yield* postsByDay(worker, 3);

				assert.deepStrictEqual(posts, [24, 25, 26]);
			}).pipe(Effect.provide(losesFirstFinishes(makeMemoryStore().layer)));
		});
	});

	describe(`tries of the ${source} loop`, () => {
		it.effect(
			"go by the hour after the site fails the sign-in, then back to the usual time",
			() => {
				const { worker, recover } = siteDown();

				return Effect.gen(function* () {
					const tried = yield* triedHours(worker, 49, (hour) => {
						if (hour === 4) recover();
					});

					assert.deepStrictEqual(tried, [...hourly(0, 5), 24, 48]);
				}).pipe(Effect.provide(makeMemoryStore().layer));
			},
		);

		it.effect(
			"go by the hour while the first request fails, and count each outage anew",
			() => {
				const { worker, answer } = firstRequest();

				return Effect.gen(function* () {
					const tried = yield* triedHours(worker, 73, (hour) => {
						if (hour === 0 || hour === 24) answer(500);

						if (hour === 4) answer(404);
					});

					assert.deepStrictEqual(tried, [
						...hourly(0, 5),
						...hourly(24, 49),
						72,
					]);
				}).pipe(Effect.provide(makeMemoryStore().layer));
			},
		);
	});
}

describe("tries of the САЗ loop with a crawl every hour", () => {
	it.effect("still drop to one a day after 24 site failures", () =>
		Effect.gen(function* () {
			const worker = sazWorker(
				{ callback: "error" },
				"right-password",
				Duration.hours(1),
			);

			assert.deepStrictEqual(yield* triedHours(worker, 49), [
				...hourly(0, 25),
				48,
			]);
		}).pipe(Effect.provide(makeMemoryStore().layer)),
	);
});

describe("tries of the smart.ukma loop", () => {
	it.effect("stay a day apart when only a later list fails", () =>
		Effect.gen(function* () {
			const worker = smartWorker({ listStatus: { "/api/teacher": 500 } });

			assert.deepStrictEqual(yield* triedHours(worker, 25), [0, 24]);
		}).pipe(Effect.provide(makeMemoryStore().layer)),
	);
});
