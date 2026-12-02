import { cn } from "@/lib/utils";
import { formatPlanCredits } from "../planFormatting";

interface PlanLoadProps {
	readonly credits: number | null;
	readonly weeklyHours?: number | null;
	readonly muted?: boolean;
	readonly className?: string;
}

export function PlanLoad({
	credits,
	weeklyHours,
	muted = false,
	className,
}: PlanLoadProps) {
	return (
		<span
			className={cn(
				"whitespace-nowrap text-sm text-muted-foreground tabular-nums",
				className,
			)}
		>
			{weeklyHours === undefined ? null : `${weeklyHours ?? "—"} год / `}
			<strong
				className={cn(
					"font-semibold",
					muted ? "text-muted-foreground" : "text-foreground",
				)}
			>
				{formatPlanCredits(credits)} кред.
			</strong>
		</span>
	);
}
