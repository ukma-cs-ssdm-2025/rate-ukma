import type { SemesterTermEnum } from "@/lib/api/generated";

const SEMESTER_TERM_LABELS = {
	FALL: "Осінь",
	SPRING: "Весна",
	SUMMER: "Літо",
} satisfies Record<SemesterTermEnum, string>;

function isSemesterTerm(value: string): value is SemesterTermEnum {
	return Object.hasOwn(SEMESTER_TERM_LABELS, value);
}

export function parseSemesterTerm(
	value: string | null | undefined,
): SemesterTermEnum | null {
	const upper = value?.toUpperCase();
	return upper !== undefined && isSemesterTerm(upper) ? upper : null;
}

export function getSemesterTermDisplay(
	term: string,
	fallback?: string,
): string {
	const parsed = parseSemesterTerm(term);
	return parsed === null ? (fallback ?? term) : SEMESTER_TERM_LABELS[parsed];
}

export function getSemesterDisplay(
	year: number,
	term: string,
	fallback?: string,
): string {
	return `${getSemesterTermDisplay(term, fallback)} ${year}`;
}

export const TERM_START_MONTH = {
	SPRING: 0,
	SUMMER: 4,
	FALL: 8,
} satisfies Record<SemesterTermEnum, number>;

export type SemesterTiming = "past" | "current" | "future";

export function semesterTiming(
	year: number,
	season: SemesterTermEnum,
	now: Date,
): SemesterTiming {
	const startMonth = TERM_START_MONTH[season];
	if (now < new Date(year, startMonth, 1)) {
		return "future";
	}
	return now < new Date(year, startMonth + 4, 1) ? "current" : "past";
}
