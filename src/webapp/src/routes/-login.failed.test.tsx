import type { ComponentType } from "react";

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Route } from "./login.failed";

const { useSearch } = vi.hoisted(() => ({ useSearch: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({
	createFileRoute: () => (options: object) => options,
	useRouter: () => ({ navigate: vi.fn() }),
	useSearch,
}));

const route = Route as unknown as {
	component: ComponentType;
	validateSearch: (search: Record<string, unknown>) => object;
};

function renderPage(search: Record<string, unknown>) {
	useSearch.mockReturnValue(route.validateSearch(search));
	render(<route.component />);
}

describe("login failed page", () => {
	it.each([1, "1"])("reports a technical error for technical=%j", (value) => {
		// Act
		renderPage({ technical: value });

		// Assert
		expect(
			screen.getByRole("heading", { name: "Технічна помилка" }),
		).toBeInTheDocument();
	});

	it("tells a refused user that the version is for the team", () => {
		// Act
		renderPage({ reason: "admins_only" });

		// Assert
		expect(screen.getByText(/лише команді Rate UKMA/)).toBeInTheDocument();
	});

	it("names who may use the platform when no reason is given", () => {
		// Act
		renderPage({});

		// Assert
		expect(
			screen.getByText(/Тільки студенти та викладачі НаУКМА/),
		).toBeInTheDocument();
	});
});
