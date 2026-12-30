import { ConfigProvider, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { SAZ_URL, SazClient } from "./SazClient.ts";

const MICROSOFT = "https://login.microsoftonline.com";

const microsoftPage = (config: Record<string, string>) =>
	`<html><script>$Config=${JSON.stringify({
		urlPost: "/common/login",
		sFT: "flow-1",
		sCtx: "ctx-1",
		canary: "canary-1",
		...config,
	})};</script></html>`;

const redirect = (location: string, cookie?: string) =>
	new Response(null, {
		status: 302,
		headers: cookie ? { location, "set-cookie": cookie } : { location },
	});

export interface FakeOptions {
	/** How САЗ answers the sign-in callback. */
	readonly callback?: "session" | "no session" | "error";
	/** Where Microsoft sends the account after the password, if not back. */
	readonly detour?: string;
	/** САЗ answers for a path, by how many times it was asked before. */
	readonly pages?: Record<string, (asked: number) => Response>;
	/** Microsoft's answer to the sign-in's first request, if not the form.
	 *  The signed-out page request before it reached Microsoft once. */
	readonly authorizeFirst?: () => Response;
}

/** A fake САЗ and Microsoft sign-in: a САЗ page needs the session cookie,
 *  which only the right password leads to. The options are read on each
 *  request, so a test can change them between crawls. */
export const makeFakeFetch = (options: FakeOptions = {}) => {
	const visits: Array<string> = [];
	/** How many times each fake page was served to a signed-in request. */
	const served = new Map<string, number>();

	const fetch = async (input: string | URL | Request, init?: RequestInit) => {
		const { callback = "session", pages = {}, authorizeFirst } = options;
		const url = new URL(input instanceof Request ? input.url : input);
		const cookie = new Headers(init?.headers).get("cookie") ?? "";
		visits.push(`${init?.method ?? "GET"} ${url.host}${url.pathname}`);

		if (
			url.origin === MICROSOFT &&
			url.pathname === "/common/oauth2/authorize"
		) {
			const asked = visits.filter((seen) => seen.endsWith("/authorize")).length;

			if (authorizeFirst && asked === 2) return authorizeFirst();

			return new Response(microsoftPage({}), {
				headers: { "set-cookie": "esctx=e-1; path=/" },
			});
		}

		if (url.origin === MICROSOFT && url.pathname === "/common/login") {
			const form = new URLSearchParams(
				await new Request(url, { method: "POST", body: init?.body }).text(),
			);

			return cookie.includes("esctx=e-1") &&
				form.get("passwd") === "right-password" &&
				form.get("flowToken") === "flow-1"
				? redirect(
						options.detour ?? "https://my.ukma.edu.ua/auth/o365?code=code-1",
					)
				: new Response(microsoftPage({ sErrorCode: "50126" }));
		}

		// Another host ends the sign-in, and its 5xx must not pass for САЗ's own.
		if (url.origin !== SAZ_URL) return new Response("error", { status: 503 });

		if (url.pathname === "/auth/o365") {
			if (url.searchParams.get("code") !== "code-1") {
				return redirect(`${MICROSOFT}/common/oauth2/authorize?client_id=saz`);
			}

			if (callback === "error") return new Response("error", { status: 500 });

			return new Response("<html>signed in</html>", {
				headers:
					callback === "session"
						? { "set-cookie": "PHPSESSID=session-1; path=/" }
						: {},
			});
		}

		if (!cookie.includes("PHPSESSID=session-1")) return redirect("/auth/o365");

		const page = pages[url.pathname];

		if (page) {
			const before = served.get(url.pathname) ?? 0;
			served.set(url.pathname, before + 1);

			return page(before);
		}

		return url.pathname === "/course/100001"
			? new Response("<html>course 100001</html>")
			: new Response("not found", { status: 404 });
	};

	return { fetch, visits, served };
};

export const clientWith = (
	password: string,
	fake: ReturnType<typeof makeFakeFetch>,
) =>
	SazClient.layer.pipe(
		Layer.provide(Layer.succeed(FetchHttpClient.Fetch, fake.fetch)),
		Layer.provide(
			ConfigProvider.layer(
				ConfigProvider.fromEnvRecord({
					CORPORATE_EMAIL: "test.user@example.com",
					CORPORATE_PASSWORD: password,
					SAZ_REQUEST_GAP: "0 millis",
				}),
			),
		),
	);
