import { describe, expect, it } from "vitest";

import type { SyncJournalEntry } from "@/lib/api/generated";
import { journalItems } from "./journalBatches";

const BATCH = "00000000-0000-4000-8000-000000000001";

const part = (
	id: number,
	applied: number,
	remaining: number,
	batchKey: string | null = BATCH,
): SyncJournalEntry => ({
	id,
	kind: "apply",
	who: "admin",
	when: `2030-09-10T12:0${id}:00Z`,
	counts: { applied, remaining, skipped: 0 },
	outcome: "applied",
	error: "",
	approval_id: id,
	run_id: 7,
	reverts_id: null,
	group: "change",
	batch_key: batchKey,
	revertible: true,
	revert_reason: "",
	reverted: false,
});

describe("journalItems", () => {
	it("reads the parts of one apply as one line with the total", () => {
		// Arrange
		const entries = [part(3, 813, 0), part(2, 5000, 813), part(1, 5000, 5813)];

		// Act
		const [item, ...rest] = journalItems(entries);

		// Assert
		expect(rest).toEqual([]);
		expect(item?.kind).toBe("batch");
		if (item?.kind === "batch") {
			expect(item.head.counts.applied).toBe(10_813);
			expect(item.head.counts.remaining).toBe(0);
			expect(item.head.revertible).toBe(false);
			expect(item.parts.map((entry) => entry.id)).toEqual([3, 2, 1]);
		}
	});

	it("adds up the enrollments every part dropped", () => {
		// Arrange
		const entries = [
			{ ...part(2, 3, 0), counts: { applied: 3, enrollments_dropped: 0 } },
			{
				...part(1, 5000, 3),
				counts: { applied: 5000, enrollments_dropped: 40 },
			},
		];

		// Act
		const [item] = journalItems(entries);

		// Assert
		expect(item?.kind).toBe("batch");
		if (item?.kind === "batch") {
			expect(item.head.counts.enrollments_dropped).toBe(40);
		}
	});

	it("keeps an apply of its own apart from a stopped one before it", () => {
		// Arrange
		const entries = [
			part(2, 10, 0, "00000000-0000-4000-8000-000000000002"),
			part(1, 5000, 1000),
		];

		// Act
		const items = journalItems(entries);

		// Assert
		expect(items.map((item) => item.kind)).toEqual(["one", "one"]);
	});

	it("keeps a refused part apart from the applied ones", () => {
		// Arrange
		const entries = [
			{ ...part(2, 0, 813), outcome: "refused" } satisfies SyncJournalEntry,
			part(1, 5000, 813),
		];

		// Act
		const items = journalItems(entries);

		// Assert
		expect(items.map((item) => item.kind)).toEqual(["one", "one"]);
	});
});
