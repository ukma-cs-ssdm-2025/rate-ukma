import type { PlanCourse, PlanYear } from "@/lib/api/generated";
import { parseCredits } from "./planOffering";

export const PLAN_LIMITS = {
	totalCredits: 240,
	minProfOrientedCredits: 54,
	maxElectiveCredits: 25,
	minYearCredits: 58,
	maxYearCredits: 62,
} as const;

export type YearCreditsCheck = "within" | "below" | "above";

export function checkYearCredits(
	credits: number,
	planCredits: number,
): YearCreditsCheck {
	if (
		credits < PLAN_LIMITS.minYearCredits &&
		planCredits < PLAN_LIMITS.totalCredits
	) {
		return "below";
	}
	if (credits > PLAN_LIMITS.maxYearCredits) {
		return "above";
	}
	return "within";
}

export const CREDITS_FILTER_RANGE: [number, number] = [0.5, 16];
export const CREDITS_FILTER_STEP = 0.5;

export interface PlanSummary {
	totalCredits: number;
	compulsoryCredits: number;
	profOrientedCredits: number;
	electiveCredits: number;
	backupCount: number;
}

export function sumCredits(courses: readonly PlanCourse[]): number {
	return courses.reduce(
		(sum, course) => sum + (parseCredits(course.credits) ?? 0),
		0,
	);
}

export function sumWeeklyHours(courses: readonly PlanCourse[]): number {
	return courses.reduce((sum, course) => sum + (course.weekly_hours ?? 0), 0);
}

export function summarizePlan(years: readonly PlanYear[]): PlanSummary {
	const semesters = years.flatMap((year) => year.semesters ?? []);
	const main = semesters.flatMap((semester) => semester.main ?? []);
	return {
		totalCredits: sumCredits(main),
		compulsoryCredits: sumCredits(
			main.filter((course) => course.type_kind === "COMPULSORY"),
		),
		profOrientedCredits: sumCredits(
			main.filter((course) => course.type_kind === "PROF_ORIENTED"),
		),
		electiveCredits: sumCredits(
			main.filter((course) => course.type_kind === "ELECTIVE"),
		),
		backupCount: semesters.reduce(
			(sum, semester) => sum + (semester.backup?.length ?? 0),
			0,
		),
	};
}

export function yearCredits(year: PlanYear): number {
	return (year.semesters ?? []).reduce(
		(sum, semester) => sum + sumCredits(semester.main ?? []),
		0,
	);
}
