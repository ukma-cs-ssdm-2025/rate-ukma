import { useState } from "react";

import { Link, useNavigate } from "@tanstack/react-router";
import { CalendarPlus, Check, ChevronDown, Plus } from "lucide-react";

import { Button } from "@/components/ui/Button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";
import type {
	CourseOffering,
	CourseOfferingSpecialityInline,
	PlanSlot,
} from "@/lib/api/generated";
import { useAuth } from "@/lib/auth/useAuth";
import { useFeatureFlagState } from "@/lib/feature-flags/useFeatureFlag";
import { testIds } from "@/lib/test-ids";
import { usePersonalPlan } from "../hooks/usePersonalPlan";
import type { PlanTarget } from "../hooks/usePlanActions";
import {
	firstOpenTarget,
	formatPlanTarget,
	plannableYears,
} from "../planPlacement";
import { findPlannedCourse } from "../planTimeline";
import type { PlannedPlace } from "../planTimeline";
import { announcePlaced, announceRemoved } from "../planToasts";
import { AddToPlanDialog } from "./AddToPlanDialog";

export interface PlanCandidate {
	courseId: string;
	title: string;
	facultyName: string | null;
	specialities: readonly CourseOfferingSpecialityInline[];
	offerings: readonly CourseOffering[];
}

export function AddToPlanButton({
	course,
}: Readonly<{ course: PlanCandidate }>) {
	const { enabled, isReady } = useFeatureFlagState("fe_personal_plan");
	const { isStudent, personalPlanAvailable } = useAuth();

	if (!isReady || !enabled || !isStudent || !personalPlanAvailable) {
		return null;
	}
	return <PlanCourseAction course={course} />;
}

function PlanCourseAction({ course }: Readonly<{ course: PlanCandidate }>) {
	const plan = usePersonalPlan({ enabled: true });
	const navigate = useNavigate();
	const [dialogSlot, setDialogSlot] = useState<PlanSlot | null>(null);

	if (plan.isLoading) {
		return null;
	}

	const place = findPlannedCourse(plan.years, course.courseId);
	const next = firstOpenTarget(plannableYears(plan.years, course.offerings));
	const openPlan = () => void navigate({ to: "/plan" });
	const openDialog = (slot: PlanSlot) => setDialogSlot(slot);

	const addTo = (target: PlanTarget) =>
		plan.actions.add(target, course.courseId, "MAIN", () =>
			announcePlaced(target, false, openPlan),
		);
	const remove = () => plan.actions.remove(course.courseId, announceRemoved);

	return (
		<>
			{place ? (
				<InPlanControl
					place={place}
					disabled={plan.actions.isSaving}
					onChange={() => openDialog(place.slot)}
					onRemove={remove}
				/>
			) : next ? (
				<QuickAddControl
					target={next}
					disabled={plan.actions.isSaving}
					onAdd={() => addTo(next)}
					onPickOther={() => openDialog("MAIN")}
					onPickBackup={() => openDialog("BACKUP")}
				/>
			) : (
				<Button
					onClick={() => openDialog("MAIN")}
					data-testid={testIds.personalPlan.addToPlanButton}
				>
					<CalendarPlus aria-hidden />
					Додати в ІНП
				</Button>
			)}
			<AddToPlanDialog
				open={dialogSlot !== null}
				onOpenChange={(open) => {
					if (!open) {
						setDialogSlot(null);
					}
				}}
				course={course}
				place={place}
				initialSlot={dialogSlot ?? undefined}
			/>
		</>
	);
}

function MenuTrigger({
	label,
	className,
	disabled,
}: Readonly<{ label: string; className: string; disabled?: boolean }>) {
	return (
		<DropdownMenuTrigger asChild>
			<Button
				aria-label={label}
				disabled={disabled}
				className={className}
				data-testid={testIds.personalPlan.planMenuTrigger}
			>
				<ChevronDown aria-hidden />
			</Button>
		</DropdownMenuTrigger>
	);
}

function OpenPlanItem() {
	return (
		<DropdownMenuItem asChild>
			<Link to="/plan">Відкрити ІНП</Link>
		</DropdownMenuItem>
	);
}

function QuickAddControl({
	target,
	disabled,
	onAdd,
	onPickOther,
	onPickBackup,
}: Readonly<{
	target: PlanTarget;
	disabled: boolean;
	onAdd: () => void;
	onPickOther: () => void;
	onPickBackup: () => void;
}>) {
	return (
		<DropdownMenu>
			<div className="inline-flex">
				<Button
					onClick={onAdd}
					disabled={disabled}
					className="rounded-r-none"
					data-testid={testIds.personalPlan.addToPlanButton}
				>
					<Plus aria-hidden />
					Додати в {formatPlanTarget(target)}
				</Button>
				<MenuTrigger
					label="Інші варіанти додавання в ІНП"
					disabled={disabled}
					className="rounded-l-none border-l border-primary-foreground/25 px-2.5"
				/>
			</div>
			<DropdownMenuContent align="start">
				<DropdownMenuItem onSelect={onPickOther}>
					Інший семестр…
				</DropdownMenuItem>
				<DropdownMenuItem onSelect={onPickBackup}>
					Додати як запасну…
				</DropdownMenuItem>
				<DropdownMenuSeparator />
				<OpenPlanItem />
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

const SOFT_BUTTON =
	"bg-primary/10 text-primary shadow-none hover:bg-primary/15 dark:bg-primary/20 dark:hover:bg-primary/25";

function InPlanControl({
	place,
	disabled,
	onChange,
	onRemove,
}: Readonly<{
	place: PlannedPlace;
	disabled: boolean;
	onChange: () => void;
	onRemove: () => void;
}>) {
	const label = `У ІНП: ${formatPlanTarget(place.target)}${place.slot === "BACKUP" ? ", запасна" : ""}`;
	const summary = (
		<Button
			asChild
			className={place.locked ? SOFT_BUTTON : `${SOFT_BUTTON} rounded-r-none`}
			data-testid={testIds.personalPlan.inPlanButton}
		>
			<Link to="/plan">
				<Check aria-hidden />
				{label}
			</Link>
		</Button>
	);

	if (place.locked) {
		return summary;
	}
	return (
		<DropdownMenu>
			<div className="inline-flex">
				{summary}
				<MenuTrigger
					label="Змінити в ІНП"
					disabled={disabled}
					className={`${SOFT_BUTTON} rounded-l-none border-l border-primary/20 px-2.5`}
				/>
			</div>
			<DropdownMenuContent align="start">
				<DropdownMenuItem onSelect={onChange}>Змінити…</DropdownMenuItem>
				<OpenPlanItem />
				<DropdownMenuSeparator />
				<DropdownMenuItem variant="destructive" onSelect={onRemove}>
					Прибрати з ІНП
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
