import { assert, describe, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import {
	SazClient,
	SazRateLimited,
	SazRequestFailed,
	SazSignInFailed,
} from "./SazClient.ts";
import { clientWith, makeFakeFetch } from "./testing.ts";

const PASSWORD = "POST login.microsoftonline.com/common/login";

const rateLimited = (seconds: number) => () =>
	new Response("slow down", {
		status: 429,
		headers: { "retry-after": String(seconds) },
	});

describe("SazClient", () => {
	it.effect("waits out the Retry-After of a 429 on the sign-in", () => {
		const fake = makeFakeFetch({ authorizeFirst: rateLimited(30) });

		return Effect.gen(function* () {
			const saz = yield* SazClient;
			const fiber = yield* Effect.forkChild(saz.get("/course/100001"));

			yield* TestClock.adjust("29 seconds");
			assert.strictEqual(
				fake.visits.filter((seen) => seen === PASSWORD).length,
				0,
			);

			yield* TestClock.adjust("2 seconds");
			assert.strictEqual(
				yield* Fiber.join(fiber),
				"<html>course 100001</html>",
			);
			assert.strictEqual(
				fake.visits.filter((seen) => seen === PASSWORD).length,
				1,
			);
		}).pipe(Effect.provide(clientWith("right-password", fake)));
	});

	it.effect("stops on a sign-in 429 that asks for a long wait", () => {
		const fake = makeFakeFetch({ authorizeFirst: rateLimited(600) });

		return Effect.gen(function* () {
			const saz = yield* SazClient;
			const error = yield* Effect.flip(saz.get("/course/100001"));

			assert.instanceOf(error, SazRateLimited);
			assert.strictEqual(error.retryAfterSeconds, 600);
			assert.strictEqual(
				fake.visits.filter((seen) => seen === PASSWORD).length,
				0,
			);
		}).pipe(Effect.provide(clientWith("right-password", fake)));
	});

	it.effect("signs in once and reuses the session", () => {
		const fake = makeFakeFetch();

		return Effect.gen(function* () {
			const saz = yield* SazClient;

			assert.strictEqual(
				yield* saz.get("/course/100001"),
				"<html>course 100001</html>",
			);
			assert.strictEqual(
				yield* saz.get("/course/100001"),
				"<html>course 100001</html>",
			);

			assert.strictEqual(
				fake.visits.filter(
					(visit) => visit === "POST login.microsoftonline.com/common/login",
				).length,
				1,
			);
		}).pipe(Effect.provide(clientWith("right-password", fake)));
	});

	it.effect("fails the sign-in with Microsoft's error code", () =>
		Effect.gen(function* () {
			const saz = yield* SazClient;

			const error = yield* Effect.flip(saz.get("/course/100001"));

			assert.instanceOf(error, SazSignInFailed);
			assert.strictEqual(error.reason, "Microsoft error 50126");
			assert.notStrictEqual(error.siteFailed, true);
		}).pipe(Effect.provide(clientWith("wrong-password", makeFakeFetch()))),
	);

	it.effect("reports a missing page with its status", () =>
		Effect.gen(function* () {
			const saz = yield* SazClient;

			const error = yield* Effect.flip(saz.get("/course/100002"));

			assert.instanceOf(error, SazRequestFailed);
			assert.strictEqual(error.status, 404);
		}).pipe(Effect.provide(clientWith("right-password", makeFakeFetch()))),
	);

	const passwordPosts = (fake: ReturnType<typeof makeFakeFetch>) =>
		fake.visits.filter(
			(visit) => visit === "POST login.microsoftonline.com/common/login",
		).length;

	it.effect("fails the sign-in once when САЗ keeps no session after it", () => {
		const fake = makeFakeFetch({ callback: "no session" });

		return Effect.gen(function* () {
			const saz = yield* SazClient;

			const error = yield* Effect.flip(saz.get("/course/100001"));

			assert.instanceOf(error, SazSignInFailed);
			assert.strictEqual(
				error.reason,
				"still signed out of /course/100001 after a fresh sign-in",
			);
			assert.strictEqual(passwordPosts(fake), 1);
		}).pipe(Effect.provide(clientWith("right-password", fake)));
	});

	it.effect("fails the sign-in when the САЗ callback answers an error", () => {
		const fake = makeFakeFetch({ callback: "error" });

		return Effect.gen(function* () {
			const saz = yield* SazClient;

			const error = yield* Effect.flip(saz.get("/course/100001"));

			assert.instanceOf(error, SazSignInFailed);
			assert.strictEqual(error.reason, "the sign-in ended with HTTP 500");
			assert.isTrue(error.siteFailed);
			assert.strictEqual(passwordPosts(fake), 1);
		}).pipe(Effect.provide(clientWith("right-password", fake)));
	});

	const asked = (fake: ReturnType<typeof makeFakeFetch>, path: string) =>
		fake.served.get(path) ?? 0;

	it.effect("retries a САЗ 500 once", () => {
		const fake = makeFakeFetch({
			pages: { "/course/100005": () => new Response("error", { status: 500 }) },
		});

		return Effect.gen(function* () {
			const saz = yield* SazClient;

			const fiber = yield* Effect.forkChild(
				Effect.flip(saz.get("/course/100005")),
			);

			yield* TestClock.adjust("1 minute");
			const error = yield* Fiber.join(fiber);

			assert.instanceOf(error, SazRequestFailed);
			assert.strictEqual(error.status, 500);
			assert.strictEqual(asked(fake, "/course/100005"), 2);
		}).pipe(Effect.provide(clientWith("right-password", fake)));
	});

	it.effect("waits as long as a 429 asks before trying again", () => {
		const fake = makeFakeFetch({
			pages: {
				"/course/100006": (before) =>
					before === 0
						? new Response("slow down", {
								status: 429,
								headers: { "retry-after": "60" },
							})
						: new Response("<html>course 100006</html>"),
			},
		});

		return Effect.gen(function* () {
			const saz = yield* SazClient;

			const fiber = yield* Effect.forkChild(saz.get("/course/100006"));

			yield* TestClock.adjust("59 seconds");
			assert.strictEqual(asked(fake, "/course/100006"), 1);

			yield* TestClock.adjust("1 second");
			assert.strictEqual(
				yield* Fiber.join(fiber),
				"<html>course 100006</html>",
			);
		}).pipe(Effect.provide(clientWith("right-password", fake)));
	});

	it.effect("waits out a 429 that asks for exactly two minutes", () => {
		const fake = makeFakeFetch({
			pages: {
				"/course/100009": (before) =>
					before === 0
						? new Response("slow down", {
								status: 429,
								headers: { "retry-after": "120" },
							})
						: new Response("<html>course 100009</html>"),
			},
		});

		return Effect.gen(function* () {
			const saz = yield* SazClient;
			const fiber = yield* Effect.forkChild(saz.get("/course/100009"));

			yield* TestClock.adjust("120 seconds");
			assert.strictEqual(
				yield* Fiber.join(fiber),
				"<html>course 100009</html>",
			);
		}).pipe(Effect.provide(clientWith("right-password", fake)));
	});

	it.effect(
		"fails a 429 at once when it asks for a wait over two minutes",
		() => {
			const fake = makeFakeFetch({
				pages: {
					"/course/100008": () =>
						new Response("slow down", {
							status: 429,
							headers: { "retry-after": "121" },
						}),
				},
			});

			return Effect.gen(function* () {
				const saz = yield* SazClient;

				const error = yield* Effect.flip(saz.get("/course/100008"));

				assert.instanceOf(error, SazRateLimited);
				assert.strictEqual(error.retryAfterSeconds, 121);
				assert.strictEqual(asked(fake, "/course/100008"), 1);
			}).pipe(Effect.provide(clientWith("right-password", fake)));
		},
	);

	it.effect(
		"gives up on a stalled response after the time limit and retries it",
		() => {
			const fake = makeFakeFetch({
				pages: {
					"/course/100007": (before) =>
						before === 0
							? new Response(new ReadableStream({ start: () => {} }))
							: new Response("<html>course 100007</html>"),
				},
			});

			return Effect.gen(function* () {
				const saz = yield* SazClient;
				const fiber = yield* Effect.forkChild(saz.get("/course/100007"));

				yield* TestClock.adjust("29 seconds");
				assert.strictEqual(asked(fake, "/course/100007"), 1);

				yield* TestClock.adjust("3 seconds");
				assert.strictEqual(
					yield* Fiber.join(fiber),
					"<html>course 100007</html>",
				);
				assert.strictEqual(asked(fake, "/course/100007"), 2);
			}).pipe(Effect.provide(clientWith("right-password", fake)));
		},
	);
});
