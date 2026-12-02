import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { PlanYear } from "@/lib/api/generated";
import { useDismissedYearWarnings } from "./useDismissedYearWarnings";

function yearWith(studyYear: number, credits: string): PlanYear {
	return {
		study_year: studyYear,
		academic_year_start: 2025 + studyYear,
		year_status: "planned",
		semesters: [
			{
				semester_term: "FALL",
				main: [
					{
						course_id: `course-${studyYear}`,
						title: "Курс",
						type_kind: "COMPULSORY",
						faculty_name: "ФІ",
						credits,
						weekly_hours: 4,
						is_mandatory: true,
					},
				],
				backup: [],
				is_graduation_summer: false,
			},
		],
	};
}

describe("useDismissedYearWarnings", () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it("hides a dismissed year warning and brings all of them back", () => {
		const below = yearWith(2, "50");
		const above = yearWith(3, "64");
		const { result } = renderHook(() =>
			useDismissedYearWarnings(1, [below, above]),
		);

		act(() => result.current.dismiss(below));
		act(() => result.current.dismiss(above));
		expect(result.current.isDismissed(below)).toBe(true);
		expect(result.current.hiddenCount).toBe(2);

		act(() => result.current.restore());
		expect(result.current.isDismissed(below)).toBe(false);
		expect(result.current.hiddenCount).toBe(0);
	});

	it("shows the warning again when the year crosses to the other side of the range", () => {
		const { result, rerender } = renderHook(
			({ year }) => useDismissedYearWarnings(1, [year]),
			{ initialProps: { year: yearWith(2, "50") } },
		);

		act(() => result.current.dismiss(yearWith(2, "50")));
		rerender({ year: yearWith(2, "64") });

		expect(result.current.isDismissed(yearWith(2, "64"))).toBe(false);
		expect(result.current.hiddenCount).toBe(0);
	});

	it("remembers the choice after a reload", () => {
		const year = yearWith(2, "50");
		renderHook(() =>
			useDismissedYearWarnings(1, [year]),
		).result.current.dismiss(year);

		const { result } = renderHook(() => useDismissedYearWarnings(1, [year]));
		expect(result.current.isDismissed(year)).toBe(true);
	});
});

describe("useDismissedYearWarnings per user", () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it("keeps one student's hidden warnings away from another on the same browser", () => {
		const year = yearWith(2, "50");
		const { result, rerender } = renderHook(
			({ userId }) => useDismissedYearWarnings(userId, [year]),
			{ initialProps: { userId: 1 } },
		);

		act(() => result.current.dismiss(year));
		rerender({ userId: 2 });

		expect(result.current.isDismissed(year)).toBe(false);
	});
});
