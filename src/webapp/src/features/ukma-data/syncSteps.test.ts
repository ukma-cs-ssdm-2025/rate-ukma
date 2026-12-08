import { describe, expect, it } from "vitest";

import { emptySummary, summary } from "./components/dataTestData";
import { previewFixture } from "./components/syncActionsTestData";
import { decisionCounts } from "./components/syncActionsTestData";
import { formatCount } from "./syncFormat";
import { inboxSteps, previewLines } from "./syncSteps";

describe("inboxSteps", () => {
	it("puts changes no student sees into their own step", () => {
		// Arrange
		const withQuiet = {
			...summary,
			steps: [
				...summary.steps,
				{ ...summary.steps[2]!, step: "quiet_changes", count: 2954, rated: 0 },
			],
		};

		// Act
		const steps = inboxSteps(withQuiet);

		// Assert
		expect(steps.map((item) => item.step)).toContain("changes_quiet");
		expect(steps.find((item) => item.step === "changes_quiet")?.count).toBe(
			2954,
		);
	});

	it("says rated links wait because of their ratings", () => {
		// Arrange
		const rated = {
			...summary,
			steps: summary.steps.map((item) =>
				item.step === "exact_links" ? { ...item, rated: item.count } : item,
			),
		};

		// Act
		const links = inboxSteps(rated).find((item) => item.step === "links");

		// Assert
		expect(links?.text).toContain(
			"Чекають на вас, бо на всіх цих сторінках є оцінки.",
		);
	});

	it("says how many questions have ratings", () => {
		// Arrange & Act
		const questions = inboxSteps(summary).find(
			(item) => item.step === "questions",
		);

		// Assert
		expect(questions?.text).toBe("3 з оцінками, 15 без оцінок.");
	});

	it("hides steps with nothing waiting", () => {
		expect(inboxSteps(emptySummary)).toEqual([]);
	});
});

describe("previewLines", () => {
	it("says what applies and why the rest waits", () => {
		// Arrange
		const preview = previewFixture({
			counts: decisionCounts({ applied: 503, waiting: 360, total: 863 }),
			waiting_reasons: [
				{ code: "waiting_on", text: "чекає на інші зміни", count: 360 },
			],
		});

		// Act
		const lines = previewLines(preview);

		// Assert
		expect(lines.main).toBe("Застосується 503 зміни.");
		expect(lines.notes).toEqual([
			"360 чекають на інші зміни, яких ще немає на сайті. Застосуйте спершу кроки вище.",
		]);
	});

	it("names what the 5 000 cap leaves for later", () => {
		// Arrange
		const preview = previewFixture({
			counts: decisionCounts({ applied: 5000, total: 5000, remaining: 24_457 }),
		});

		// Act
		const lines = previewLines(preview);

		// Assert
		expect(lines.main).toBe(`Застосується ${formatCount(5000)} змін.`);
		expect(lines.notes).toEqual([
			`Ще ${formatCount(24_457)} піде наступними частинами по 5 000, сайт зробить це сам.`,
		]);
	});
});
