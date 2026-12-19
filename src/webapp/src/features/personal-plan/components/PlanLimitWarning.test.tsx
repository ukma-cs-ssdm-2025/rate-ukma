import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { testIds } from "@/lib/test-ids";
import { YearCreditsWarning } from "./PlanLimitWarning";

const DISMISS = { name: "Не показувати для цього року" };

function renderWarning() {
	render(<YearCreditsWarning check="below" onDismiss={vi.fn()} />);
	return screen.getByTestId(testIds.personalPlan.limitWarning);
}

describe("YearCreditsWarning", () => {
	it("opens on hover without taking focus and closes when the mouse leaves", async () => {
		const user = userEvent.setup();
		const trigger = renderWarning();

		await user.hover(trigger);
		const dismiss = await screen.findByRole("button", DISMISS);
		expect(document.activeElement).not.toBe(dismiss);

		await user.unhover(trigger);
		await waitFor(() =>
			expect(screen.queryByRole("button", DISMISS)).toBeNull(),
		);
	});

	it("stays open after a click on a hover-opened explanation", async () => {
		const user = userEvent.setup();
		const trigger = renderWarning();

		await user.hover(trigger);
		await screen.findByRole("button", DISMISS);
		await user.click(trigger);
		await user.unhover(trigger);
		await new Promise((resolve) => setTimeout(resolve, 300));

		expect(screen.getByRole("button", DISMISS)).toBeTruthy();
	});

	it("stays open while keyboard focus is inside, even when the mouse leaves", async () => {
		const user = userEvent.setup();
		const trigger = renderWarning();

		trigger.focus();
		await user.keyboard("{Enter}");
		const dismiss = await screen.findByRole("button", DISMISS);
		await waitFor(() => expect(document.activeElement).toBe(dismiss));

		await user.hover(dismiss);
		await user.unhover(dismiss);
		await new Promise((resolve) => setTimeout(resolve, 300));

		expect(screen.getByRole("button", DISMISS)).toBeTruthy();
	});
});
