import { describe, expect, it } from "vitest";

import { approval, rejection, summary } from "./components/dataTestData";
import { personName, timeAgo } from "./syncFormat";
import { approvalTerm, kindParts, skippedReasons } from "./syncOverview";

const NOW = Date.parse("2030-09-10T12:00:00Z");

describe("kindParts", () => {
	it("names each kind in plain words, largest first", () => {
		expect(kindParts({ new_course: 40, new_offering: 772 })).toBe(
			"семестри дисциплін 772, дисципліни 40",
		);
	});
});

describe("skippedReasons", () => {
	it("lists why rows were not proposed, largest first", () => {
		expect(skippedReasons(summary)).toEqual([
			{ label: "Немає семестру", count: 5 },
			{ label: "Нуль кредитів", count: 2 },
		]);
	});
});

describe("approval words", () => {
	it("calls an apply «застосовано» and a reject «відхилено»", () => {
		expect(approvalTerm(approval)).toBe("applied");
		expect(approvalTerm(rejection)).toBe("rejected");
		expect(approvalTerm({ ...approval, outcome: "refused" })).toBeNull();
	});

	it("calls a revert «відкочено»", () => {
		expect(approvalTerm({ ...approval, action: "revert" })).toBe("reverted");
	});

	it("names a person by the email's local part, or says automatic", () => {
		expect(personName("o.testenko@ukma.edu.ua")).toBe("o.testenko");
		expect(personName(null)).toBe("автоматично");
	});
});

describe("timeAgo", () => {
	it.each([
		["2030-09-10T11:59:40Z", "щойно"],
		["2030-09-10T11:20:00Z", "40 хв тому"],
		["2030-09-10T09:00:00Z", "3 год тому"],
		["2030-09-07T12:00:00Z", "3 дні тому"],
		["2030-09-15T12:00:00Z", "через 5 днів"],
	])("reads %s as «%s»", (iso, expected) => {
		expect(timeAgo(iso, NOW)).toBe(expected);
	});
});
