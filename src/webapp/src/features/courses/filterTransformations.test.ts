import { describe, expect, it } from "vitest";

import type { CourseFiltersParamsState } from "./courseFiltersParams";
import {
	CREDITS_RANGE,
	DIFFICULTY_RANGE,
	USEFULNESS_RANGE,
} from "./courseFormatting";
import { transformFiltersToApiParams } from "./filterTransformations";

const DEFAULT_PARAMS: CourseFiltersParamsState = {
	q: "",
	diff: DIFFICULTY_RANGE,
	use: USEFULNESS_RANGE,
	faculty: "",
	dept: "",
	instructor: "",
	term: [],
	year: "",
	credits: CREDITS_RANGE,
	type: null,
	spec: "",
	eduLevel: null,
	page: 1,
	size: 10,
	diffOrder: null,
	useOrder: null,
	reviewSort: null,
};

describe("filterTransformations", () => {
	describe("transformFiltersToApiParams", () => {
		it("should include department when provided", () => {
			// Arrange
			const filters = {
				...DEFAULT_PARAMS,
				dept: "dept-456",
			};

			// Act
			const result = transformFiltersToApiParams(filters);

			// Assert
			expect(result).toEqual({
				department: "dept-456",
			});
		});

		it("should include instructor when provided", () => {
			// Arrange
			const filters = {
				...DEFAULT_PARAMS,
				instructor: "instructor-789",
			};

			// Act
			const result = transformFiltersToApiParams(filters);

			// Assert
			expect(result).toEqual({
				instructor: "instructor-789",
			});
		});

		it("should include course type when provided", () => {
			// Arrange
			const filters = {
				...DEFAULT_PARAMS,
				type: "COMPULSORY" as const,
			};

			// Act
			const result = transformFiltersToApiParams(filters);

			// Assert
			expect(result).toEqual({
				type_kind: "COMPULSORY",
			});
		});

		it("should include credits range when both year and credits are provided", () => {
			// Arrange
			const filters = {
				...DEFAULT_PARAMS,
				year: "2024–2025",
				credits: [3.5, 4.5] as [number, number],
			};

			// Act
			const result = transformFiltersToApiParams(filters);

			// Assert
			expect(result).toEqual({
				semester_year: "2024–2025",
				credits_min: 3.5,
				credits_max: 4.5,
			});
		});

		it("should include difficulty range when only min is modified", () => {
			// Arrange
			const filters = {
				...DEFAULT_PARAMS,
				diff: [2.5, DIFFICULTY_RANGE[1]] as [number, number],
			};

			// Act
			const result = transformFiltersToApiParams(filters);

			// Assert
			expect(result).toHaveProperty("avg_difficulty_min", 2.5);
			expect(result).toHaveProperty("avg_difficulty_max", DIFFICULTY_RANGE[1]);
		});

		it("should include difficulty range when only max is modified", () => {
			// Arrange
			const filters = {
				...DEFAULT_PARAMS,
				diff: [DIFFICULTY_RANGE[0], 3.5] as [number, number],
			};

			// Act
			const result = transformFiltersToApiParams(filters);

			// Assert
			expect(result).toHaveProperty("avg_difficulty_min", DIFFICULTY_RANGE[0]);
			expect(result).toHaveProperty("avg_difficulty_max", 3.5);
		});

		it("should handle multiple filters at once", () => {
			// Arrange
			const filters = {
				...DEFAULT_PARAMS,
				q: "Database Systems",
				faculty: "faculty-1",
				dept: "dept-2",
				instructor: "instructor-3",
				term: ["SPRING" as const],
				year: "2024–2025",
				type: "ELECTIVE" as const,
				spec: "spec-4",
				diff: [2, 4] as [number, number],
				use: [3.5, 5] as [number, number],
			};

			// Act
			const result = transformFiltersToApiParams(filters);

			// Assert
			expect(result).toEqual({
				name: "Database Systems",
				faculty: "faculty-1",
				department: "dept-2",
				instructor: "instructor-3",
				semester_terms: ["SPRING"],
				semester_year: "2024–2025",
				type_kind: "ELECTIVE",
				speciality: "spec-4",
				avg_difficulty_min: 2,
				avg_difficulty_max: 4,
				avg_usefulness_min: 3.5,
				avg_usefulness_max: 5,
			});
		});
	});
});
