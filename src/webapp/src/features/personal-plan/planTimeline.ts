import { SemesterTermEnum } from "@/lib/api/generated";
import type { PlanSlot, PlanYear } from "@/lib/api/generated";
import type { PlanTarget } from "./hooks/usePlanActions";

export function isPlanTerm(
	value: string | undefined,
): value is SemesterTermEnum {
	return Object.values<string | undefined>(SemesterTermEnum).includes(value);
}

export function allCourseIds(years: readonly PlanYear[]): Set<string> {
	return new Set(
		years.flatMap((year) =>
			(year.semesters ?? []).flatMap((semester) =>
				[...(semester.main ?? []), ...(semester.backup ?? [])].map(
					(course) => course.course_id ?? "",
				),
			),
		),
	);
}

export interface PlannedPlace {
	target: PlanTarget;
	slot: PlanSlot;
	locked: boolean;
}

export function findPlannedCourse(
	years: readonly PlanYear[],
	courseId: string,
): PlannedPlace | null {
	for (const year of years) {
		const yearDone = year.year_status === "done";
		for (const semester of year.semesters ?? []) {
			const target = {
				study_year: year.study_year ?? 0,
				semester_term: semester.semester_term ?? "FALL",
			};
			const main = semester.main?.find((item) => item.course_id === courseId);
			if (main) {
				return {
					target,
					slot: "MAIN",
					locked: yearDone || Boolean(main.is_mandatory),
				};
			}
			if (semester.backup?.some((item) => item.course_id === courseId)) {
				return { target, slot: "BACKUP", locked: yearDone };
			}
		}
	}
	return null;
}
