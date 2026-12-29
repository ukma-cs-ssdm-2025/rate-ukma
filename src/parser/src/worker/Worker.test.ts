import { assert, describe, layer } from "@effect/vitest";
import {
	ConfigProvider,
	DateTime,
	Effect,
	Layer,
	Logger,
	Schema,
} from "effect";
import { FetchHttpClient } from "effect/http";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { TestDatabase, testDatabaseUrl } from "../db/testing.ts";
import { WorkerLive } from "./Worker.ts";

const MICROSOFT = "https://login.microsoftonline.com";

/** Both sites the worker signs in to, with the path Microsoft sends the
 *  account back to. */
const SITES = [
	{ source: "САЗ", host: "my.ukma.edu.ua", callback: "/auth/o365" },
	{
		source: "smart.ukma",
		host: "smart.ukma.edu.ua",
		callback: "/login/oauth2/code/azure",
	},
] as const;

type Site = (typeof SITES)[number];

const microsoftPage = (config: Record<string, string>) =>
	new Response(
		`<html><script>$Config=${JSON.stringify({
			urlPost: "/common/login",
			sFT: "flow-1",
			sCtx: "ctx-1",
			canary: "canary-1",
			...config,
		})};</script></html>`,
	);

const redirect = (location: string) =>
	new Response(null, { status: 302, headers: { location } });

const broken = (): Response => {
	throw new TypeError("fetch failed");
};

/** How a sign-in goes; a step left out goes well. */
interface SignIn {
	/** Microsoft's first page. */
	readonly form?: () => Response;
	/** Microsoft's answer to the password. */
	readonly password?: (site: Site) => Response;
	/** The site's answer when Microsoft sends the account back. */
	readonly callback?: () => Response;
	/** The site's answer to each page or list after the sign-in. */
	readonly page?: () => Response;
	/** Whether the site forgets the account right after the sign-in. */
	readonly forgets?: boolean;
	/** How sign-ins go once САЗ has dropped the session, at the second of the
	 *  three years it crawls. */
	readonly dropsTo?: SignIn;
}

const siteDown = (status: number): SignIn => ({
	callback: () => new Response("error", { status }),
});

/** Three years, so a sign-in that fails in the first run leaves two waiting. */
const CATALOG_YEARS = `<select name="filter[academic_year][]"><option value="2031">2031–2032</option><option value="2032">2032–2033</option><option value="2033">2033–2034</option></select>`;

const CATALOG_PAGE = `<div class="summary">Показані <b>1-1</b> із <b>1</b> записів.</div><a class="btn btn-block btn-default" href="/course/100001">Детальніше</a>`;

/** Microsoft, САЗ and smart.ukma at the HTTP edge. `posts` holds the source
 *  of each password post. */
const makeFakeWeb = (first: SignIn) => {
	const posts: Array<string> = [];
	/** Each request for a year's catalog page. */
	const catalogs: Array<string> = [];
	const signedIn = new Set<string>();
	const state = { signIn: first };

	const microsoft = (url: URL, method: string) => {
		const site = SITES.find(({ host }) => host === url.searchParams.get("app"));

		if (site === undefined) return new Response(null, { status: 404 });

		if (method !== "POST") {
			return (
				state.signIn.form?.() ??
				microsoftPage({ urlPost: `/common/login?app=${site.host}` })
			);
		}

		posts.push(site.source);

		return (
			state.signIn.password?.(site) ??
			redirect(`https://${site.host}${site.callback}?code=code-1`)
		);
	};

	const callback = (site: Site) => {
		const failed = state.signIn.callback?.();

		if (failed) return failed;

		if (!state.signIn.forgets) signedIn.add(site.host);

		return site.source === "САЗ"
			? new Response("<html>signed in</html>")
			: redirect("/get-user?accessToken=access-1&refreshToken=refresh-1");
	};

	const sazPage = (url: URL) => {
		if (url.search !== "") catalogs.push(url.search);

		if (url.pathname !== "/course/catalog") return new Response("[]");

		if (url.search === "") return new Response(CATALOG_YEARS);

		if (
			state.signIn.dropsTo &&
			url.searchParams.get("filter[academic_year][]") === "2032"
		) {
			signedIn.clear();
			state.signIn = state.signIn.dropsTo;

			return redirect("/auth/o365");
		}

		return new Response(CATALOG_PAGE);
	};

	const fetch = async (input: string | URL | Request, init?: RequestInit) => {
		const url = new URL(input instanceof Request ? input.url : input);

		if (url.origin === MICROSOFT) return microsoft(url, init?.method ?? "GET");

		const site = SITES.find(({ host }) => host === url.host);

		if (site === undefined) {
			const next = url.searchParams.get("next");

			return next === null ? new Response("<html>MFA</html>") : redirect(next);
		}

		if (url.searchParams.has("code") || url.searchParams.has("error")) {
			return callback(site);
		}

		if (url.pathname === "/auth/o365" || url.pathname === "/start-login") {
			return redirect(`${MICROSOFT}/common/oauth2/authorize?app=${site.host}`);
		}

		const failed = signedIn.has(site.host) && state.signIn.page?.();

		if (failed) return failed;

		if (site.source === "САЗ") {
			return signedIn.has(site.host) ? sazPage(url) : redirect("/auth/o365");
		}

		return signedIn.has(site.host)
			? new Response(JSON.stringify({ items: [], total: 0 }))
			: new Response(null, { status: 401 });
	};

	return { fetch, posts, catalogs, state, signOut: () => signedIn.clear() };
};

