import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ExpandableText } from "./ExpandableText";

const LONG_REVIEW =
	"Курс дуже корисний, але домашні завдання забирають багато часу. ".repeat(10);

function textHeights(scrollHeight: number, clientHeight: number) {
	vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(
		scrollHeight,
	);
	vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(
		clientHeight,
	);
}

beforeEach(() => {
	Element.prototype.animate = vi.fn();
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("ExpandableText", () => {
	it("shows short text without a toggle", () => {
		// Arrange
		textHeights(40, 40);

		// Act
		render(<ExpandableText>Коротко і ясно.</ExpandableText>);

		// Assert
		expect(screen.getByText("Коротко і ясно.")).toBeInTheDocument();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("expands and collapses clamped text", async () => {
		// Arrange
		textHeights(400, 96);
		const user = userEvent.setup();
		render(<ExpandableText>{LONG_REVIEW}</ExpandableText>);
		const toggle = screen.getByRole("button", { name: "Читати далі" });
		expect(toggle).toHaveAttribute("aria-expanded", "false");

		// Act
		await user.click(toggle);

		// Assert
		expect(screen.getByRole("button", { name: "Згорнути" })).toHaveAttribute(
			"aria-expanded",
			"true",
		);
		await user.click(screen.getByRole("button", { name: "Згорнути" }));
		expect(screen.getByRole("button", { name: "Читати далі" })).toHaveAttribute(
			"aria-expanded",
			"false",
		);
	});

	it("points the toggle at the text it controls", () => {
		// Arrange
		textHeights(400, 96);

		// Act
		render(<ExpandableText>{LONG_REVIEW}</ExpandableText>);

		// Assert
		const toggle = screen.getByRole("button", { name: "Читати далі" });
		const controlled = document.getElementById(
			toggle.getAttribute("aria-controls") ?? "",
		);
		expect(controlled).toHaveTextContent(LONG_REVIEW.trim());
	});

	it("collapses again when the text is replaced", async () => {
		// Arrange
		textHeights(400, 96);
		const user = userEvent.setup();
		const { rerender } = render(<ExpandableText>{LONG_REVIEW}</ExpandableText>);
		await user.click(screen.getByRole("button", { name: "Читати далі" }));

		// Act
		rerender(<ExpandableText>{`${LONG_REVIEW} Оновлено.`}</ExpandableText>);

		// Assert
		expect(
			screen.getByRole("button", { name: "Читати далі" }),
		).toBeInTheDocument();
	});

	it("does not animate for reduced motion", async () => {
		// Arrange
		textHeights(400, 96);
		vi.mocked(globalThis.matchMedia).mockImplementationOnce(
			(query: string) =>
				({
					matches: query === "(prefers-reduced-motion: reduce)",
					media: query,
				}) as MediaQueryList,
		);
		const user = userEvent.setup();
		render(<ExpandableText>{LONG_REVIEW}</ExpandableText>);

		// Act
		await user.click(screen.getByRole("button", { name: "Читати далі" }));

		// Assert
		expect(Element.prototype.animate).not.toHaveBeenCalled();
	});
});
