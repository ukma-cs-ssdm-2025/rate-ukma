import {
	type Cause,
	Context,
	type Duration,
	Effect,
	Layer,
	Predicate,
	Redacted,
	Ref,
	Schema,
	Semaphore,
} from "effect";
import { constFalse, constTrue } from "effect/Function";
import {
	Cookies,
	FetchHttpClient,
	HttpClient,
	HttpClientRequest,
	type HttpClientError,
	HttpClientResponse,
} from "effect/http";

const MICROSOFT_URL = "https://login.microsoftonline.com";

const MAX_REDIRECTS = 10;

/** `passing`: Microsoft accepted the account and the app itself then failed, so
 *  the worker may sign in again later. Any other failure is final. */
export class MicrosoftSignInFailed extends Schema.TaggedError<MicrosoftSignInFailed>()(
	"MicrosoftSignInFailed",
	{ reason: Schema.String, passing: Schema.optional(Schema.Boolean) },
) {
	override get message() {
		return this.reason;
	}
}

/** The fields of Microsoft's `$Config` the password form needs. */
const MicrosoftForm = Schema.fromJsonString(
	Schema.Struct({
		urlPost: Schema.String,
		sFT: Schema.String,
		sCtx: Schema.String,
		canary: Schema.String,
		pgid: Schema.optional(Schema.String),
		sErrorCode: Schema.optional(Schema.String),
	}),
);

const decodeMicrosoftForm = Schema.decodeUnknownEffect(MicrosoftForm);

const MICROSOFT_CONFIG = /\$Config=(\{.*?\});/su;

/** The app answered as if no one were signed in. */
export class SignedOut extends Schema.TaggedError<SignedOut>()("SignedOut", {
	path: Schema.String,
}) {}

/** Runs `attempt`; when it is signed out, signs in and runs `retry` once.
 *  Signed out again right after a fresh sign-in means the sign-in does not
 *  take, so it fails instead of posting the password for every request. */
export const withSignIn = <A, E, B, E2>(
	attempt: Effect.Effect<A, E>,
	signIn: Effect.Effect<B, E2>,
	retry: Effect.Effect<A, E> = attempt,
) =>
	attempt.pipe(
		Effect.catchIf(Schema.is(SignedOut), () =>
			signIn.pipe(
				Effect.andThen(retry),
				Effect.catchIf(Schema.is(SignedOut), ({ path }) =>
					Effect.fail(
						new MicrosoftSignInFailed({
							reason: `still signed out of ${path} after a fresh sign-in`,
						}),
					),
				),
			),
		),
	);

export interface Account {
	readonly email: string;
	readonly password: Redacted.Redacted<string>;
}

/** `gap` follows each request; `timeout` bounds each one, response body included. */
export interface Pace {
	readonly gap: Duration.Duration;
	readonly timeout: Duration.Duration;
}

export interface Session {
	/** Sends one request at a time with a gap after each, carries each host's
	 *  cookies and follows redirects. */
	send(
		request: HttpClientRequest.HttpClientRequest,
	): Effect.Effect<
		HttpClientResponse.HttpClientResponse,
		HttpClientError.HttpClientError | Cause.TimeoutError
	>;
	/** Drops every cookie, opens `start`, which redirects to Microsoft, and
	 *  posts the account to its password form. Returns the URL the redirects
	 *  back to the app land on: a redirect `stopAt` accepts, left unfetched,
	 *  or a 200 page on `start`'s host. Anything else fails. A status other
	 *  than 2xx before the password is an `HttpClientError` with the response,
	 *  so the caller can retry it as a request. */
	signIn(
		start: string,
		stopAt: (next: URL) => boolean,
	): Effect.Effect<
		URL,
		MicrosoftSignInFailed | HttpClientError.HttpClientError | Cause.TimeoutError
	>;
}