const Scheduled = Schema.Tuple([
	Schema.Literal("Next crawl scheduled"),
	Schema.Struct({ source: Schema.String, at: Schema.String }),
]);

const isScheduled = Schema.is(Scheduled);

/** Follows both loops by the worker's log. */
const makeLog = () => {
	const lines: Array<string> = [];
	/** When each source crawls next; never once its loop has stopped. */
	const nextAt = new Map<string, number>();

	const logger = Logger.make(({ message, logLevel }) => {
		const parts = Array.isArray(message) ? message : [message];
		const line = `${logLevel} ${parts.map(String).join(" ")}`;

		lines.push(line);

		if (isScheduled(parts)) {
			nextAt.set(parts[1].source, Date.parse(parts[1].at));
		}

		const stopped = /stopped until the worker restarts: the (\S+)/u.exec(line);

		if (stopped?.[1]) nextAt.set(stopped[1], Infinity);
	});

	return { lines, nextAt, logger };
};

/** Runs the real worker against the fake web, on a test clock. The database
 *  answers in real time, so each step waits until both loops sleep or have
 *  stopped. */
const startWorker = Effect.fnUntraced(function* (
	signIn: SignIn,
	restart = false,
) {
	const sql = yield* SqlClient.SqlClient;
	const web = makeFakeWeb(signIn);
	const log = makeLog();

	if (!restart) {
		yield* sql`TRUNCATE runs, run_pages, page_snapshots RESTART IDENTITY CASCADE`;
	}

	yield* Layer.build(
		WorkerLive.pipe(
			Layer.provide([
				Layer.succeed(FetchHttpClient.Fetch, web.fetch),
				Logger.layer([log.logger]),
				ConfigProvider.layer(
					ConfigProvider.fromEnvRecord({
						CORPORATE_EMAIL: "test.user@example.com",
						CORPORATE_PASSWORD: "password-1",
						SAZ_REQUEST_GAP: "0 millis",
						SMART_REQUEST_GAP: "0 millis",
					}),
				),
			]),
		),
	);

	const settle = Effect.gen(function* () {
		const now = DateTime.toEpochMillis(yield* DateTime.now);

		while (SITES.some(({ source }) => (log.nextAt.get(source) ?? 0) <= now)) {
			yield* Effect.promise(
				() => new Promise((resolve) => setTimeout(resolve, 2)),
			);

			// The clients wait a few seconds before they ask again for a page
			// that answered 5xx.
			if (web.state.signIn.page) yield* TestClock.adjust("2 seconds");
		}
	});

	/** The password posts of each source since the last call. */
	const newPosts = () => {
		const seen = web.posts.splice(0);

		return SITES.map(
			({ source }) => seen.filter((post) => post === source).length,
		);
	};

	/** Lets the hours pass one by one and returns their password posts of САЗ
	 *  and smart.ukma. */
	const hours = Effect.fnUntraced(function* (count: number) {
		for (let hour = 0; hour < count; hour++) {
			yield* TestClock.adjust("1 hour");
			yield* settle;
		}

		return newPosts();
	});

	yield* settle;

	return { web, log, hours, day: hours(24), firstPosts: newPosts() };
});

/** Starts the worker when a crawl is due, 30 hours after a good one. */
const startAfterGoodRuns = Effect.fnUntraced(function* (signIn: SignIn) {
	const sql = yield* SqlClient.SqlClient;

	yield* sql`TRUNCATE runs, run_pages, page_snapshots RESTART IDENTITY CASCADE`;
	yield* sql`
		INSERT INTO runs (source_part, status, started_at, finished_at)
		SELECT part, 'succeeded', now() - interval '30 hours', now() - interval '26 hours'
		FROM unnest(ARRAY['saz-courses:2032-33', 'smart-ukma:2031-09-01']) AS part
	`;

	return yield* startWorker(signIn, true);
});

