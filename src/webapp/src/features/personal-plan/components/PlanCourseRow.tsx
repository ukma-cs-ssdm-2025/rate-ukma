import type { ReactNode } from "react";

import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, X } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { testIds } from "@/lib/test-ids";
import { cn } from "@/lib/utils";
import { PLAN_KIND_STYLES } from "../planFormatting";
import type { PlanCourse } from "@/lib/api/generated";
import { parseCredits } from "../planOffering";
import { PlanLoad } from "./PlanLoad";

function CourseLoad({
	course,
	muted = false,
}: Readonly<{ course: PlanCourse; muted?: boolean }>) {
	return (
		<PlanLoad
			credits={parseCredits(course.credits)}
			weeklyHours={course.weekly_hours ?? null}
			muted={muted}
		/>
	);
}

function RowAction({
	label,
	onClick,
	className,
	children,
}: Readonly<{
	label: string;
	onClick: () => void;
	className?: string;
	children: ReactNode;
}>) {
	return (
		<Button
			variant="ghost"
			size="icon-sm"
			aria-label={label}
			title={label}
			onClick={onClick}
			className={cn("size-7 text-muted-foreground", className)}
		>
			{children}
		</Button>
	);
}

function KindLabel({ course }: Readonly<{ course: PlanCourse }>) {
	const style = PLAN_KIND_STYLES[course.type_kind ?? "ELECTIVE"];
	return <span className="sr-only">{style.groupLabel}: </span>;
}

interface PlanCourseRowProps {
	readonly course: PlanCourse;
	readonly onDemote?: () => void;
	readonly onRemove?: () => void;
}

export function PlanCourseRow({
	course,
	onDemote,
	onRemove,
}: PlanCourseRowProps) {
	return (
		<div
			className="flex min-h-11 items-center gap-2.5 rounded-lg bg-muted/60 py-1.5 pr-2 pl-4"
			data-testid={testIds.personalPlan.courseRow}
		>
			<KindLabel course={course} />
			<Link
				to="/courses/$courseId"
				params={{ courseId: course.course_id ?? "" }}
				className="min-w-0 grow text-sm leading-snug font-medium hover:text-primary"
			>
				{course.title}
			</Link>
			<CourseLoad course={course} />
			{onDemote ? (
				<RowAction
					label={`Зробити запасною: ${course.title}`}
					onClick={onDemote}
				>
					<ArrowDown className="size-3.5" />
				</RowAction>
			) : null}
			{onRemove ? (
				<RowAction label={`Прибрати ${course.title}`} onClick={onRemove}>
					<X className="size-3.5" />
				</RowAction>
			) : null}
		</div>
	);
}

interface PlanBackupRowProps {
	readonly course: PlanCourse;
	readonly onPromote?: () => void;
	readonly onRemove?: () => void;
}

export function PlanBackupRow({
	course,
	onPromote,
	onRemove,
}: PlanBackupRowProps) {
	return (
		<div
			className="flex min-h-11 items-center gap-2.5 rounded-lg border border-dashed bg-background py-1.5 pr-2 pl-4"
			data-testid={testIds.personalPlan.backupRow}
		>
			<KindLabel course={course} />
			<span className="min-w-0 grow text-sm leading-snug font-medium text-muted-foreground">
				{course.title}
			</span>
			<CourseLoad course={course} muted />
			{onPromote ? (
				<RowAction
					label={`Зробити основною: ${course.title}`}
					onClick={onPromote}
					className="text-primary"
				>
					<ArrowUp className="size-3.5" />
				</RowAction>
			) : null}
			{onRemove ? (
				<RowAction label={`Прибрати ${course.title}`} onClick={onRemove}>
					<X className="size-3.5" />
				</RowAction>
			) : null}
		</div>
	);
}
