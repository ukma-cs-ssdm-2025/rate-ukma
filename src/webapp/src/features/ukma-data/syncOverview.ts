import type {
	SyncApprovalDetail,
	SyncChangeGroupEnum,
	SyncSummary,
} from "@/lib/api/generated";
import { isSyncKind } from "./sync";
import { formatCount } from "./syncFormat";
import { KIND_TAB_LABELS } from "./syncLabels";
import { skipReasonLabel } from "./syncReasons";
import type { TermName } from "./syncTerms";

export const GROUP_ORDER = [
	"new",
	"link",
	"change",
	"mapping",
	"removed",
] as const satisfies readonly SyncChangeGroupEnum[];

export function kindParts(kinds: Readonly<Record<string, number>>): string {
	const parts = new Map<string, number>();
	for (const [kind, count] of Object.entries(kinds)) {
		const label = isSyncKind(kind) ? KIND_TAB_LABELS[kind].toLowerCase() : kind;
		parts.set(label, (parts.get(label) ?? 0) + count);
	}
	return [...parts.entries()]
		.filter(([, count]) => count > 0)
		.sort((left, right) => right[1] - left[1])
		.map(([label, count]) => `${label} ${formatCount(count)}`)
		.join(", ");
}

export interface SkippedReason {
	label: string;
	count: number;
}

export function skippedReasons(summary: SyncSummary): SkippedReason[] {
	return Object.entries(summary.not_proposed)
		.filter(([, value]) => value.count > 0)
		.map(([reason, value]) => ({
			label: skipReasonLabel(reason),
			count: value.count,
		}))
		.sort((left, right) => right.count - left.count);
}

export function approvalTerm(approval: SyncApprovalDetail): TermName | null {
	if (approval.outcome !== "applied") {
		return null;
	}
	if (approval.action === "revert") {
		return "reverted";
	}
	return approval.action === "reject" ? "rejected" : "applied";
}