const ageByAnHour = Effect.gen(function* () {
	const sql = yield* SqlClient.SqlClient;

	yield* sql`UPDATE runs SET started_at = started_at - interval '1 hour'`;
	yield* sql`UPDATE run_pages SET claimed_at = claimed_at - interval '1 hour'`;
});

/** Whether the latest run of САЗ and of smart.ukma failed. */
const lastFailed = Effect.gen(function* () {
	const sql = yield* SqlClient.SqlClient;

	const runs = yield* sql<{ readonly failed: boolean }>`
		SELECT DISTINCT ON (split_part(source_part, ':', 1)) status = 'failed' AS failed
		FROM runs ORDER BY split_part(source_part, ':', 1), id DESC
	`;

	return runs.map(({ failed }) => failed);
});

/** The statuses of the САЗ runs, oldest first. */
const sazStatuses = Effect.gen(function* () {
	const sql = yield* SqlClient.SqlClient;

	const runs = yield* sql<{ readonly status: string }>`
		SELECT status FROM runs WHERE source_part LIKE 'saz-courses:%' ORDER BY id
	`;

	return runs.map(({ status }) => status);
});

const SIGNED_IN = SITES.map(({ source }) => `Info Signed in to ${source}`);

const REFUSED: SignIn = {
	password: () => microsoftPage({ sErrorCode: "50126" }),
};

const STOPPED = SITES.map(
	({ source }) =>
		`Error Crawling stopped until the worker restarts: the ${source} sign-in failed`,
);

/** The sign-ins after which another try could lock the account, or that need
 *  someone to act. */
const FINAL: ReadonlyArray<{
	readonly name: string;
	readonly signIn: SignIn;
	readonly reason: string;
	readonly posts?: number;
}> = [
	{
		name: "Microsoft refuses the password",
		signIn: REFUSED,
		reason: "Microsoft error 50126",
	},
	{
		name: "Microsoft shows a form again",
		signIn: { password: () => microsoftPage({ pgid: "ConvergedSignIn" }) },
		reason: "stopped on the Microsoft page ConvergedSignIn",
	},
	{
		name: "Microsoft answers the password with a 500",
		signIn: { password: () => new Response("error", { status: 500 }) },
		reason: "the Microsoft form did not parse",
	},
	{
		name: "the sign-in ends on another host",
		signIn: { password: () => redirect("https://mfa.example.com/setup") },
		reason: "stopped on mfa.example.com",
	},
	{
		name: "Microsoft sends a refusal back and the site answers it with a 500",
		signIn: {
			password: ({ host, callback }) =>
				redirect(`https://${host}${callback}?error=access_denied`),
			...siteDown(500),
		},
		reason: "the sign-in ended with HTTP 500",
	},
	{
		name: "another host brings a code and the site then answers with a 500",
		signIn: {
			password: ({ host, callback }) =>
				redirect(
					`https://mfa.example.com/setup?code=code-1&next=${encodeURIComponent(`https://${host}${callback}?error=1`)}`,
				),
			...siteDown(500),
		},
		reason: "the sign-in ended with HTTP 500",
	},
	{
		name: "the site refuses the account with a 403",
		signIn: siteDown(403),
		reason: "the sign-in ended with HTTP 403",
	},
	{
		name: "the connection breaks before Microsoft answers",
		signIn: { password: broken },
		reason: "the connection broke after the password",
	},
	{
		name: "the connection breaks on the way back to the site",
		signIn: { callback: broken },
		reason: "the connection broke after the password",
	},
	{
		name: "the first form does not parse",
		signIn: { form: () => new Response("<html>new page</html>") },
		reason: "the Microsoft form did not parse",
		posts: 0,
	},
	{
		name: "the site is signed out right after the sign-in",
		signIn: { forgets: true },
		reason: "after a fresh sign-in",
	},
];

