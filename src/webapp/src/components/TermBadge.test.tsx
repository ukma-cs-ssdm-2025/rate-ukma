import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TermBadge } from "./TermBadge";

describe("TermBadge", () => {
	it.each([
		{ term: "FALL", label: "Осінь", tone: "text-term-fall" },
		{ term: "spring", label: "Весна", tone: "text-term-spring" },
		{ term: "SUMMER", label: "Літо", tone: "text-term-summer" },
	])("shows $term as $label in its own tone", ({ term, label, tone }) => {
		// Arrange & Act
		render(<TermBadge term={term} />);

		// Assert
		expect(screen.getByText(label)).toHaveClass(tone);
	});

	it("shows an unknown term as it came, without a term tone", () => {
		// Arrange & Act
		render(<TermBadge term="WINTER" />);

		// Assert
		expect(screen.getByText("WINTER").className).not.toMatch(/text-term-/);
	});

	it("lets the caller write its own text in the term tone", () => {
		// Arrange & Act
		render(<TermBadge term="FALL">Осінь 2025</TermBadge>);

		// Assert
		expect(screen.getByText("Осінь 2025")).toHaveClass("text-term-fall");
	});
});
