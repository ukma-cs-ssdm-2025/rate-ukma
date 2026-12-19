import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ErrorState } from "./ErrorState";

describe("ErrorState", () => {
	it("explains the failure without a retry when there is nothing to retry", () => {
		// Arrange & Act
		render(
			<ErrorState
				title="Не вдалося завантажити"
				description="Спробуйте пізніше."
			/>,
		);

		// Assert
		expect(screen.getByText("Не вдалося завантажити")).toBeInTheDocument();
		expect(screen.getByText("Спробуйте пізніше.")).toBeInTheDocument();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("retries on click", async () => {
		// Arrange
		const onRetry = vi.fn();
		const user = userEvent.setup();
		render(<ErrorState title="Не вдалося завантажити" onRetry={onRetry} />);

		// Act
		await user.click(screen.getByRole("button", { name: "Спробувати знову" }));

		// Assert
		expect(onRetry).toHaveBeenCalledOnce();
	});

	it("blocks a second retry while one is running", () => {
		// Arrange & Act
		render(
			<ErrorState
				title="Не вдалося завантажити"
				onRetry={vi.fn()}
				isRetrying
			/>,
		);

		// Assert
		expect(
			screen.getByRole("button", { name: /Спробувати знову/ }),
		).toBeDisabled();
		expect(screen.getByRole("status")).toBeInTheDocument();
	});
});
