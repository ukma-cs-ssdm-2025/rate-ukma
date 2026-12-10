import type { SyncJournalEntry } from "@/lib/api/generated";

export type JournalItem =
	| { kind: "one"; entry: SyncJournalEntry }
	| {
			kind: "batch";
			head: SyncJournalEntry;
			parts: readonly SyncJournalEntry[];
	  };

function continues(newer: SyncJournalEntry, older: SyncJournalEntry): boolean {
	return (
		newer.batch_key !== null &&
		newer.batch_key === older.batch_key &&
		newer.outcome === "applied" &&
		older.outcome === "applied"
	);
}

const sum = (
	parts: readonly SyncJournalEntry[],
	key: "applied" | "skipped" | "enrollments_dropped",
): number => parts.reduce((total, part) => total + (part.counts[key] ?? 0), 0);

function batchHead(parts: readonly SyncJournalEntry[]): SyncJournalEntry {
	const [last] = parts;
	if (last === undefined) {
		throw new Error("A batch has at least one part");
	}
	return {
		...last,
		counts: {
			...last.counts,
			applied: sum(parts, "applied"),
			skipped: sum(parts, "skipped"),
			enrollments_dropped: sum(parts, "enrollments_dropped"),
		},
		revertible: false,
		revert_reason: "",
		reverted: parts.every((part) => part.reverted),
	};
}

export function journalItems(
	entries: readonly SyncJournalEntry[],
): JournalItem[] {
	const items: JournalItem[] = [];
	let parts: SyncJournalEntry[] = [];
	const flush = () => {
		const [first] = parts;
		if (parts.length === 1 && first !== undefined) {
			items.push({ kind: "one", entry: first });
		} else if (parts.length > 1) {
			items.push({ kind: "batch", head: batchHead(parts), parts });
		}
		parts = [];
	};
	for (const entry of entries) {
		const newer = parts.at(-1);
		if (newer !== undefined && !continues(newer, entry)) {
			flush();
		}
		parts.push(entry);
	}
	flush();
	return items;
}
