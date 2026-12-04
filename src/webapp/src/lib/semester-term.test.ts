import { describe, expect, it } from "vitest";

import {
	getSemesterDisplay,
	getSemesterTermDisplay,
	semesterTiming,
} from "./semester-term";

describe("getSemesterTermDisplay", () => {
	it.each([
		["FALL", "Осінь"],
		["SPRING", "Весна"],
		["SUMMER", "Літо"],
		["fall", "Осінь"],
	])("should return Ukrainian label for %s term", (term, expected) => {
		expect(getSemesterTermDisplay(term)).toBe(expected);
	});

	it("should return fallback for unknown term when provided", () => {
		expect(getSemesterTermDisplay("WINTER", "Зима")).toBe("Зима");
	});

	it("should return original value for unknown term without fallback", () => {
		expect(getSemesterTermDisplay("WINTER")).toBe("WINTER");
	});
});

describe("getSemesterDisplay", () => {
	it("should combine term and year into display string", () => {
		// Arrange
		const year = 2024;
		const term = "FALL";

		// Act
		const result = getSemesterDisplay(year, term);

		// Assert
		expect(result).toBe("Осінь 2024");
	});

	it("should use fallback when term is unknown", () => {
		// Arrange
		const year = 2024;
		const unknownTerm = "UNKNOWN";
		const fallback = "Невідомо";

		// Act
		const result = getSemesterDisplay(year, unknownTerm, fallback);

		// Assert
		expect(result).toBe("Невідомо 2024");
	});
});

describe("semesterTiming", () => {
	const now = new Date(2026, 11, 4);

	it.each([
		[2027, "SPRING", "future"],
		[2026, "FALL", "current"],
		[2026, "SPRING", "past"],
		[2025, "FALL", "past"],
	] as const)("treats %s %s as %s on 4 Dec 2026", (year, season, expected) => {
		expect(semesterTiming(year, season, now)).toBe(expected);
	});

	it("switches from current to past when the semester ends", () => {
		expect(semesterTiming(2026, "FALL", new Date(2026, 11, 31))).toBe(
			"current",
		);
		expect(semesterTiming(2026, "FALL", new Date(2027, 0, 1))).toBe("past");
	});
});
