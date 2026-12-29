import type { ComponentType } from "react";

import { describe, expect, it, vi } from "vitest";

import { fakeApi } from "@/test-utils/api";
import { renderWithProviders, screen } from "@/test-utils/render";
import { Route } from "./data";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

vi.mock("@tanstack/react-router", async () => ({
	...(await vi.importActual("@tanstack/react-router")),
	createFileRoute: () => (options: object) => options,
	Outlet: () => <div data-testid="staff-outlet" />,
	Link: (await import("@/test-utils/router")).MockLink,
}));

fetcherMock.mockImplementation(fakeApi({}));

const DataSection = (Route as unknown as { component: ComponentType })
	.component;

function renderAs(
	isSuperuser: boolean,
	{ flagOn = true, flagsReady = true } = {},
) {
	renderWithProviders(<DataSection />, {
		auth: { isSuperuser },
		flags: { fe_ukma_data: flagOn },
		flagsReady,
	});
}

describe("/data gate", () => {
	it("shows a signed-in non-superuser the superusers-only page", () => {
		renderAs(false);

		expect(
			screen.getByText("Розділ лише для суперкористувачів"),
		).toBeInTheDocument();
		expect(screen.queryByTestId("staff-outlet")).not.toBeInTheDocument();
	});

	describe("fe_ukma_data flag", () => {
		it("is unavailable for a superuser while the flag is off", () => {
			renderAs(true, { flagOn: false });

			expect(
				screen.getByText("Розділ наразі недоступний."),
			).toBeInTheDocument();
			expect(screen.queryByTestId("staff-outlet")).not.toBeInTheDocument();
		});

		it("is unavailable, not superusers-only, for a non-superuser with the flag off", () => {
			renderAs(false, { flagOn: false });

			expect(
				screen.getByText("Розділ наразі недоступний."),
			).toBeInTheDocument();
			expect(
				screen.queryByText("Розділ лише для суперкористувачів"),
			).not.toBeInTheDocument();
		});
	});
});
