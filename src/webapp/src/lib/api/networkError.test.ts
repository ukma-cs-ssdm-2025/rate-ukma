import type { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	BOUNCE_WINDOW_MS,
	CONNECTION_ERROR_PATH,
	handleConnectionIssue,
	parseBounceCount,
	resetRedirectFlag,
} from "./networkError";
import { stubBrowserLocation } from "./browserMocks.test-support";
const DEFAULT_WINDOW_LOCATION = {
	pathname: "/some-page",
	search: "?foo=bar",
	hash: "#section",
} as const;
const DEFAULT_REDIRECT_SOURCE = `${DEFAULT_WINDOW_LOCATION.pathname}${DEFAULT_WINDOW_LOCATION.search}${DEFAULT_WINDOW_LOCATION.hash}`;

type AxiosErrorOverrides = Partial<AxiosError>;

const createAxiosError = (overrides: AxiosErrorOverrides): AxiosError => {
	return {
		isAxiosError: true,
		toJSON: () => ({}),
		name: "AxiosError",
		message: "Axios error",
		config: {},
		...overrides,
	} as AxiosError;
};

const stubNavigatorOnline = (onLine = true) =>
	vi.stubGlobal("navigator", { onLine } as Navigator);

describe("networkError", () => {
	let mockWindowReplace: ReturnType<typeof vi.fn>;
	const expectConnectionErrorRedirect = (
		expectedReason: string,
		expectedFrom = DEFAULT_REDIRECT_SOURCE,
	) => {
		expect(mockWindowReplace).toHaveBeenCalledOnce();
		const redirectUrl = new URL(mockWindowReplace.mock.calls[0][0]);
		expect(redirectUrl.pathname).toBe(CONNECTION_ERROR_PATH);
		expect(redirectUrl.searchParams.get("reason")).toBe(expectedReason);
		expect(redirectUrl.searchParams.get("from")).toBe(expectedFrom);
	};

	beforeEach(() => {
		const { replace } = stubBrowserLocation({
			pathname: DEFAULT_WINDOW_LOCATION.pathname,
			search: DEFAULT_WINDOW_LOCATION.search,
			hash: DEFAULT_WINDOW_LOCATION.hash,
			origin: "http://localhost:3000",
		});
		mockWindowReplace = replace;
	});

	afterEach(() => {
		resetRedirectFlag();
		sessionStorage.clear();
		vi.unstubAllGlobals();
	});

	describe("handleConnectionIssue", () => {
		it("redirects with offline reason when navigator reports offline", () => {
			// Arrange
			stubNavigatorOnline(false);
			const axiosError = createAxiosError({ response: undefined });

			// Act
			const handled = handleConnectionIssue(axiosError);

			// Assert
			expect(handled).toBe(true);
			expectConnectionErrorRedirect("offline");
		});

		it("does not treat 5xx responses as connection issues", () => {
			// Arrange
			stubNavigatorOnline();
			const axiosError = createAxiosError({
				response: { status: 503 } as AxiosError["response"],
			});

			// Act
			const handled = handleConnectionIssue(axiosError);

			// Assert
			expect(handled).toBe(false);
			expect(mockWindowReplace).not.toHaveBeenCalled();
		});

		it("returns false when the error is not an axios error", () => {
			// Arrange
			stubNavigatorOnline();

			// Act
			const handled = handleConnectionIssue(new Error("boom"));

			// Assert
			expect(handled).toBe(false);
			expect(mockWindowReplace).not.toHaveBeenCalled();
		});

		it("returns false when response status is 4xx", () => {
			// Arrange
			stubNavigatorOnline();
			const axiosError = createAxiosError({
				response: { status: 404 } as AxiosError["response"],
			});

			// Act
			const handled = handleConnectionIssue(axiosError);

			// Assert
			expect(handled).toBe(false);
			expect(mockWindowReplace).not.toHaveBeenCalled();
		});

		describe("redirect behavior", () => {
			it("prevents multiple redirects from race conditions", () => {
				// Arrange
				stubNavigatorOnline();
				const error1 = createAxiosError({
					code: "ERR_NETWORK",
					response: undefined,
				});
				const error2 = createAxiosError({
					code: "ERR_NETWORK",
					response: undefined,
				});

				// Act
				handleConnectionIssue(error1);
				handleConnectionIssue(error2);

				// Assert
				expect(mockWindowReplace).toHaveBeenCalledOnce();
			});

			it("does not redirect if already on connection error page", () => {
				// Arrange
				const { replace } = stubBrowserLocation({
					pathname: CONNECTION_ERROR_PATH,
					search: "",
					hash: "",
					origin: "http://localhost:3000",
				});
				mockWindowReplace = replace;
				stubNavigatorOnline();
				const axiosError = createAxiosError({
					code: "ERR_NETWORK",
					response: undefined,
				});

				// Act
				handleConnectionIssue(axiosError);

				// Assert
				expect(mockWindowReplace).not.toHaveBeenCalled();
			});

			it("allows redirect after resetRedirectFlag is called", () => {
				// Arrange
				stubNavigatorOnline();
				const error1 = createAxiosError({
					code: "ERR_NETWORK",
					response: undefined,
				});
				const error2 = createAxiosError({
					code: "ERR_NETWORK",
					response: undefined,
				});

				// Act
				handleConnectionIssue(error1);
				handleConnectionIssue(error2);
				resetRedirectFlag();
				handleConnectionIssue(error2);

				// Assert
				expect(mockWindowReplace).toHaveBeenCalledTimes(2);
			});
		});
	});

	describe("bounce counter", () => {
		const timeoutError = () => createAxiosError({ response: undefined });
		const redirectUrl = () =>
			new URL(mockWindowReplace.mock.calls[0][0] as string);
		const startCycle = (ageMs = 0) => {
			sessionStorage.setItem(
				"rateukma.connection-error-ts",
				String(Date.now() - ageMs),
			);
		};

		it("stamps bounces=1 on the first redirect", () => {
			stubNavigatorOnline();

			handleConnectionIssue(timeoutError());

			expect(redirectUrl().searchParams.get("bounces")).toBe("1");
		});

		it("increments the counter within one outage", () => {
			mockWindowReplace = stubBrowserLocation({
				pathname: "/",
				search: "?bounces=2",
				hash: "",
				origin: "http://localhost:3000",
			}).replace;
			stubNavigatorOnline();
			startCycle();

			handleConnectionIssue(timeoutError());

			expect(redirectUrl().searchParams.get("bounces")).toBe("3");
		});

		it("restarts at 1 when the previous cycle aged out", () => {
			mockWindowReplace = stubBrowserLocation({
				pathname: "/",
				search: "?bounces=5",
				hash: "",
				origin: "http://localhost:3000",
			}).replace;
			stubNavigatorOnline();
			startCycle(BOUNCE_WINDOW_MS + 60_000);

			handleConnectionIssue(timeoutError());

			expect(redirectUrl().searchParams.get("bounces")).toBe("1");
		});

		it.each(["?bounces=nope", "?bounces=-4"])(
			"restarts at 1 when the counter is %s",
			(search) => {
				mockWindowReplace = stubBrowserLocation({
					pathname: "/",
					search,
					hash: "",
					origin: "http://localhost:3000",
				}).replace;
				stubNavigatorOnline();

				handleConnectionIssue(timeoutError());

				expect(redirectUrl().searchParams.get("bounces")).toBe("1");
			},
		);
	});

	describe("parseBounceCount", () => {
		it.each([["-2", 0]])("parses %s as %i", (value, expected) => {
			expect(parseBounceCount(value)).toBe(expected);
		});
	});
});
