import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import MockAdapter from "axios-mock-adapter";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { authorizedHttpClient } from "@/lib/api/apiClient";
import { ProductSwitcher } from "./ProductSwitcher";

const MENU = "Сайти для студентів НаУКМА";

let server: MockAdapter;

const sentEvents = () =>
	server.history.post.map((request) => JSON.parse(request.data as string));

async function renderAtMyRatings() {
	const rootRoute = createRootRoute();
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/",
				component: () => <h1>Каталог</h1>,
			}),
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/my-ratings",
				component: ProductSwitcher,
			}),
		]),
		history: createMemoryHistory({ initialEntries: ["/my-ratings"] }),
	});
	render(<RouterProvider router={router} />);
	return screen.findByRole("button", { name: MENU });
}

beforeEach(() => {
	server = new MockAdapter(authorizedHttpClient);
	server.onPost("/api/v1/events/").reply(204);
});

afterEach(() => {
	server.restore();
});

describe("ProductSwitcher", () => {
	it("lists both sites, marks this one as current and links to the schedule", async () => {
		// Arrange
		const user = userEvent.setup();
		const trigger = await renderAtMyRatings();

		// Act
		await user.click(trigger);

		// Assert
		const [rate, schedule] = screen.getAllByRole("menuitem");
		expect(rate).toHaveAccessibleName(/^Rate UKMA/);
		expect(rate).toHaveAttribute("aria-current", "true");
		expect(rate).toHaveAttribute("href", "/");
		expect(schedule).toHaveAccessibleName(/^Розклад НаУКМА/);
		expect(schedule).not.toHaveAttribute("aria-current");
		expect(schedule).toHaveAttribute("href", "https://ukmaschedule.com");
		expect(schedule).not.toHaveAttribute("target");
		expect(schedule).toHaveAccessibleDescription(
			"На іншому сайті вхід окремий, з тією самою поштою НаУКМА.",
		);
	});

	it("opens, moves and closes from the keyboard, returning focus to the button", async () => {
		// Arrange
		const user = userEvent.setup();
		const trigger = await renderAtMyRatings();
		await user.tab();
		expect(trigger).toHaveFocus();

		// Act & Assert
		await user.keyboard("{Enter}");
		expect(screen.getByRole("menuitem", { name: /^Rate UKMA/ })).toHaveFocus();
		await user.keyboard("{ArrowDown}");
		expect(
			screen.getByRole("menuitem", { name: /^Розклад НаУКМА/ }),
		).toHaveFocus();
		await user.keyboard("{Escape}");
		expect(screen.queryByRole("menu")).not.toBeInTheDocument();
		expect(trigger).toHaveFocus();
	});

	it("counts the menu opening and the way to the schedule, with the page only", async () => {
		// Arrange
		const user = userEvent.setup();
		const trigger = await renderAtMyRatings();

		// Act
		await user.click(trigger);
		await user.click(screen.getByRole("menuitem", { name: /^Розклад НаУКМА/ }));

		// Assert
		await vi.waitFor(() =>
			expect(sentEvents()).toEqual([
				{ name: "product_menu_opened", page: "/my-ratings" },
				{ name: "schedule_opened", page: "/my-ratings" },
			]),
		);
	});

	it("goes to the catalog from the current site without counting a switch", async () => {
		// Arrange
		const user = userEvent.setup();
		await user.click(await renderAtMyRatings());

		// Act
		await user.click(screen.getByRole("menuitem", { name: /^Rate UKMA/ }));

		// Assert
		expect(
			await screen.findByRole("heading", { name: "Каталог" }),
		).toBeVisible();
		expect(sentEvents()).toEqual([
			{ name: "product_menu_opened", page: "/my-ratings" },
		]);
	});
});
