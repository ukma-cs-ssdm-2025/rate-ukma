import { useState } from "react";

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { TooltipProvider } from "@/components/ui/Tooltip";
import { DisabledButtonWithTooltip } from "./DisabledButtonWithTooltip";

function RateButton() {
	const [rated, setRated] = useState(false);
	return (
		<TooltipProvider>
			<p>{rated ? "Оцінено" : "Не оцінено"}</p>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					setRated(true);
				}}
			>
				<DisabledButtonWithTooltip reason="Ви не відвідували цей курс">
					<button type="submit">Оцінити</button>
				</DisabledButtonWithTooltip>
			</form>
		</TooltipProvider>
	);
}

describe("DisabledButtonWithTooltip", () => {
	it("marks the button disabled for assistive tech but keeps it focusable", () => {
		// Arrange & Act
		render(<RateButton />);

		// Assert
		const button = screen.getByRole("button", { name: "Оцінити" });
		expect(button).toHaveAttribute("aria-disabled", "true");
		expect(button).not.toBeDisabled();
	});

	it("explains why on click instead of submitting", async () => {
		// Arrange
		const user = userEvent.setup();
		render(<RateButton />);

		// Act
		await user.click(screen.getByRole("button", { name: "Оцінити" }));

		// Assert
		expect(
			await screen.findByRole("tooltip", {
				name: "Ви не відвідували цей курс",
			}),
		).toBeInTheDocument();
		expect(screen.getByText("Не оцінено")).toBeInTheDocument();
	});
});
