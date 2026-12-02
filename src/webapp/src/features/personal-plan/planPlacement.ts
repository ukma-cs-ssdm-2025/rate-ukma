import type {
	CourseOffering,
	PlanSemester,
	PlanYear,
	SemesterTermEnum,
} from "@/lib/api/generated";
import { getSemesterTermDisplay } from "@/lib/semester-term";
import type { PlanTarget } from "./hooks/usePlanActions";
import { isPlanTerm } from "./planTimeline";

export type PlannableYear = PlanYear & {
	semesters: readonly PlanSemester[];
};

function offeredTerms(
	offerings: readonly CourseOffering[],
): Set<SemesterTermEnum> {
	const terms = offerings.flatMap((offering) => [
		offering.semester_term?.toUpperCase(),
		...(offering.terms ?? []).map((term) => term.semester_term?.toUpperCase()),
	]);
	return new Set(terms.filter(isPlanTerm));
}

export function plannableYears(
	years: readonly PlanYear[],
	offerings: readonly CourseOffering[],
): PlannableYear[] {
	const runsIn = offeredTerms(offerings);
	const canGo = (term: SemesterTermEnum | undefined) =>
		runsIn.size === 0 || (term !== undefined && runsIn.has(term));
	return years.flatMap((year) => {
		if (year.year_status === "done") {
			return [];
		}
		const semesters = (year.semesters ?? []).filter(
			(semester) =>
				!semester.is_graduation_summer && canGo(semester.semester_term),
		);
		return semesters.length > 0 ? [{ ...year, semesters }] : [];
	});
}

export function firstOpenTarget(
	years: readonly PlannableYear[],
): PlanTarget | null {
	return (
		years
			.flatMap((year) =>
				year.semesters.map((semester) => ({
					study_year: year.study_year ?? 0,
					semester_term: semester.semester_term ?? "FALL",
				})),
			)
			.at(0) ?? null
	);
}

export function yearWithMandatory(
	years: readonly PlanYear[],
	courseId: string,
): PlanYear | undefined {
	return years.find((year) =>
		(year.semesters ?? []).some((semester) =>
			(semester.main ?? []).some(
				(item) => item.course_id === courseId && item.is_mandatory,
			),
		),
	);
}

export function formatPlanTarget(target: PlanTarget): string {
	return `${target.study_year} курс, ${getSemesterTermDisplay(target.semester_term).toLowerCase()}`;
}
