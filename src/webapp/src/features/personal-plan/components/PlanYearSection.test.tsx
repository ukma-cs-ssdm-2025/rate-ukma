import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { PlanYear, YearStatusEnum } from "@/lib/api/generated";
import { testIds } from "@/lib/test-ids";
import type { PlanActions } from "../hooks/usePlanActions";
import { PlanYearSection } from "./PlanYearSection";

vi.mock("@tanstack/react-router", async () => {
	const actual = await vi.importActual("@tanstack/react-router");
	return {
		...actual,
		Link: ({ children }: { children: React.ReactNode }) => (
			<a href="/">{children}</a>
		),
	};
});

const actions: PlanActions = {
	add: vi.fn(),
	remove: vi.fn(),
	promote: vi.fn(),
	demote: vi.fn(),
	isSaving: false,
};

function yearWith(
	credits: string,
	status: YearStatusEnum = "planned",
): PlanYear {
	return {
		study_year: 3,
		academic_year_start: 2027,
		year_status: status,
		semesters: [
			{
				semester_term: "FALL",
				main: [
					{
						course_id: "course",
						title: "Курс",
						type_kind: "COMPULSORY",
						faculty_name: "ФІ",
						credits,
						weekly_hours: 4,
						is_mandatory: true,
					},
				],
				backup: [],
				is_graduation_summer: false,
			},
		],
	};
}

function renderYear(year: PlanYear, onDismissWarning = vi.fn()) {
	render(
		<PlanYearSection
			year={year}
			open={false}
			onOpenChange={vi.fn()}
			showBackups
			actions={actions}
			onAddCourse={vi.fn()}
			warningDismissed={false}
			onDismissWarning={onDismissWarning}
		/>,
	);
}

describe("PlanYearSection yearly credits (US-6.1)", () => {
	it("shows no warning inside the 58–62 range", () => {
		renderYear(yearWith("60"));

		expect(screen.queryByTestId(testIds.personalPlan.limitWarning)).toBeNull();
	});

	it.each([
		["57.5", "Менше кредитів, ніж рекомендовано"],
		["64", "Більше кредитів, ніж рекомендовано"],
	])("marks %s credits with a warning sign", (credits, title) => {
		renderYear(yearWith(credits));

		expect(
			screen
				.getByTestId(testIds.personalPlan.limitWarning)
				.getAttribute("aria-label"),
		).toBe(title);
	});

	it("explains the warning on click and lets the student dismiss it", async () => {
		const onDismissWarning = vi.fn();
		renderYear(yearWith("50"), onDismissWarning);

		await userEvent.click(
			screen.getByTestId(testIds.personalPlan.limitWarning),
		);
		expect(
			screen.getByText(/За рік рекомендовано набрати від 58 до 62 кредитів/),
		).toBeTruthy();

		await userEvent.click(
			screen.getByRole("button", { name: "Не показувати для цього року" }),
		);
		expect(onDismissWarning).toHaveBeenCalledOnce();
	});

	it("warns that САЗ won't take more courses above 62", async () => {
		renderYear(yearWith("64"));

		await userEvent.click(
			screen.getByTestId(testIds.personalPlan.limitWarning),
		);
		expect(
			screen.getByText(
				/Можливий примусовий дозапис провідним спеціалістом деканату/,
			),
		).toBeTruthy();
	});

	it("does not judge a year that is already done", () => {
		renderYear(yearWith("12", "done"));

		expect(screen.queryByTestId(testIds.personalPlan.limitWarning)).toBeNull();
		expect(screen.queryByText(/норма/)).toBeNull();
	});
});
