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
});
