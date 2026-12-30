import { readFileSync } from "node:fs";
import { assert, describe, it } from "@effect/vitest";
import {
	Clock,
	DateTime,
	Duration,
	Effect,
	Fiber,
	Layer,
	Logger,
} from "effect";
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

/** Runs the loop from 28 December, 22:05, for `hours` and returns the times it
 *  began to ask the site for anything, as `28T22:05`. `beforeMinute` runs
 *  before each minute with its time. */
const tryTimes = Effect.fnUntraced(function* <E>(
	worker: {
		readonly loop: Effect.Effect<void, E, CrawlStore>;
		readonly visits: ReadonlyArray<string>;
	},
	hours: number,
	beforeMinute: (time: string) => void = () => {},
) {
	const start = Date.parse("2031-12-28T22:05:00Z");
	const times: Array<string> = [];
	let seen = 0;
	let busy = false;

	yield* TestClock.setTime(start);

	const fiber = yield* Effect.forkChild(worker.loop);

	for (let minute = 0; minute <= hours * 60; minute++) {
		const now = start + minute * 60_000;
		const time = DateTime.formatIso(DateTime.makeUnsafe(now)).slice(8, 16);

		beforeMinute(time);
		yield* TestClock.setTime(now);
		yield* settle;

		// The clients ask again within a minute for a page that answered 5xx.
		const asked = worker.visits.length > seen;

		if (asked && !busy) times.push(time);

		busy = asked;
		seen = worker.visits.length;
	}

	yield* Fiber.interrupt(fiber);

	return times;
});

/** The hours of `times`: a page's retries take a few minutes of test clock. */
const hoursOf = (times: ReadonlyArray<string>) =>
	times.map((time) => time.slice(0, 5));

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

/** The store of a worker whose crawls take 100 minutes to reach the site. */
const slowStart = (store: Layer.Layer<CrawlStore>) =>
	Layer.effect(
		CrawlStore,
		CrawlStore.use((real) =>
			Effect.succeed(
				CrawlStore.of({
					...real,
					lockCrawl: (key) =>
						Effect.sleep("100 minutes").pipe(
							Effect.andThen(real.lockCrawl(key)),
						),
				}),
			),
		),
	).pipe(Layer.provide(store));

const ALERT_RULES = readFileSync(
	new URL("../../../../infra/deploy/parser/grafana/rules.tf", import.meta.url),
	"utf8",
);

/** The patterns of the sign-in alert, which finds the worker's lines by their
 *  words. Without them in the file every line is lost, and the tests fail. */
const ALERT_LINE = new RegExp(
	/\|~ "(Crawling [^"]+)"/u.exec(ALERT_RULES)?.[1] ?? "(?!)",
	"u",
);

