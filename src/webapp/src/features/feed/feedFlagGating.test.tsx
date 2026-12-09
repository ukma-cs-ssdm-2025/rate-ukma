import { beforeEach, describe, expect, it, vi } from "vitest";

import { FeedStrip } from "@/features/feed/components/FeedStrip";
import { FeedPage } from "@/features/feed/components/FeedPage";
import { renderWithProviders, screen, waitFor } from "@/test-utils/render";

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

describe("feed flag gating", () => {
	beforeEach(() => {
		fetcherMock.mockReset();
		fetcherMock.mockResolvedValue({ items: [], next_cursor: null });
	});

	it("issues no request from the strip when the feed flag is off", async () => {
		renderWithProviders(<FeedStrip />, { flags: { fe_feed: false } });

		await waitFor(() => expect(feedRequests()).toHaveLength(0));
	});

	it("issues no request from the feed route when the feed flag is off", async () => {
		renderWithProviders(<FeedPage />, { flags: { fe_feed: false } });

		expect(screen.getByText("Стрічка наразі недоступна.")).toBeInTheDocument();
		await waitFor(() => expect(feedRequests()).toHaveLength(0));
	});

	it("requests the feed once the flag is on", async () => {
		renderWithProviders(<FeedPage />, { flags: { fe_feed: true } });

		await waitFor(() => expect(feedRequests()).toHaveLength(1));
	});
});
