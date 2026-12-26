import { beforeEach, describe, expect, it, vi } from "vitest";

import { FeedStrip } from "@/features/feed/components/FeedStrip";
import { FeedPage } from "@/features/feed/components/FeedPage";
import { renderWithProviders, waitFor } from "@/test-utils/render";

const { fetcherMock } = vi.hoisted(() => ({
	fetcherMock: vi.fn(),
}));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

vi.mock("@tanstack/react-router", async () => ({
	...(await vi.importActual("@tanstack/react-router")),
	Link: (await import("@/test-utils/router")).MockLink,
}));

function feedRequests() {
	return fetcherMock.mock.calls.filter(
		([config]) => config.url === "/api/v1/feed/",
	);
}

describe("feed requests before the feature flags load", () => {
	beforeEach(() => {
		fetcherMock.mockReset();
		fetcherMock.mockResolvedValue({ items: [], next_cursor: null });
	});

	it("starts the strip's feed request while the flags are pending", async () => {
		renderWithProviders(<FeedStrip />, { flagsReady: false });

		await waitFor(() => expect(feedRequests()).toHaveLength(1));
	});

	it("starts the feed page's request while the flags are pending", async () => {
		renderWithProviders(<FeedPage />, { flagsReady: false });

		await waitFor(() => expect(feedRequests()).toHaveLength(1));
	});
});
