import { useState } from "react";

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { ConfirmDialog } from "./ConfirmDialog";

function DeleteRating(
	props: Readonly<{ confirmText?: string; cancelText?: string }>,
) {
	const [open, setOpen] = useState(true);
	const [deleted, setDeleted] = useState(false);
	return (
		<>
			<p>{deleted ? "Оцінку видалено" : "Оцінка на місці"}</p>
			<ConfirmDialog
				open={open}
				onOpenChange={setOpen}
				onConfirm={() => setDeleted(true)}
				title="Видалити оцінку?"
				description="Цю дію не можна скасувати."
				variant="destructive"
				{...props}
			/>
		</>
	);
}

describe("ConfirmDialog", () => {
	it("asks the question with the default buttons", () => {
		// Arrange & Act
		render(<DeleteRating />);

		// Assert
		const dialog = screen.getByRole("alertdialog", {
			name: "Видалити оцінку?",
		});
		expect(dialog).toHaveAccessibleDescription("Цю дію не можна скасувати.");
		expect(
			screen.getByRole("button", { name: "Підтвердити" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Скасувати" }),
		).toBeInTheDocument();
	});

	it("runs the action and closes on confirm", async () => {
		// Arrange
		const user = userEvent.setup();
		render(<DeleteRating confirmText="Видалити" />);

		// Act
		await user.click(screen.getByRole("button", { name: "Видалити" }));

		// Assert
		expect(screen.getByText("Оцінку видалено")).toBeInTheDocument();
		expect(screen.queryByRole("alertdialog")).toBeNull();
	});

	it.each([
		{
			name: "the cancel button",
			act: (user: ReturnType<typeof userEvent.setup>) =>
				user.click(screen.getByRole("button", { name: "Залишити" })),
		},
		{
			name: "Escape",
			act: (user: ReturnType<typeof userEvent.setup>) =>
				user.keyboard("{Escape}"),
		},
	])("closes without the action on $name", async ({ act }) => {
		// Arrange
		const user = userEvent.setup();
		render(<DeleteRating cancelText="Залишити" />);

		// Act
		await act(user);

		// Assert
		expect(screen.queryByRole("alertdialog")).toBeNull();
		expect(screen.getByText("Оцінка на місці")).toBeInTheDocument();
	});
});
