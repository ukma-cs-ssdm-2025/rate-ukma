import { Eye } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/Button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/ToggleGroup";
import { testIds } from "@/lib/test-ids";

type PlanView = "main" | "backups";

interface PlanHeaderProps {
	readonly showBackups: boolean;
	readonly backupCount: number;
	readonly onShowBackupsChange?: (showBackups: boolean) => void;
	readonly hiddenWarningCount?: number;
	readonly onRestoreWarnings?: () => void;
}

export function PlanHeader({
	showBackups,
	backupCount,
	onShowBackupsChange,
	hiddenWarningCount = 0,
	onRestoreWarnings,
}: PlanHeaderProps) {
	return (
		<PageHeader
			title="Мій ІНП"
			description="Пройдені дисципліни та вибір на наступні роки"
			actions={
				onShowBackupsChange ? (
					<div className="flex flex-wrap items-center gap-2">
						{onRestoreWarnings && hiddenWarningCount > 0 ? (
							<Button
								variant="ghost"
								size="sm"
								className="text-muted-foreground"
								onClick={onRestoreWarnings}
								data-testid={testIds.personalPlan.restoreWarnings}
							>
								<Eye aria-hidden />
								Показати приховані попередження
								<span className="text-xs tabular-nums">
									{hiddenWarningCount}
								</span>
							</Button>
						) : null}
						<ToggleGroup
							type="single"
							variant="outline"
							size="sm"
							aria-label="Відображення"
							value={showBackups ? "backups" : "main"}
							onValueChange={(value: PlanView | "") => {
								if (value) {
									onShowBackupsChange(value === "backups");
								}
							}}
							data-testid={testIds.personalPlan.viewToggle}
						>
							<ToggleGroupItem value="main">Основні</ToggleGroupItem>
							<ToggleGroupItem value="backups">
								З запасними
								<span className="text-xs text-muted-foreground tabular-nums">
									{backupCount}
								</span>
							</ToggleGroupItem>
						</ToggleGroup>
					</div>
				) : undefined
			}
		/>
	);
}
