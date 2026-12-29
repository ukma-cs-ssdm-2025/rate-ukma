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
	/** Whether the site forgets the account right after the sign-in. */
	readonly forgets?: boolean;
	/** Whether САЗ drops the session at the first catalog page of a year and
	 *  answers 500 to each sign-in from then on. */
	readonly dropsMidCrawl?: boolean;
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
		if (url.pathname !== "/course/catalog") return new Response("[]");

		if (url.search === "") return new Response(CATALOG_YEARS);

		if (state.signIn.dropsMidCrawl) {
			signedIn.clear();
			state.signIn = siteDown(500);

			return redirect("/auth/o365");
		}

		return new Response(CATALOG_PAGE);
	};

	const fetch = async (input: string | URL | Request, init?: RequestInit) => {
		const url = new URL(input instanceof Request ? input.url : input);

		if (url.origin === MICROSOFT) return microsoft(url, init?.method ?? "GET");

		const site = SITES.find(({ host }) => host === url.host);

		if (site === undefined) return new Response("<html>MFA</html>");

		if (url.searchParams.has("code") || url.searchParams.has("error")) {
			return callback(site);
		}

		if (url.pathname === "/auth/o365" || url.pathname === "/start-login") {
			return redirect(`${MICROSOFT}/common/oauth2/authorize?app=${site.host}`);
		}

		if (site.source === "САЗ") {
			return signedIn.has(site.host) ? sazPage(url) : redirect("/auth/o365");
		}

		return signedIn.has(site.host)
			? new Response(JSON.stringify({ items: [], total: 0 }))
			: new Response(null, { status: 401 });
	};

	return { fetch, posts, state };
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
const startWorker = Effect.fnUntraced(function* (signIn: SignIn) {
	const sql = yield* SqlClient.SqlClient;
	const web = makeFakeWeb(signIn);
	const log = makeLog();

	yield* sql`TRUNCATE runs, run_pages, page_snapshots RESTART IDENTITY CASCADE`;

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
		}
	});

	/** The password posts of each source since the last call. */
	const newPosts = () => {
		const seen = web.posts.splice(0);

		return SITES.map(
			({ source }) => seen.filter((post) => post === source).length,
		);
	};

	/** Lets a day pass by the hour, so a crawl that resumes after an hour
	 *  shows, and returns the day's password posts of САЗ and smart.ukma. */
	const day = Effect.gen(function* () {
		for (let hour = 0; hour < 24; hour++) {
			yield* TestClock.adjust("1 hour");
			yield* settle;
		}

		return newPosts();
	});

	yield* settle;

	return { web, log, day, firstPosts: newPosts() };
});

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
		signIn: { password: () => microsoftPage({ sErrorCode: "50126" }) },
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
				`signs in once a day while the sites answer ${status}, until they recover`,
				() =>
					Effect.gen(function* () {
						const sql = yield* SqlClient.SqlClient;

						const { web, log, day, firstPosts } = yield* startWorker(
							siteDown(status),
						);

						assert.deepStrictEqual(firstPosts, [1, 1]);
						assert.deepStrictEqual(yield* day, [1, 1]);
						assert.deepStrictEqual(yield* day, [1, 1]);
						assert.deepStrictEqual(yield* day, [1, 1]);

						// Each failure is an error line, which the alerts read.
						assert.strictEqual(
							log.lines.filter(
								(line) =>
									line.startsWith("Error") &&
									line.includes(`the sign-in ended with HTTP ${status}`),
							).length,
							8,
						);
						assert.notInclude(log.lines.join("\n"), "Signed in to");

						web.state.signIn = {};

						assert.deepStrictEqual(yield* day, [1, 1]);
						assert.includeMembers(log.lines, [
							"Info Signed in to САЗ",
							"Info Signed in to smart.ukma",
						]);
						assert.notInclude(log.lines.join("\n"), "Crawling stopped");

						const succeeded = yield* sql<{ readonly source: string }>`
							SELECT DISTINCT split_part(source_part, ':', 1) AS source
							FROM runs WHERE status = 'succeeded' ORDER BY 1
						`;

						assert.deepStrictEqual(
							succeeded.map(({ source }) => source),
							["saz-courses", "smart-ukma"],
						);
					}).pipe(Effect.provide(TestClock.layer())),
			);
		}

		it.effect(
			"waits for the next daily crawl when САЗ fails a sign-in mid-crawl",
			() =>
				Effect.gen(function* () {
					const sql = yield* SqlClient.SqlClient;

					const { day, firstPosts } = yield* startWorker({
						dropsMidCrawl: true,
					});

					// The first post opened the session that САЗ then dropped.
					assert.strictEqual(firstPosts[0], 2);

					const runs = yield* sql<{ readonly status: string }>`
						SELECT status FROM runs WHERE source_part LIKE 'saz-courses:%'
					`;

					assert.strictEqual((yield* day)[0], 1);
					assert.strictEqual((yield* day)[0], 1);
					assert.deepStrictEqual(
						runs.map(({ status }) => status),
						["failed", "failed", "failed"],
					);
				}).pipe(Effect.provide(TestClock.layer())),
		);
	});
});
