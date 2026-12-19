import type { ReactNode } from "react";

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

vi.mock("@/components/Layout", () => ({
	default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@tanstack/react-router", async () => ({
	...(await vi.importActual("@tanstack/react-router")),
	Link: (await import("@/test-utils/router")).MockLink,
}));

describe("feed requests before the feature flags load", () => {
	beforeEach(() => {
		fetcherMock.mockReset();
		fetcherMock.mockResolvedValue({ items: [], next_cursor: null });
	});

	it("starts the strip's feed request while the flags are pending", async () => {
		renderWithProviders(<FeedStrip />, { flagsReady: false });

		await waitFor(() => expect(fetcherMock).toHaveBeenCalled());
	});

	it("starts the feed page's request while the flags are pending", async () => {
		renderWithProviders(<FeedPage />, { flagsReady: false });

		await waitFor(() => expect(fetcherMock).toHaveBeenCalled());
	});
});