/** Opens a browser-like session for an app that signs in through Microsoft. */
// oxlint-disable-next-line anti-slop-effect/require-named-effect-fn -- it only builds the session; its requests carry the MicrosoftSession spans.
const open = Effect.fnUntraced(function* (
	http: HttpClient.HttpClient,
	account: Account,
	{ gap, timeout }: Pace,
) {
	// Node fetch drops Set-Cookie on redirects it follows, and the sign-in sets
	// cookies on both hosts mid-chain, so redirects are walked here.
	const jar = yield* Ref.make(new Map<string, Cookies.Cookies>());
	const gate = yield* Semaphore.make(1);

	// The permit covers the cookie read and update too, so two requests never
	// send the same stale cookies or drop each other's.
	const execute = (request: HttpClientRequest.HttpClientRequest) =>
		Effect.gen(function* () {
			const host = new URL(request.url).host;
			const held = (yield* Ref.get(jar)).get(host) ?? Cookies.empty;

			const response = yield* http
				.execute(
					HttpClientRequest.setHeader(
						request,
						"cookie",
						Cookies.toCookieHeader(held),
					),
				)
				.pipe(
					// The body is read here, inside the time limit; later reads
					// get the cached bytes.
					Effect.tap((response) => response.arrayBuffer),
					Effect.timeout(timeout),
					Effect.provideService(HttpClient.TracerPropagationEnabled, false),
					// Set per request: the fetch layer is built once per process, so
					// with telemetry on it is the exporter's, without this option.
					Effect.provideService(FetchHttpClient.RequestInit, {
						redirect: "manual",
					}),
					Effect.ensuring(Effect.sleep(gap)),
				);

			yield* Ref.update(jar, (hosts) =>
				new Map(hosts).set(host, Cookies.merge(held, response.cookies)),
			);

			return response;
		}).pipe(gate.withPermit);

	/** Follows redirects from `request`; a hop `stopAt` accepts is returned
	 *  as `stoppedAt` without a request. */
	const walk = Effect.fn("MicrosoftSession.walk")(function* (
		request: HttpClientRequest.HttpClientRequest,
		stopAt: (next: URL) => boolean,
	) {
		let response = yield* execute(request);

		for (let hop = 0; hop < MAX_REDIRECTS; hop++) {
			const location = response.headers.location;

			if (response.status < 300 || response.status >= 400 || !location) {
				break;
			}

			const next = new URL(location, response.request.url);

			if (stopAt(next)) return { response, stoppedAt: next };

			response = yield* execute(HttpClientRequest.get(next));
		}

		return { response, stoppedAt: undefined };
	});

	const send = (request: HttpClientRequest.HttpClientRequest) =>
		walk(request, constFalse).pipe(Effect.map(({ response }) => response));

	const readForm = (response: HttpClientResponse.HttpClientResponse) =>
		response.text.pipe(
			Effect.flatMap((body) =>
				decodeMicrosoftForm(MICROSOFT_CONFIG.exec(body)?.[1]),
			),
			Effect.mapError(
				() =>
					new MicrosoftSignInFailed({
						reason: "the Microsoft form did not parse",
					}),
			),
		);

	const signIn = Effect.fn("MicrosoftSession.signIn")(
		function* (start: string, stopAt: (next: URL) => boolean) {
			// The host only: the full URL may carry a return address or a code.
			yield* Effect.annotateCurrentSpan("server.address", new URL(start).host);
			yield* Ref.set(jar, new Map());

			const first = yield* send(HttpClientRequest.get(start)).pipe(
				Effect.flatMap(HttpClientResponse.filterStatusOk),
			);

			const form = yield* readForm(first);
			const target = new URL(form.urlPost, first.request.url);

			if (target.origin !== MICROSOFT_URL) {
				return yield* new MicrosoftSignInFailed({
					reason: `the sign-in form posts to ${target.host}`,
				});
			}

			const app = new URL(start).origin;

			// Whether the last hop was on the app, reached with the code Microsoft
			// gives only to an account it accepted. A refusal can come back too,
			// with an `error` instead.
			let accepted = false;

			const { response, stoppedAt } = yield* walk(
				HttpClientRequest.post(target).pipe(
					HttpClientRequest.bodyUrlParams({
						login: account.email,
						loginfmt: account.email,
						passwd: Redacted.value(account.password),
						ctx: form.sCtx,
						flowToken: form.sFT,
						canary: form.canary,
						type: "11",
						LoginOptions: "3",
					}),
				),
				(next) => {
					accepted =
						next.origin === app && (accepted || next.searchParams.has("code"));

					return stopAt(next);
				},
			).pipe(
				// A retry would post the password again.
				Effect.catchTag(["HttpClientError", "TimeoutError"], () =>
					Effect.fail(
						new MicrosoftSignInFailed({
							reason: "the connection broke after the password",
						}),
					),
				),
			);

			if (stoppedAt !== undefined) return stoppedAt;

			const end = new URL(response.request.url).origin;

			if (end === MICROSOFT_URL) {
				const next = yield* readForm(response);

				return yield* new MicrosoftSignInFailed({
					reason:
						next.sErrorCode === undefined
							? `stopped on the Microsoft page ${next.pgid ?? "unknown"}`
							: `Microsoft error ${next.sErrorCode}`,
				});
			}

			// Another host, such as an MFA setup page, is a failed sign-in too;
			// taken as a success, every later page would post the password again.
			if (end !== app) {
				return yield* new MicrosoftSignInFailed({
					reason: `stopped on ${new URL(end).host}`,
				});
			}

			if (response.status !== 200) {
				return yield* new MicrosoftSignInFailed({
					reason: `the sign-in ended with HTTP ${response.status}`,
					passing: accepted && response.status >= 500,
				});
			}

			return new URL(response.request.url);
		},
		// The callback URLs carry an OAuth code; keep them off client spans.
		Effect.provideService(HttpClient.TracerDisabledWhen, constTrue),
	);

	return { send, signIn } satisfies Session;
});

/** The response of a failed request; none for a transport error or a
 *  request that ran out of time. */
export const responseOf = (
	error: HttpClientError.HttpClientError | Cause.TimeoutError,
) =>
	Predicate.isTagged(error, "HttpClientError") ? error.response : undefined;

export class MicrosoftSessions extends Context.Service<
	MicrosoftSessions,
	{
		/** A session of its own: cookies and the request gap are not shared. */
		open(account: Account, pace: Pace): Effect.Effect<Session>;
	}
>()("ukma-data/microsoft/MicrosoftSessions") {
	static readonly layer = Layer.effect(
		MicrosoftSessions,
		Effect.gen(function* () {
			const http = yield* HttpClient.HttpClient;

			return MicrosoftSessions.of({
				open: (account, pace) => open(http, account, pace),
			});
		}),
	);
}
