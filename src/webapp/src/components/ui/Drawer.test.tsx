import { useState } from "react";

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Drawer } from "./Drawer";

function Filters({
	initiallyOpen = true,
}: Readonly<{ initiallyOpen?: boolean }>) {
	const [open, setOpen] = useState(initiallyOpen);
	return (
		<>
			<button type="button" onClick={() => setOpen(true)}>
				Фільтри
			</button>
			<Drawer open={open} onOpenChange={setOpen} ariaLabel="Фільтри курсів">
				<p>Факультет</p>
			</Drawer>
		</>
	);
}

beforeEach(() => {
	vi.useFakeTimers({ shouldAdvanceTime: true });
	document.body.style.overflow = "";
});

afterEach(() => {
	vi.useRealTimers();
});

describe("Drawer", () => {
	it("renders nothing while closed", () => {
		// Arrange & Act
		render(<Filters initiallyOpen={false} />);

		// Assert
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(document.body.style.overflow).toBe("");
	});

	it("opens as a labelled dialog and locks the page scroll", async () => {
		// Arrange
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		render(<Filters initiallyOpen={false} />);

		// Act
		await user.click(screen.getByRole("button", { name: "Фільтри" }));

		// Assert
		expect(
			screen.getByRole("dialog", { name: "Фільтри курсів" }),
		).toHaveTextContent("Факультет");
		expect(document.body.style.overflow).toBe("hidden");
	});

	it("closes on a click outside the panel, after its exit animation", async () => {
		// Arrange
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		render(<Filters />);
		const dialog = screen.getByRole("dialog", { name: "Фільтри курсів" });
		const backdrop = dialog.querySelector('[aria-hidden="true"]');

		// Act
		await user.click(backdrop as Element);

		// Assert
		expect(screen.getByRole("dialog")).toBeInTheDocument();
		await act(() => vi.advanceTimersByTimeAsync(220));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(document.body.style.overflow).toBe("");
	});

	it("keeps the panel when it is reopened during the exit animation", async () => {
		// Arrange
		const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
		render(<Filters />);
		const backdrop = screen
			.getByRole("dialog")
			.querySelector('[aria-hidden="true"]');
		await user.click(backdrop as Element);

		// Act
		await user.click(
			screen.getByRole("button", { name: "Фільтри", hidden: true }),
		);
		await act(() => vi.advanceTimersByTimeAsync(300));

		// Assert
		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(document.body.style.overflow).toBe("hidden");
	});
});
