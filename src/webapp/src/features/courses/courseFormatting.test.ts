import { describe, expect, it } from "vitest";

import {
	formatAcademicYearLabel,
	formatCredits,
	formatDate,
	formatDecimalValue,
	getAcademicStartYear,
	getCourseTypeDisplay,
	getExamTypeDisplay,
	hasCourseScores,
} from "./courseFormatting";

describe("courseFormatting", () => {
	describe("getCourseTypeDisplay", () => {
		it.each([
			["COMPULSORY", "Обов'язковий"],
			["ELECTIVE", "Вибірковий"],
			["PROF_ORIENTED", "Професійно-орієнтований"],
		] as const)(
			"should return Ukrainian label for %s type",
			(type, expected) => {
				expect(getCourseTypeDisplay(type)).toBe(expected);
			},
		);
	});

	describe("getExamTypeDisplay", () => {
		it.each([
			["EXAM", "Іспит"],
			["CREDIT", "Залік"],
		] as const)(
			"maps %s to a Ukrainian control-form label",
			(type, expected) => {
				expect(getExamTypeDisplay(type)).toBe(expected);
			},
		);
	});

	describe("formatDate", () => {
		it("should format ISO 8601 datetime string", () => {
			// Arrange
			const dateString = "2025-10-26T14:30:00Z";

			// Act
			const result = formatDate(dateString);

			// Assert
			expect(result).toContain("26");
			expect(result).toContain("жовтня");
			expect(result).toContain("2025");
		});

		it("should return em dash for invalid date string", () => {
			// Arrange
			const invalidDate = "not-a-date";

			// Act
			const result = formatDate(invalidDate);

			// Assert
			expect(result).toBe("—");
		});

		it("should return em dash for empty string", () => {
			// Arrange
			const emptyString = "";

			// Act
			const result = formatDate(emptyString);

			// Assert
			expect(result).toBe("—");
		});

		it("should handle different months correctly", () => {
			// Arrange
			const januaryDate = "2025-01-15";

			// Act
			const result = formatDate(januaryDate);

			// Assert
			expect(result).toContain("січня");
		});
	});

	describe("formatDecimalValue", () => {
		it("should return fallback when value is missing", () => {
			expect(formatDecimalValue(null, { fallback: "N/A" })).toBe("N/A");
		});
	});

	describe("formatCredits", () => {
		it("should pass through unparsable credits with the credits suffix", () => {
			expect(formatCredits("багато")).toBe("багато кред.");
		});

		it("should return null when credits are missing", () => {
			expect(formatCredits(undefined)).toBeNull();
			expect(formatCredits(null)).toBeNull();
			expect(formatCredits("")).toBeNull();
		});
	});

	describe("getAcademicStartYear", () => {
		it("should keep the calendar year for an autumn term", () => {
			expect(getAcademicStartYear(2026, "FALL")).toBe(2026);
		});

		it("should map spring and summer terms to the previous year", () => {
			expect(getAcademicStartYear(2026, "SPRING")).toBe(2025);
			expect(getAcademicStartYear(2026, "SUMMER")).toBe(2025);
		});

		it("should return null for unknown terms or missing values", () => {
			expect(getAcademicStartYear(2026, "WINTER")).toBeNull();
			expect(getAcademicStartYear(null, "FALL")).toBeNull();
			expect(getAcademicStartYear(2026, null)).toBeNull();
		});
	});

	describe("formatAcademicYearLabel", () => {
		it("should return an em dash when the year cannot be derived", () => {
			expect(formatAcademicYearLabel(null, "FALL")).toBe("—");
		});
	});

	describe("hasCourseScores", () => {
		it("should be true when the ratings count is positive", () => {
			expect(hasCourseScores(null, null, 4)).toBe(true);
		});

		it("should be true when either score is in range", () => {
			expect(hasCourseScores(4.6, null, 0)).toBe(true);
			expect(hasCourseScores(null, 4.8, null)).toBe(true);
		});

		it("should be false when everything is missing or out of range", () => {
			expect(hasCourseScores(null, null, null)).toBe(false);
			expect(hasCourseScores(9, 0, 0)).toBe(false);
		});
	});
});
