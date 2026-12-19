import { describe, expect, it } from "vitest";

import type {
	PlanCourse,
	PlanYear,
	CourseTypeKindEnum,
} from "@/lib/api/generated";
import { checkYearCredits, sumCredits, summarizePlan } from "./planRules";

function course(kind: CourseTypeKindEnum, credits: string): PlanCourse {
	return {
		course_id: `${kind}-${credits}`,
		title: kind,
		type_kind: kind,
		faculty_name: "ФІ",
		credits,
		weekly_hours: 2,
		is_mandatory: false,
	};
}

const year: PlanYear = {
	study_year: 3,
	academic_year_start: 2027,
	year_status: "planned",
	semesters: [
		{
			semester_term: "FALL",
			main: [course("COMPULSORY", "5.0"), course("PROF_ORIENTED", "4.5")],
			backup: [course("PROF_ORIENTED", "6.0")],
			is_graduation_summer: false,
		},
		{
			semester_term: "SPRING",
			main: [course("ELECTIVE", "3.0"), course("ELECTIVE", "")],
			backup: [course("ELECTIVE", "3.0")],
			is_graduation_summer: false,
		},
	],
};

describe("summarizePlan", () => {
	it("totals main courses by kind and leaves backups out", () => {
		expect(summarizePlan([year])).toEqual({
			totalCredits: 12.5,
			compulsoryCredits: 5,
			profOrientedCredits: 4.5,
			electiveCredits: 3,
			backupCount: 2,
		});
	});
});

describe("credit sums (US-5.9, US-5.2)", () => {
	it("sums decimal credits exactly: 3.5 and 2.5 make 6", () => {
		expect(
			sumCredits([course("ELECTIVE", "3.5"), course("ELECTIVE", "2.5")]),
		).toBe(6);
	});
});

describe("checkYearCredits (US-6.1)", () => {
	it.each([58, 62])("accepts %s credits as inside 58–62", (credits) => {
		expect(checkYearCredits(credits, 200)).toBe("within");
	});

	it("does not ask for more credits in a year once the plan has 240", () => {
		expect(checkYearCredits(56, 240)).toBe("within");
	});

	it("keeps the below warning while the plan is short of 240", () => {
		expect(checkYearCredits(56, 230)).toBe("below");
	});

	it("still warns above 62 when the plan has 240", () => {
		expect(checkYearCredits(64, 240)).toBe("above");
	});
});
