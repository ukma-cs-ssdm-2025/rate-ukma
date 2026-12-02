import { useState } from "react";

import { localStorageAdapter } from "@/lib/storage";
import type { PlanYear } from "@/lib/api/generated";
import { checkYearCredits, yearCredits } from "../planRules";

function storageKey(userId: number | undefined): string {
	return `personal-plan:dismissed-year-credit-warnings:${userId ?? "anonymous"}`;
}

function readDismissed(key: string): string[] {
	const stored = localStorageAdapter.getItem<unknown>(key);
	return Array.isArray(stored)
		? stored.filter((item): item is string => typeof item === "string")
		: [];
}

export function yearWarningKey(year: PlanYear): string | null {
	if (year.year_status === "done") {
		return null;
	}
	const check = checkYearCredits(yearCredits(year));
	return check === "within" ? null : `${year.study_year ?? 0}:${check}`;
}

export function useDismissedYearWarnings(
	userId: number | undefined,
	years: readonly PlanYear[],
) {
	const key = storageKey(userId);
	const [stored, setStored] = useState(() => ({
		key,
		dismissed: readDismissed(key),
	}));
	if (stored.key !== key) {
		setStored({ key, dismissed: readDismissed(key) });
	}
	const { dismissed } = stored;

	const save = (next: string[]) => {
		localStorageAdapter.setItem(key, next);
		setStored({ key, dismissed: next });
	};

	const isDismissed = (year: PlanYear) => {
		const warning = yearWarningKey(year);
		return warning !== null && dismissed.includes(warning);
	};

	const dismiss = (year: PlanYear) => {
		const warning = yearWarningKey(year);
		if (warning !== null && !dismissed.includes(warning)) {
			save([...dismissed, warning]);
		}
	};

	return {
		isDismissed,
		dismiss,
		hiddenCount: years.filter(isDismissed).length,
		restore: () => save([]),
	};
}
