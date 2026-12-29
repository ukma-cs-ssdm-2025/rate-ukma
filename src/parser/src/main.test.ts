import { execFileSync, spawn } from "node:child_process";
import {
	createServer as createHttpServer,
	type IncomingMessage,
	type ServerResponse,
} from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { type AddressInfo, connect, type Server } from "node:net";
import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { TestDatabase, testDatabaseUrl } from "./db/testing.ts";
import { SMART_PAGES } from "./smart/crawl.ts";

const MICROSOFT = "login.microsoftonline.com";

const MICROSOFT_PAGE = `<html><script>$Config=${JSON.stringify({
	urlPost: "/common/login",
	sFT: "flow-1",
	sCtx: "ctx-1",
	canary: "canary-1",
})};</script></html>`;

/** Microsoft, САЗ and smart.ukma by the `Host` header. A sign-in that starts
 *  on a site carries its host in Microsoft's cookie. */
const makeFakeWeb = () => {
	const posts: Array<string> = [];
	let sazSignedIn = false;

	const handle = (request: IncomingMessage, response: ServerResponse) => {
		const host = request.headers.host ?? "";
		const url = new URL(request.url ?? "/", `https://${host}`);

		const redirect = (location: string) =>
			response.writeHead(302, { location }).end();

		const authorize = () =>
			redirect(`https://${MICROSOFT}/common/oauth2/authorize?app=${host}`);

		request.resume();

		if (host === MICROSOFT) {
			if (request.method !== "POST") {
				response
					.setHeader("set-cookie", `app=${url.searchParams.get("app")}; path=/`)
					.end(MICROSOFT_PAGE);

				return;
			}

			const app = /app=([^;]+)/u.exec(request.headers.cookie ?? "")?.[1] ?? "";

			posts.push(app);
			redirect(
				app === "my.ukma.edu.ua"
					? `https://${app}/auth/o365?code=code-1`
					: `https://${app}/login/oauth2/code/azure?code=code-1`,
			);

			return;
		}

		if (host === "my.ukma.edu.ua") {
			if (url.searchParams.has("code")) {
				sazSignedIn = true;
				response.end("<html>signed in</html>");
			} else if (url.pathname === "/auth/o365") authorize();
			else if (sazSignedIn) response.end("<html>no years</html>");
			else redirect("/auth/o365");

			return;
		}

		if (url.pathname === "/start-login") authorize();
		else if (url.searchParams.has("code")) {
			redirect("/get-user?accessToken=access-1&refreshToken=refresh-1");
		} else if (request.headers.authorization === "Bearer access-1") {
			response.end(JSON.stringify({ items: [], total: 0 }));
		} else response.writeHead(401).end();
	};

	return { posts, handle };
};

const listen = <S extends Server>(server: S) =>
	Effect.acquireRelease(
		Effect.callback<number>((resume) => {
			server.listen(0, "127.0.0.1", () => {
				// SAFETY: a server listening on a TCP port has an AddressInfo.
				resume(Effect.succeed((server.address() as AddressInfo).port));
			});
		}),
		() => Effect.sync(() => server.close()),
	);

/** Runs `node src/main.ts <command>` as live does, with its own fetch and
 *  telemetry on, until it exits or `isDone` accepts its output. Every request
 *  goes through a local proxy that answers for each host, so none leaves the
 *  machine: a Node without `--use-env-proxy` refuses to start. */
const runCommand = Effect.fnUntraced(function* (
	command: string,
	isDone: (output: string) => boolean = () => false,
) {
	const sql = yield* SqlClient.SqlClient;

	const [database] = yield* sql<{ readonly name: string }>`
		SELECT current_database() AS name
	`;

	const databaseUrl = new URL(testDatabaseUrl);
	databaseUrl.pathname = `/${database?.name ?? ""}`;

	const web = makeFakeWeb();

	const pem = execFileSync(
		"openssl",
		"req -x509 -newkey rsa:2048 -nodes -subj /CN=localhost -days 1 -keyout - -out -".split(
			" ",
		),
		{ stdio: ["ignore", "pipe", "ignore"] },
	);

	const webPort = yield* listen(
		createHttpsServer({ key: pem, cert: pem }, web.handle),
	);

	const exports: Array<string> = [];

	const proxy = createHttpServer((request, response) => {
		exports.push(request.url ?? "");
		request.resume();
		response.end("{}");
	}).on("connect", (_, client) => {
		const upstream = connect(webPort, "127.0.0.1", () => {
			client.write("HTTP/1.1 200 OK\r\n\r\n");
			client.pipe(upstream).pipe(client);
		});

		upstream.on("error", () => client.destroy());
		client.on("error", () => upstream.destroy());
	});

	const proxyUrl = `http://127.0.0.1:${yield* listen(proxy)}`;

	const { code, output } = yield* Effect.callback<{
		readonly code: number | null;
		readonly output: string;
	}>((resume) => {
		const child = spawn(
			process.execPath,
			["--use-env-proxy", "src/main.ts", command],
			{
				env: {
					DATABASE_URL: databaseUrl.href,
					CORPORATE_EMAIL: "test.user@example.com",
					CORPORATE_PASSWORD: "password-1",
					SAZ_REQUEST_GAP: "0 millis",
					SMART_REQUEST_GAP: "0 millis",
					OTEL_EXPORTER_OTLP_ENDPOINT: proxyUrl,
					HTTP_PROXY: proxyUrl,
					HTTPS_PROXY: proxyUrl,
					NO_PROXY: "127.0.0.1",
					NODE_TLS_REJECT_UNAUTHORIZED: "0",
				},
			},
		);

		let output = "";

		const read = (chunk: Buffer) => {
			output += chunk.toString();

			if (isDone(output)) child.kill();
		};

		child.stdout.on("data", read);
		child.stderr.on("data", read);
		child.on("close", (code) => resume(Effect.succeed({ code, output })));

		return Effect.sync(() => child.kill());
	});

	return { code, output, exports, posts: web.posts };
});

layer(TestDatabase(testDatabaseUrl), {
	timeout: 30_000,
	excludeTestServices: true,
})("commands with telemetry on", (it) => {
	it.effect(
		"crawl-smart signs in through the redirects and stores the lists",
		() =>
			Effect.gen(function* () {
				const sql = yield* SqlClient.SqlClient;

				const { code, output, exports, posts } =
					yield* runCommand("crawl-smart");

				const stored = yield* sql`SELECT DISTINCT path FROM page_snapshots`;

				assert.notInclude(output, "SmartSignInFailed");
				assert.strictEqual(code, 0);
				assert.lengthOf(stored, SMART_PAGES.length);
				assert.deepStrictEqual(posts, ["smart.ukma.edu.ua"]);
				assert.include(exports, "/v1/traces");
			}),
		20_000,
	);

	it.effect(
		"worker signs in to both sites through the redirects",
		() =>
			Effect.gen(function* () {
				const sql = yield* SqlClient.SqlClient;

				yield* sql`TRUNCATE runs, run_pages, page_snapshots RESTART IDENTITY CASCADE`;

				const { output, exports, posts } = yield* runCommand(
					"worker",
					(seen) =>
						(seen.match(/Next crawl scheduled|Crawling stopped/gu)?.length ??
							0) >= 2,
				);

				assert.include(output, "Signed in to САЗ");
				assert.include(output, "Signed in to smart.ukma");
				assert.sameMembers(posts, ["my.ukma.edu.ua", "smart.ukma.edu.ua"]);
				assert.include(exports, "/v1/traces");
			}),
		20_000,
	);
});
