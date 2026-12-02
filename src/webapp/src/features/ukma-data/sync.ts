import * as z from "zod";

import { SyncChangeStateEnum, SyncSourceEnum } from "@/lib/api/generated";
import type {
	SyncChangeGroupEnum as Group,
	SyncChangeStateEnum as State,
	SyncRunStatusEnum as RunStatus,
} from "@/lib/api/generated";
import {
	FIELD_LABELS,
	GROUP_LABELS,
	KIND_LABELS,
	STATE_LABELS,
} from "./syncLabels";
import type { SyncKind } from "./syncLabels";

export const SYNC_SOURCES = Object.values(SyncSourceEnum);
export const SYNC_STATES = Object.values(SyncChangeStateEnum);
export const ALL = "all";

export const isSyncKind = (kind: string): kind is SyncKind =>
	kind in KIND_LABELS;

const isState = (state: string): state is State => state in STATE_LABELS;

const isGroup = (group: string): group is Group => group in GROUP_LABELS;

export const kindLabel = (kind: string): string =>
	isSyncKind(kind) ? KIND_LABELS[kind] : fieldLabel(kind);

export const fieldLabel = (key: string): string => FIELD_LABELS.get(key) ?? key;

export const stateLabel = (state: string): string =>
	isState(state) ? STATE_LABELS[state] : state;

export function runStatusVariant(
	status: RunStatus,
): "success" | "soft-destructive" | "outline" {
	if (status === "succeeded") {
		return "success";
	}
	if (status === "failed") {
		return "soft-destructive";
	}
	return "outline";
}

const stateCounts = z.record(z.string(), z.number());
const runCounts = z.record(z.string(), z.unknown());

export function countsSummary(counts: unknown): string[] {
	const parsed = runCounts.safeParse(counts);
	if (!parsed.success) {
		return [];
	}
	return Object.entries(parsed.data).flatMap(([key, value]) => {
		if (key === "skipped") {
			return [];
		}
		const label = isGroup(key) ? GROUP_LABELS[key] : kindLabel(key);
		if (typeof value === "number") {
			return [`${label}: ${value}`];
		}
		const states = stateCounts.safeParse(value);
		return states.success
			? Object.entries(states.data).map(
					([state, count]) =>
						`${label}, ${stateLabel(state).toLowerCase()}: ${count}`,
				)
			: [];
	});
}
