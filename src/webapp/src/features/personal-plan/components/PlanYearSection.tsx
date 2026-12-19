import { ChevronDown, CircleCheck } from "lucide-react";

import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/components/ui/Collapsible";
import { formatAcademicYearLabel } from "@/features/courses/courseFormatting";
import { testIds } from "@/lib/test-ids";
import type { PlanYear, SemesterTermEnum } from "@/lib/api/generated";
import type { PlanActions } from "../hooks/usePlanActions";
import type { YearWarning } from "../hooks/useDismissedYearWarnings";
import { yearCredits } from "../planRules";
import { YearCreditsWarning } from "./PlanLimitWarning";
import { PlanLoad } from "./PlanLoad";
import { PlanSemesterGrid } from "./PlanSemesterGrid";

interface PlanYearSectionProps {
	readonly year: PlanYear;
	readonly open: boolean;
	readonly onOpenChange: (open: boolean) => void;
	readonly showBackups: boolean;
	readonly actions: PlanActions;
	readonly onAddCourse: (studyYear: number, term: SemesterTermEnum) => void;
	readonly warning: YearWarning | null;
	readonly onDismissWarning: () => void;
}

export function PlanYearSection({
	year,
	open,
	onOpenChange,
	showBackups,
	actions,
	onAddCourse,
	warning,
	onDismissWarning,
}: PlanYearSectionProps) {
	const studyYear = year.study_year ?? 0;
	const title = `${studyYear} курс`;
	const editable = year.year_status !== "done";
	const credits = yearCredits(year);

	return (
		<Collapsible open={open} onOpenChange={onOpenChange} asChild>
			<Card asChild>
				<section
					aria-label={title}
					data-testid={testIds.personalPlan.yearSection}
				>
					<div className="relative flex items-center gap-4 px-5 py-4">
						<CollapsibleTrigger className="group flex min-w-0 grow items-center gap-4 rounded-xl text-left after:absolute after:inset-0 after:rounded-xl">
							<ChevronDown
								aria-hidden
								className="size-4.5 shrink-0 -rotate-90 text-muted-foreground transition-transform group-data-[state=open]:rotate-0"
							/>
							<span className="flex min-w-36 grow flex-wrap items-center gap-x-2.5 gap-y-1">
								<span className="text-lg font-semibold">{title}</span>
								<span className="text-sm text-muted-foreground">
									{formatAcademicYearLabel(year.academic_year_start, "FALL")}
								</span>
								{year.year_status === "current" ? (
									<Badge variant="secondary">зараз</Badge>
								) : null}
							</span>
						</CollapsibleTrigger>
						<span className="flex items-center gap-2">
							{editable ? (
								warning === null ? null : (
									<span className="relative z-10 flex">
										<YearCreditsWarning
											check={warning}
											onDismiss={onDismissWarning}
										/>
									</span>
								)
							) : (
								<CircleCheck
									aria-label="Рік пройдено"
									className="size-4 text-primary"
								/>
							)}
							<PlanLoad credits={credits} />
						</span>
					</div>
					<CollapsibleContent className="px-5 pt-1 pb-5">
						<PlanSemesterGrid
							studyYear={studyYear}
							semesters={year.semesters ?? []}
							showBackups={showBackups}
							actions={editable ? actions : undefined}
							onAddCourse={
								editable ? (term) => onAddCourse(studyYear, term) : undefined
							}
						/>
					</CollapsibleContent>
				</section>
			</Card>
		</Collapsible>
	);
}