const ALERT_EVENT = new RegExp(
	/regexp `(\(\?P<event>[^`]+)`/u
		.exec(ALERT_RULES)?.[1]
		?.replaceAll("(?P<", "(?<") ?? "(?!)",
	"u",
);

/** Collects what the sign-in alert reads from the log: event and source. */
const readAsAlert = () => {
	const events: Array<string> = [];

	const logger = Logger.layer([
		Logger.make(({ message }) => {
			const line = [message].flat().map(String).join(" ");
			const read = ALERT_LINE.test(line) && ALERT_EVENT.exec(line)?.groups;

			if (read) events.push(`${read["event"]} ${read["source"]}`);
		}),
	]);

	return { events, logger };
};

/** A САЗ catalog of one year with one course, enough for a good crawl. */
const CATALOG = `<select name="filter[academic_year][]"><option value="2031">2031–2032</option></select><div class="summary">Показані <b>1-1</b> із <b>1</b> записів.</div><a class="btn btn-block btn-default" href="/course/100001">Детальніше</a>`;

const goodCatalog = { "/course/catalog": () => new Response(CATALOG) };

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
			const options: Mutable<saz.FakeOptions> = {
				callback: "error",
				pages: goodCatalog,
			};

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
				fail: () => {
					options.pages = {
						"/course/catalog": () => new Response("error", { status: 500 }),
					};
				},
				recover: () => {
					options.pages = goodCatalog;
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
				fail: () => {
					options.listStatus = { "/api/department": 500 };
				},
				recover: () => {
					delete options.listStatus;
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
			"sends five on the first day the site fails, then one a day until it recovers",
			() => {
				const { worker, recover } = siteDown();

				return Effect.gen(function* () {
					const { posts, stopped } = yield* postsByDay(worker, 5, (day) => {
						if (day === 4) recover();
					});

					// The fifth day's crawl still holds the session of the fourth's.
					assert.deepStrictEqual(posts, [5, 6, 7, 8, 8]);
					assert.isFalse(stopped);
				}).pipe(Effect.provide(makeMemoryStore().layer));
			},
		);

		it.effect("sends as many when the site fails on resumed runs", () => {
			const { worker } = siteDown();

			return Effect.gen(function* () {
				yield* leaveOpen(openRuns);
				const { posts } = yield* postsByDay(worker, 3);

				assert.deepStrictEqual(posts, [5, 6, 7]);
			}).pipe(Effect.provide(makeMemoryStore().layer));
		});

		it.effect("sends as many when the failed run is left open", () => {
			const { worker } = siteDown();

			return Effect.gen(function* () {
				yield* leaveOpen(openRuns);
				const { posts } = yield* postsByDay(worker, 3);

				assert.deepStrictEqual(posts, [5, 6, 7]);
			}).pipe(Effect.provide(losesFirstFinishes(makeMemoryStore().layer)));
		});
	});

	describe(`tries of the ${source} loop`, () => {
		it.effect(
			"come after 1, 2, 4 and 8 hours while the site fails the sign-in, then at the usual time",
			() => {
				const { worker } = siteDown();

				return Effect.gen(function* () {
					assert.deepStrictEqual(yield* tryTimes(worker, 72), [
						"28T22:05",
						"28T23:05",
						"29T01:05",
						"29T05:05",
						"29T13:05",
						"29T22:05",
						"30T22:05",
						"31T22:05",
					]);
				}).pipe(Effect.provide(makeMemoryStore().layer));
			},
		);

		it.effect("go back to the usual time after a good crawl", () => {
			const { worker, recover } = siteDown();
			const store = makeMemoryStore();

			return Effect.gen(function* () {
				const times = yield* tryTimes(worker, 48, (time) => {
					if (time === "29T01:00") recover();
				});

				assert.deepStrictEqual(times, [
					"28T22:05",
					"28T23:05",
					"29T01:05",
					"29T22:05",
					"30T22:05",
				]);
				assert.strictEqual(store.finished.at(-1)?.status, "succeeded");
			}).pipe(Effect.provide(store.layer));
		});

		it.effect(
			"come as often while the first request fails, and a good crawl resets the waits",
			() => {
				const { worker, fail, recover } = firstRequest();

				return Effect.gen(function* () {
					const times = yield* tryTimes(worker, 49, (time) => {
						if (time === "28T22:05" || time === "29T22:00") fail();

						if (time === "29T05:00") recover();
					});

					assert.deepStrictEqual(hoursOf(times), [
						"28T22",
						"28T23",
						"29T01",
						"29T05",
						"29T22",
						"29T23",
						"30T01",
						"30T05",
						"30T13",
						"30T22",
					]);
				}).pipe(Effect.provide(makeMemoryStore().layer));
			},
		);

		it.effect("skip a usual time less than an hour away", () => {
			const { worker } = siteDown();

			return Effect.gen(function* () {
				// The fifth try ends at 21:25, so 22:05 is too near.
				assert.deepStrictEqual(yield* tryTimes(worker, 50), [
					"28T23:45",
					"29T02:25",
					"29T06:05",
					"29T11:45",
					"29T21:25",
					"30T23:45",
				]);
			}).pipe(Effect.provide(slowStart(makeMemoryStore().layer)));
		});
	});

	describe(`log lines of the ${source} loop, as the sign-in alert reads them`, () => {
		it.effect("warn after each site failure and not after a good crawl", () => {
			const { worker, recover } = siteDown();
			const { events, logger } = readAsAlert();

			return Effect.gen(function* () {
				yield* tryTimes(worker, 48, (time) => {
					if (time === "29T01:00") recover();
				});

				assert.deepStrictEqual(events, [
					`next crawl: the ${source}`,
					`next crawl: the ${source}`,
					`Signed in to ${source}`,
				]);
			}).pipe(Effect.provide([makeMemoryStore().layer, logger]));
		});

		it.effect("say once that a refused password stopped the crawls", () => {
			const { events, logger } = readAsAlert();

			return Effect.gen(function* () {
				yield* tryTimes(refused(), 25);

				assert.deepStrictEqual(events, [`restarts: the ${source}`]);
			}).pipe(Effect.provide([makeMemoryStore().layer, logger]));
		});
	});
}

describe("tries of the САЗ loop", () => {
	it.effect("drop to one a day with a crawl every hour too", () =>
		Effect.gen(function* () {
			const worker = sazWorker(
				{ callback: "error" },
				"right-password",
				Duration.hours(1),
			);

			const times = yield* tryTimes(worker, 48);

			assert.deepStrictEqual(times.slice(4), [
				"29T13:05",
				"29T22:05",
				"30T22:05",
			]);
		}).pipe(Effect.provide(makeMemoryStore().layer)),
	);

	it.effect("send two posts each when the site fails in mid-crawl", () => {
		const options: Mutable<saz.FakeOptions> = {};
		const worker = sazWorker(options);

		// Each crawl signs in well, then САЗ drops the session at the first course
		// and fails the new sign-in.
		options.pages = {
			...goodCatalog,
			"/course/100001": () => {
				options.callback = "error";

				return new Response(null, {
					status: 302,
					headers: { location: "/auth/o365" },
				});
			},
		};

		return Effect.gen(function* () {
			const times = yield* tryTimes(worker, 47, () => {
				options.callback = "session";
			});

			assert.strictEqual(times.length, 6);
			assert.strictEqual(smart.count(worker.visits, PASSWORD), 12);
		}).pipe(Effect.provide(makeMemoryStore().layer));
	});
});

describe("tries of the smart.ukma loop", () => {
	it.effect("stay a day apart when only a later list fails", () =>
		Effect.gen(function* () {
			const worker = smartWorker({ listStatus: { "/api/teacher": 500 } });

			assert.deepStrictEqual(hoursOf(yield* tryTimes(worker, 25)), [
				"28T22",
				"29T22",
			]);
		}).pipe(Effect.provide(makeMemoryStore().layer)),
	);
});
