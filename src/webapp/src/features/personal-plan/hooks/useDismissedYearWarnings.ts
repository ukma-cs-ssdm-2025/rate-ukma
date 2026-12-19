import { useState } from "react";

import { localStorageAdapter } from "@/lib/storage";
import type { PlanYear } from "@/lib/api/generated";
import type { YearCreditsCheck } from "../planRules";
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

export type YearWarning = Exclude<YearCreditsCheck, "within">;

function yearWarning(year: PlanYear, planCredits: number): YearWarning | null {
	if (year.year_status === "done") {
		return null;
	}
	const check = checkYearCredits(yearCredits(year), planCredits);
	return check === "within" ? null : check;
}

function warningKey(year: PlanYear, warning: YearWarning): string {
	return `${year.study_year ?? 0}:${warning}`;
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

	const planCredits = years.reduce((sum, year) => sum + yearCredits(year), 0);

	const isDismissed = (year: PlanYear) => {
		const warning = yearWarning(year, planCredits);
		return warning !== null && dismissed.includes(warningKey(year, warning));
	};

	const dismiss = (year: PlanYear) => {
		const warning = yearWarning(year, planCredits);
		if (warning === null) {
			return;
		}
		const entry = warningKey(year, warning);
		if (!dismissed.includes(entry)) {
			save([...dismissed, entry]);
		}
	};

	return {
		warningFor: (year: PlanYear) =>
			isDismissed(year) ? null : yearWarning(year, planCredits),
		isDismissed,
		dismiss,
		hiddenCount: years.filter(isDismissed).length,
		restore: () => save([]),
	};
}
