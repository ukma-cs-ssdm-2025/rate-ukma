import { toast } from "sonner";

import type { PlanTarget } from "./hooks/usePlanActions";
import { formatPlanTarget } from "./planPlacement";

export function announcePlaced(
	target: PlanTarget,
	moved: boolean,
	openPlan: () => void,
): void {
	toast.success(
		`${moved ? "Перенесено" : "Додано"} в ІНП: ${formatPlanTarget(target)}`,
		{ action: { label: "Відкрити ІНП", onClick: openPlan } },
	);
}

export function announceRemoved(): void {
	toast.success("Прибрано з ІНП");
}
