import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ConfirmDialog } from "./ConfirmDialog";

describe("ConfirmDialog", () => {
	it("asks the question with the default buttons", () => {
		// Arrange & Act
		render(
			<ConfirmDialog
				open
				onOpenChange={() => undefined}
				onConfirm={() => undefined}
				title="Видалити оцінку?"
				description="Цю дію не можна скасувати."
			/>,
		);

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
});
