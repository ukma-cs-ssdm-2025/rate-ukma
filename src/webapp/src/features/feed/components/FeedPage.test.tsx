import { QueryClient } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { testIds } from "@/lib/test-ids";
import { FakeApiError, fakeApi, never } from "@/test-utils/api";
import {
	createMockFeedPromoItem,
	createMockFeedReviewItem,
} from "@/test-utils/factories";
import { renderWithProviders, screen } from "@/test-utils/render";
import { FeedPage } from "./FeedPage";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

vi.mock("@tanstack/react-router", async () => ({
	...(await vi.importActual("@tanstack/react-router")),
	Link: (await import("@/test-utils/router")).MockLink,
}));

const FEED = {
	items: [
		createMockFeedPromoItem({
			id: "p1",
			pinned: true,
			title: "Хакатон факультету інформатики",
			body: "48 годин, 12–14 вересня.",
		}),
		createMockFeedPromoItem({
			id: "p2",
			title: "Реєстрація на вибіркові відкрита",
			body: "До 20 вересня.",
		}),
		createMockFeedReviewItem({ id: "r1" }),
	],
	next_cursor: null,
};

function serveFeed(reply: unknown) {
	fetcherMock.mockImplementation(fakeApi({ "GET /api/v1/feed/": reply }));
}

function renderFeed(options?: { flagsReady?: boolean }) {
	return renderWithProviders(<FeedPage />, {
		...options,
		queryClient: new QueryClient({
			defaultOptions: { queries: { retry: false } },
		}),
	});
}

beforeEach(() => {
	fetcherMock.mockReset();
	serveFeed(FEED);
});

describe("FeedPage", () => {
	it("renders the heading and feed items", async () => {
		renderFeed();

		expect(
			screen.getByRole("heading", { name: /Стрічка оновлень/ }),
		).toBeInTheDocument();
		expect(
			await screen.findByText("Хакатон факультету інформатики"),
		).toBeInTheDocument();
	});

	it("renders the feed before the feature flags have loaded", async () => {
		renderFeed({ flagsReady: false });

		expect(
			await screen.findByText("Хакатон факультету інформатики"),
		).toBeInTheDocument();
	});

	it("shows the skeleton while the first page loads", () => {
		serveFeed(never);
		renderFeed();

		expect(screen.getByTestId(testIds.feed.skeleton)).toBeInTheDocument();
		expect(screen.queryByTestId(testIds.feed.list)).not.toBeInTheDocument();
		expect(
			screen.getByRole("heading", { name: /Стрічка оновлень/ }),
		).toBeInTheDocument();
	});

	it("shows the error state and loads the feed on retry", async () => {
		serveFeed(() => {
			throw new FakeApiError(500, "Server error");
		});
		renderFeed();

		expect(
			await screen.findByTestId(testIds.feed.errorState),
		).toBeInTheDocument();

		serveFeed(FEED);
		await userEvent.click(screen.getByTestId(testIds.feed.retryButton));

		expect(
			await screen.findByText("Хакатон факультету інформатики"),
		).toBeInTheDocument();
	});

	it("shows the empty state when the feed has no items", async () => {
		serveFeed({ items: [], next_cursor: null });
		renderFeed();

		expect(
			await screen.findByTestId(testIds.feed.emptyState),
		).toBeInTheDocument();
		expect(screen.queryByTestId(testIds.feed.list)).not.toBeInTheDocument();
	});
});
