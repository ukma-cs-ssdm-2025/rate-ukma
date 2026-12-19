import { describe, expect, it, vi } from "vitest";

import {
	createMockFeedPromoItem,
	createMockFeedReviewItem,
} from "@/test-utils/factories";
import { renderWithProviders, screen } from "@/test-utils/render";
import { FeedStrip } from "./FeedStrip";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

fetcherMock.mockResolvedValue({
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
});

vi.mock("@tanstack/react-router", async () => ({
	...(await vi.importActual("@tanstack/react-router")),
	Link: (await import("@/test-utils/router")).MockLink,
}));

describe("FeedStrip", () => {
	it("renders before the feature flags have loaded", async () => {
		renderWithProviders(<FeedStrip />, { flagsReady: false });

		expect(
			await screen.findByRole("region", { name: "Стрічка оновлень" }),
		).toBeInTheDocument();
	});

	it("renders the feed and links to /feed", async () => {
		renderWithProviders(<FeedStrip />);

		expect(await screen.findByText("Стрічка оновлень")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /Уся стрічка/ })).toHaveAttribute(
			"href",
			"/feed",
		);
		expect(
			await screen.findByRole("link", { name: /Переглянути всю стрічку/ }),
		).toHaveAttribute("href", "/feed");
	});

	it("orders pinned content ahead of unpinned content", async () => {
		renderWithProviders(<FeedStrip />);

		const pinned = await screen.findByText("Хакатон факультету інформатики");
		const unpinned = screen.getByText("Реєстрація на вибіркові відкрита");

		expect(
			pinned.compareDocumentPosition(unpinned) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("disables both arrows when nothing overflows", async () => {
		renderWithProviders(<FeedStrip />);

		await screen.findByText("Хакатон факультету інформатики");
		expect(screen.getByRole("button", { name: "Попередні" })).toBeDisabled();
		expect(screen.getByRole("button", { name: "Наступні" })).toBeDisabled();
	});
});
