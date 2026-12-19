import { Link } from "@tanstack/react-router";

import { Button } from "@/components/ui/Button";
import { formatDecimalValue } from "@/features/courses/courseFormatting";
import { getDifficultyTone, getUsefulnessTone } from "@/lib/score-tone";
import type {
	CourseList,
	PlanSlot,
	SemesterTermEnum,
} from "@/lib/api/generated";
import { getFacultyColors } from "@/lib/faculty-colors";
import { testIds } from "@/lib/test-ids";
import { cn } from "@/lib/utils";
import { useCourseLoad } from "../hooks/useCourseLoad";
import { courseKindFor } from "../planOffering";
import { formatReviewsCount, PLAN_KIND_STYLES } from "../planFormatting";
import { PlanLoad } from "./PlanLoad";

interface CatalogCourseRowProps {
	readonly course: CourseList;
	readonly term: SemesterTermEnum;
	readonly specialityId: string | undefined;
	readonly onAdd: (slot: PlanSlot) => void;
}

function Score({
	label,
	value,
	tone,
}: Readonly<{
	label: string;
	value: number | null | undefined;
	tone: string;
}>) {
	return (
		<span>
			<span className="text-xs text-muted-foreground">{label} </span>
			<strong className={tone}>{formatDecimalValue(value)}</strong>
		</span>
	);
}

export function CatalogCourseRow({
	course,
	term,
	specialityId,
	onAdd,
}: CatalogCourseRowProps) {
	const load = useCourseLoad(course.id ?? "", term);
	const kind = courseKindFor(course.specialities, specialityId);
	const facultyName = course.faculty_name ?? null;
	const hasRatings = (course.ratings_count ?? 0) > 0;

	return (
		<div
			className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-2 py-2.5 last:border-b-0 sm:flex-nowrap"
			data-testid={testIds.personalPlan.catalogRow}
		>
			<span
				aria-hidden
				className={cn(
					"size-2 shrink-0 rounded-full bg-current",
					getFacultyColors(facultyName ?? "").text,
				)}
			/>
			<div className="flex min-w-0 grow basis-60 flex-col gap-0.5">
				<Link
					to="/courses/$courseId"
					params={{ courseId: course.id }}
					target="_blank"
					rel="noopener"
					className="w-fit text-sm font-medium hover:text-primary hover:underline"
				>
					{course.title}
				</Link>
				<span className="text-xs text-muted-foreground">
					{[
						facultyName,
						PLAN_KIND_STYLES[kind].label,
						formatReviewsCount(course.ratings_count ?? 0),
					]
						.filter(Boolean)
						.join(" · ")}
				</span>
			</div>
			<span className="flex shrink-0 items-center gap-3.5 text-sm">
				<Score
					label="Складність"
					value={hasRatings ? course.avg_difficulty : null}
					tone={getDifficultyTone(hasRatings ? course.avg_difficulty : null)}
				/>
				<Score
					label="Корисність"
					value={hasRatings ? course.avg_usefulness : null}
					tone={getUsefulnessTone(hasRatings ? course.avg_usefulness : null)}
				/>
				<PlanLoad
					credits={load.credits}
					weeklyHours={load.weeklyHours}
					className={cn("w-32 text-right", load.isLoading && "animate-pulse")}
				/>
			</span>
			<span className="flex shrink-0 gap-1.5">
				<Button
					size="sm"
					disabled={load.isLoading}
					onClick={() => onAdd("MAIN")}
				>
					Додати
				</Button>
				<Button
					size="sm"
					variant="outline"
					disabled={load.isLoading}
					onClick={() => onAdd("BACKUP")}
				>
					Як запасну
				</Button>
			</span>
		</div>
	);
}
