import { useMemo, useState } from "react";
import type { ReactNode } from "react";

import Layout from "@/components/Layout";
import { useAuth } from "@/lib/auth/useAuth";
import { useFeatureFlagState } from "@/lib/feature-flags/useFeatureFlag";
import { testIds } from "@/lib/test-ids";
import { useDismissedYearWarnings } from "../hooks/useDismissedYearWarnings";
import { usePersonalPlan } from "../hooks/usePersonalPlan";
import { allCourseIds } from "../planTimeline";
import type { PlanYear } from "@/lib/api/generated";
import type { PlanTarget } from "../hooks/usePlanActions";
import { AddCourseDialog } from "./AddCourseDialog";
import {
	PlanCreditsSummary,
	PlanCreditsSummarySkeleton,
} from "./PlanCreditsSummary";
import { PlanHeader } from "./PlanHeader";
import { PlanYearSection } from "./PlanYearSection";
import {
	PersonalPlanErrorState,
	PersonalPlanNotStudentState,
	PersonalPlanSkeleton,
	PersonalPlanUnavailableState,
} from "./PersonalPlanStates";

function openByDefault(year: PlanYear, years: readonly PlanYear[]): boolean {
	const firstPlanned = years.find((item) => item.year_status === "planned");
	return year.year_status === "current" || year === firstPlanned;
}

export function PersonalPlanPage() {
	const { enabled, isReady } = useFeatureFlagState("fe_personal_plan");
	const { isStudent, personalPlanAvailable } = useAuth();

	return (
		<Layout>
			<div className="space-y-8" data-testid={testIds.personalPlan.page}>
				{resolveContent({
					isReady,
					enabled,
					isStudent,
					personalPlanAvailable,
				})}
			</div>
		</Layout>
	);
}

function resolveContent({
	isReady,
	enabled,
	isStudent,
	personalPlanAvailable,
}: Readonly<{
	isReady: boolean;
	enabled: boolean;
	isStudent: boolean;
	personalPlanAvailable: boolean;
}>): ReactNode {
	if (!isReady) {
		return null;
	}
	if (!enabled) {
		return (
			<p className="text-muted-foreground">
				Конструктор ІНП наразі недоступний.
			</p>
		);
	}
	if (!isStudent) {
		return <PersonalPlanNotStudentState />;
	}
	if (!personalPlanAvailable) {
		return <PersonalPlanUnavailableState />;
	}
	return <PersonalPlan />;
}

function PersonalPlan() {
	const plan = usePersonalPlan({ enabled: true });
	const [showBackups, setShowBackups] = useState(true);
	const [openYears, setOpenYears] = useState<Record<number, boolean>>({});
	const [addTarget, setAddTarget] = useState<PlanTarget | null>(null);
	const { user } = useAuth();
	const warnings = useDismissedYearWarnings(user?.id, plan.years);

	const plannedCourseIds = useMemo(
		() => allCourseIds(plan.years),
		[plan.years],
	);

	if (plan.isLoading) {
		return (
			<>
				<PlanHeader showBackups={showBackups} backupCount={0} />
				<PlanCreditsSummarySkeleton />
				<PersonalPlanSkeleton />
			</>
		);
	}
	if (plan.error) {
		return (
			<PersonalPlanErrorState
				onRetry={plan.refetch}
				isRetrying={plan.isRetrying}
			/>
		);
	}

	return (
		<>
			<PlanHeader
				showBackups={showBackups}
				backupCount={plan.summary.backupCount}
				onShowBackupsChange={setShowBackups}
				hiddenWarningCount={warnings.hiddenCount}
				onRestoreWarnings={warnings.restore}
			/>
			<PlanCreditsSummary summary={plan.summary} />

			<div className="space-y-3">
				{plan.years.map((year) => (
					<PlanYearSection
						key={year.study_year}
						year={year}
						open={
							openYears[year.study_year ?? 0] ?? openByDefault(year, plan.years)
						}
						onOpenChange={(open) =>
							setOpenYears((current) => ({
								...current,
								[year.study_year ?? 0]: open,
							}))
						}
						showBackups={showBackups}
						actions={plan.actions}
						warning={warnings.warningFor(year)}
						onDismissWarning={() => warnings.dismiss(year)}
						onAddCourse={(studyYear, term) =>
							setAddTarget({ study_year: studyYear, semester_term: term })
						}
					/>
				))}
			</div>

			<AddCourseDialog
				target={addTarget}
				years={plan.years}
				plannedCourseIds={plannedCourseIds}
				catalogYearStart={plan.currentYearStart}
				onAdd={plan.actions.add}
				onClose={() => setAddTarget(null)}
			/>
		</>
	);
}