describe("WorkerLive", () => {
	layer(TestDatabase(testDatabaseUrl), {
		timeout: 30_000,
		excludeTestServices: true,
	})((it) => {
		for (const { name, signIn, reason, posts = 1 } of FINAL) {
			it.effect(`stops for good when ${name}`, () =>
				Effect.gen(function* () {
					const { log, day, firstPosts } = yield* startWorker(signIn);

					assert.deepStrictEqual(firstPosts, [posts, posts]);
					assert.deepStrictEqual(yield* day, [0, 0]);
					assert.deepStrictEqual(yield* day, [0, 0]);
					assert.deepStrictEqual(yield* day, [0, 0]);

					assert.includeMembers(log.lines, STOPPED);
					assert.strictEqual(
						log.lines.filter((line) => line.includes(reason)).length,
						2,
					);
				}).pipe(Effect.provide(TestClock.layer())),
			);
		}

		for (const status of [500, 503]) {
			it.effect(
				`tries by the hour for a day while the sites answer ${status}, then once a day until they recover`,
				() =>
					Effect.gen(function* () {
						const { web, log, day, firstPosts } = yield* startWorker(
							siteDown(status),
						);

						assert.deepStrictEqual(firstPosts, [1, 1]);
						assert.deepStrictEqual(yield* day, [24, 24]);
						assert.deepStrictEqual(yield* day, [1, 1]);
						assert.deepStrictEqual(yield* day, [1, 1]);

						// Each failure is an error line, which the alerts read.
						assert.strictEqual(
							log.lines.filter(
								(line) =>
									line.startsWith("Error") &&
									line.includes(`the sign-in ended with HTTP ${status}`),
							).length,
							2 * 27,
						);
						assert.notInclude(log.lines.join("\n"), "Signed in to");

						web.state.signIn = {};

						assert.deepStrictEqual(yield* day, [1, 1]);
						assert.includeMembers(log.lines, SIGNED_IN);
						assert.notInclude(log.lines.join("\n"), "Crawling stopped");
						assert.deepStrictEqual(yield* lastFailed, [false, false]);
					}).pipe(Effect.provide(TestClock.layer())),
			);
		}

		it.effect(
			"goes back to the daily schedule once the sites recover, and counts the next outage anew",
			() =>
				Effect.gen(function* () {
					const { web, hours, firstPosts } = yield* startWorker(siteDown(500));

					assert.deepStrictEqual(firstPosts, [1, 1]);
					assert.deepStrictEqual(yield* hours(3), [3, 3]);

					web.state.signIn = {};

					assert.deepStrictEqual(yield* hours(1), [1, 1]);
					assert.deepStrictEqual(yield* lastFailed, [false, false]);

					web.signOut();
					web.state.signIn = siteDown(500);

					// The next crawl is at the time of day of the first try.
					assert.deepStrictEqual(yield* hours(19), [0, 0]);
					assert.deepStrictEqual(yield* hours(1), [1, 1]);
					assert.deepStrictEqual(yield* hours(24), [24, 24]);
					assert.deepStrictEqual(yield* hours(24), [1, 1]);
				}).pipe(Effect.provide(TestClock.layer())),
		);

		it.effect(
			"tries by the hour for a day while the sites answer 500 after the sign-in, then once a day",
			() =>
				Effect.gen(function* () {
					const { web, log, day, hours } = yield* startAfterGoodRuns({
						page: () => new Response("error", { status: 500 }),
					});

					const tries = () =>
						["Error Crawl failed", "Error smart.ukma crawl failed"].map(
							(start) =>
								log.lines.filter((line) => line.startsWith(start)).length,
						);

					assert.deepStrictEqual(tries(), [1, 1]);
					assert.deepStrictEqual(yield* lastFailed, [true, true]);

					yield* day;
					assert.deepStrictEqual(tries(), [25, 25]);

					yield* day;
					assert.deepStrictEqual(tries(), [26, 26]);

					web.state.signIn = {};
					yield* hours(24);
					assert.deepStrictEqual(tries(), [26, 26]);
					assert.deepStrictEqual(yield* lastFailed, [false, false]);
				}).pipe(Effect.provide(TestClock.layer())),
		);

		it.effect(
			"resumes a САЗ crawl by the hour after a sign-in that the site failed mid-crawl",
			() =>
				Effect.gen(function* () {
					const { web, day, hours, firstPosts } = yield* startWorker({
						dropsTo: siteDown(500),
					});

					// The first post opened the session that САЗ then dropped.
					assert.strictEqual(firstPosts[0], 2);
					assert.deepStrictEqual(yield* sazStatuses, [
						"succeeded",
						"running",
						"running",
					]);
					assert.strictEqual((yield* day)[0], 24);
					assert.strictEqual((yield* day)[0], 1);

					web.state.signIn = {};
					web.catalogs.length = 0;

					assert.strictEqual((yield* hours(24))[0], 1);
					assert.deepStrictEqual(yield* sazStatuses, [
						"succeeded",
						"succeeded",
						"succeeded",
					]);
					// The year read before the failure is not read again.
					assert.strictEqual(web.catalogs.length, 2);
				}).pipe(Effect.provide(TestClock.layer())),
		);

		it.effect(
			"resumes an open crawl after a restart, but not within ten minutes of its last page",
			() =>
				Effect.gen(function* () {
					const sql = yield* SqlClient.SqlClient;

					yield* startWorker({ dropsTo: siteDown(500) }).pipe(Effect.scoped);
					// A crawl runs for hours, so its start says nothing here.
					yield* sql`UPDATE runs SET started_at = started_at - interval '3 hours'`;

					for (let crash = 0; crash < 5; crash++) {
						const { firstPosts } = yield* startWorker(siteDown(500), true).pipe(
							Effect.scoped,
						);

						assert.strictEqual(firstPosts[0], 0);
					}

					yield* sql`UPDATE run_pages SET claimed_at = claimed_at - interval '1 hour'`;

					const resumed = yield* startWorker(siteDown(500), true).pipe(
						Effect.scoped,
					);

					assert.strictEqual(resumed.firstPosts[0], 1);

					// That try counts, although it asked for the same page.
					const again = yield* startWorker(siteDown(500), true);

					assert.strictEqual(again.firstPosts[0], 0);
				}).pipe(Effect.provide(TestClock.layer())),
		);

		it.effect(
			"tries at once after a restart when the last run failed, but not within ten minutes",
			() =>
				Effect.gen(function* () {
					const restart = (signIn: SignIn) =>
						startWorker(signIn, true).pipe(
							Effect.flatMap(({ firstPosts, day }) =>
								Effect.map(day, (dayPosts) => ({ firstPosts, dayPosts })),
							),
							Effect.scoped,
						);

					yield* startAfterGoodRuns(REFUSED).pipe(Effect.scoped);

					// A crash loop: each start comes right after the failed one.
					for (let crash = 0; crash < 5; crash++) {
						const { firstPosts } = yield* startWorker(REFUSED, true).pipe(
							Effect.scoped,
						);

						assert.deepStrictEqual(firstPosts, [0, 0]);
					}

					// Left running, it tries once after the ten minutes, then stops.
					assert.deepStrictEqual(yield* restart(REFUSED), {
						firstPosts: [0, 0],
						dayPosts: [1, 1],
					});

					yield* ageByAnHour;

					assert.deepStrictEqual(yield* restart(REFUSED), {
						firstPosts: [1, 1],
						dayPosts: [0, 0],
					});

					yield* ageByAnHour;

					const recovered = yield* startWorker({}, true).pipe(Effect.scoped);

					assert.deepStrictEqual(recovered.firstPosts, [1, 1]);

					yield* ageByAnHour;

					// The last run succeeded, so its 24 hours hold.
					const { hours, firstPosts } = yield* startWorker({}, true);

					assert.deepStrictEqual(firstPosts, [0, 0]);
					assert.deepStrictEqual(yield* hours(22), [0, 0]);
					assert.deepStrictEqual(yield* hours(1), [1, 1]);
				}).pipe(Effect.provide(TestClock.layer())),
		);

		for (const { name, signIn, posts } of [
			{ name: "at the start", signIn: REFUSED, posts: 1 },
			{ name: "mid-crawl", signIn: { dropsTo: REFUSED }, posts: 2 },
		]) {
			it.effect(
				`stops after a refusal ${name} that the database fails to record`,
				() =>
					Effect.gen(function* () {
						const sql = yield* SqlClient.SqlClient;

						yield* Effect.acquireRelease(
							sql`
								CREATE FUNCTION fail_update() RETURNS trigger LANGUAGE plpgsql AS $$
								BEGIN RAISE EXCEPTION 'update failed'; END $$
							`.pipe(
								Effect.andThen(sql`
									CREATE TRIGGER fail_update BEFORE UPDATE ON runs FOR EACH ROW
									WHEN (NEW.status = 'failed') EXECUTE FUNCTION fail_update()
								`),
							),
							() => sql`DROP FUNCTION fail_update CASCADE`.pipe(Effect.orDie),
						);

						const { day, log, firstPosts } = yield* startAfterGoodRuns(signIn);

						assert.strictEqual(firstPosts[0], posts);
						assert.strictEqual((yield* day)[0], 0);
						assert.include(log.lines, STOPPED[0]);

						// smart.ukma signs in well when only САЗ drops its session.
						if (signIn === REFUSED) {
							assert.strictEqual(firstPosts[1], posts);
							assert.include(log.lines, STOPPED[1]);
							assert.strictEqual(
								log.lines.filter((line) => line.startsWith("Error Crawling"))
									.length,
								2,
							);
						}
					}).pipe(Effect.provide(TestClock.layer())),
			);
		}
	});
});
