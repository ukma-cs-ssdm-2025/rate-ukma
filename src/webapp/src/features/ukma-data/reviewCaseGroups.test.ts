import { describe, expect, it } from "vitest";

import type { UkmaDataReviewCase } from "@/lib/api/generated";
import { groupCases } from "./reviewCases";
import type { StudentSummary } from "./studentCase";

const reviewCase = (
	id: string,
	kind: UkmaDataReviewCase["kind"] = "student_match",
): UkmaDataReviewCase => ({
	id,
	kind,
	subject_id: "s-1",
	candidates: { studentIds: ["s-2"] },
	safe_answer: null,
	status: "open",
	run_id: "r-1",
	decision_id: null,
	opened_at: "2030-09-01T08:00:00Z",
	change_no: 1,
});

const summary = (verdict: StudentSummary["verdict"]): StudentSummary => ({
	verdict,
	title: "Тестова назва",
	detail: "Тестова програма",
});

describe("groupCases", () => {
	it("groups student cases by verdict and other cases by kind, first case first", () => {
		const groups = groupCases(
			[
				reviewCase("rc-1"),
				reviewCase("rc-2", "course_match"),
				reviewCase("rc-3"),
				reviewCase("rc-4"),
				reviewCase("rc-5"),
			],
			new Map([
				["rc-1", summary("surname")],
				["rc-3", summary("other_name")],
				["rc-4", summary("surname")],
			]),
		);

		expect(
			groups.map((group) => [
				group.label,
				group.verdict,
				group.items.map((item) => item.reviewCase.id),
			]),
		).toEqual([
			["Інше лише прізвище", "surname", ["rc-1", "rc-4"]],
			["Дисципліни", null, ["rc-2"]],
			["Інше ім'я чи по батькові", "other_name", ["rc-3"]],
			["Студенти", null, ["rc-5"]],
		]);
	});
});
