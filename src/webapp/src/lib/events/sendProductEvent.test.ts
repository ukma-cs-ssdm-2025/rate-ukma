import * as Sentry from "@sentry/react";
import MockAdapter from "axios-mock-adapter";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { authorizedHttpClient } from "@/lib/api/apiClient";
import { stubBrowserLocation } from "@/lib/api/browserMocks.test-support";
import { resetRedirectFlag } from "@/lib/api/networkError";
import { notifySessionExpired } from "@/lib/auth/sessionExpiry";
import { sendProductEvent } from "./sendProductEvent";

vi.mock("@/lib/auth/sessionExpiry", () => ({
	notifySessionExpired: vi.fn(),
}));

vi.mock("@sentry/react", () => ({
	captureException: vi.fn(),
}));

const EVENTS_URL = "/api/v1/events/";
const COURSE_VIEW = {
	name: "page_view",
	page: "/courses/$courseId",
	course: "course-1",
} as const;

describe("sendProductEvent", () => {
	let mockAxios: MockAdapter;
	let mockWindowReplace: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		const { replace } = stubBrowserLocation({ pathname: "/courses/course-1" });
		mockWindowReplace = replace;
		vi.stubGlobal("navigator", { onLine: true });
		mockAxios = new MockAdapter(authorizedHttpClient);
	});

	afterEach(() => {
		resetRedirectFlag();
		mockAxios.restore();
		vi.unstubAllGlobals();
		vi.clearAllMocks();
	});

	it("posts the event body to the events endpoint", async () => {
		// Arrange
		mockAxios.onPost(EVENTS_URL).reply(204);

		// Act
		sendProductEvent(COURSE_VIEW);

		// Assert
		await vi.waitFor(() => expect(mockAxios.history.post).toHaveLength(1));
		expect(JSON.parse(mockAxios.history.post[0].data)).toEqual(COURSE_VIEW);
	});

	it.each([400, 401, 403])(
		"stays silent when the endpoint answers %i",
		async (status) => {
			// Arrange
			mockAxios.onPost(EVENTS_URL).reply(status);

			// Act
			sendProductEvent(COURSE_VIEW);

			// Assert
			await vi.waitFor(() => expect(mockAxios.history.post).toHaveLength(1));
			await new Promise((resolve) => setTimeout(resolve, 0));
			expect(notifySessionExpired).not.toHaveBeenCalled();
			expect(Sentry.captureException).not.toHaveBeenCalled();
		},
	);

	it.each([500, 503])(
		"reports to Sentry without telling the user when the endpoint answers %i",
		async (status) => {
			// Arrange
			mockAxios.onPost(EVENTS_URL).reply(status);

			// Act
			sendProductEvent(COURSE_VIEW);

			// Assert
			await vi.waitFor(() =>
				expect(Sentry.captureException).toHaveBeenCalledTimes(1),
			);
			expect(notifySessionExpired).not.toHaveBeenCalled();
			expect(mockWindowReplace).not.toHaveBeenCalled();
		},
	);

	it("keeps the page when the connection fails", async () => {
		// Arrange
		mockAxios.onPost(EVENTS_URL).networkError();

		// Act
		sendProductEvent(COURSE_VIEW);

		// Assert
		await vi.waitFor(() => expect(mockAxios.history.post).toHaveLength(1));
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(mockWindowReplace).not.toHaveBeenCalled();
		expect(Sentry.captureException).not.toHaveBeenCalled();
	});
});
