import type { SyncJournalEntry, UkmaDataReviewCase } from "@/lib/api/generated";
import { CASES } from "./reviewCases";
import { countWith } from "./syncFormat";
import { apiFailure } from "./ukmaDataErrors";

const FALLBACK = "Не вдалося виконати дію. Спробуйте ще.";

export const DECIDE_LABEL = "Це та сама людина";

export const DECISION_FAILED_TEXT =
	"UKMA Data не відповіла, тож рішення могло й не записатися. Перевірте, перш ніж повторювати.";

export function caseActionError(error: unknown): string {
	const failure = apiFailure(error);
	if (failure === null) {
		return FALLBACK;
	}
	if (failure.status === undefined || failure.status >= 500) {
		return DECISION_FAILED_TEXT;
	}
	return failure.detail ?? FALLBACK;
}

interface Confirm {
	title: string;
	description: string;
}

export const mergeLabel = (into: string): string => `Об'єднати з ${into}`;

export const ONLY_IN_SERVICE =
	"Це рішення поки можна прийняти лише в самій UKMA Data: вона ще не дає зробити це звідси.";

export function decideConfirm(reviewCase: UkmaDataReviewCase): Confirm {
	return {
		title: "Це та сама людина?",
		description: `Справу ${reviewCase.id} буде закрито: запис і студент вважатимуться однією людиною. Це змінює спільні дані САЗ.`,
	};
}

export function mergeConfirm(subject: string, into: string): Confirm {
	return {
		title: `Об'єднати ${subject} з ${into}?`,
		description: `Семестри ${subject} перейдуть до ${into}, і САЗ показуватиме їх як одну дисципліну. Це змінює спільні дані САЗ.`,
	};
}

export const unmergeCourseId = (entry: SyncJournalEntry): string | null =>
	doneTarget(entry, "merge_course");

const doneTarget = (
	entry: SyncJournalEntry,
	action: "merge_course" | "unmerge_course",
): string | null =>
	entry.kind === "decision" &&
	entry.counts.action === action &&
	entry.outcome === "done"
		? (entry.counts.target_id ?? null)
		: null;

export function undoneMergeIds(
	entries: readonly SyncJournalEntry[],
): ReadonlySet<number> {
	const unmergedLater = new Set<string>();
	const undone = new Set<number>();
	for (const entry of entries) {
		const unmerged = doneTarget(entry, "unmerge_course");
		if (unmerged !== null) {
			unmergedLater.add(unmerged);
		}
		const merged = doneTarget(entry, "merge_course");
		if (merged !== null && unmergedLater.delete(merged)) {
			undone.add(entry.id);
		}
	}
	return undone;
}

export function unmergeConfirm(target: string): Confirm {
	return {
		title: `Роз'єднати ${target}?`,
		description: `${target} знову стане окремою дисципліною зі своїми семестрами. Це змінює спільні дані САЗ.`,
	};
}

export const groupDecideLabel = (count: number): string =>
	count === 1 ? DECIDE_LABEL : `Закрити всі ${count}: це ті самі люди`;

export function groupDecideConfirm(titles: readonly string[]): Confirm {
	return {
		title:
			titles.length === 1
				? "Це та сама людина?"
				: `Закрити ${countWith(titles.length, CASES)} як «та сама людина»?`,
		description: `${titles.join("; ")}. Кожен новий запис лишиться в студента, до якого його приєднано. Це змінює спільні дані САЗ.`,
	};
}

export function groupResultText(
	done: number,
	total: number,
	failure: string | null,
): string {
	const closed = `Закрито ${done} з ${total}.`;
	return failure === null ? closed : `${closed} ${failure}`;
}
