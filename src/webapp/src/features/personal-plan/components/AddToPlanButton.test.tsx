import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PlanYear } from "@/lib/api/generated";
import { testIds } from "@/lib/test-ids";
import { AddToPlanButton } from "./AddToPlanButton";
import type { PlanCandidate } from "./AddToPlanButton";

const state = vi.hoisted(() => ({
	flag: { enabled: true, isReady: true },
	isStudent: true,
	personalPlanAvailable: true,
	years: [] as PlanYear[],
	isLoading: false,
	add: vi.fn(),
	remove: vi.fn(),
}));

vi.mock("@tanstack/react-router", async () => {
	const actual = await vi.importActual("@tanstack/react-router");
	return {
		...actual,
		useNavigate: () => vi.fn(),
		Link: ({
			children,
			className,
			"data-testid": testId,
		}: {
			children: React.ReactNode;
			className?: string;
			"data-testid"?: string;
		}) => (
			<a href="/plan" className={className} data-testid={testId}>
				{children}
			</a>
		),
	};
});
vi.mock("@/lib/feature-flags/useFeatureFlag", () => ({
	useFeatureFlagState: () => state.flag,
}));
vi.mock("@/lib/auth/useAuth", () => ({
	useAuth: () => ({
		isStudent: state.isStudent,
		personalPlanAvailable: state.personalPlanAvailable,
	}),
}));
vi.mock("../hooks/usePersonalPlan", () => ({
	usePersonalPlan: () => ({
		years: state.years,
		isLoading: state.isLoading,
		actions: { add: state.add, remove: state.remove, isSaving: false },
	}),
}));
vi.mock("./AddToPlanDialog", () => ({ AddToPlanDialog: () => null }));

const COURSE: PlanCandidate = {
	courseId: "game-theory",
	title: "Теорія ігор",
	facultyName: "ФІ",
	specialities: [],
	offerings: [],
};

function yearWith(
	slot: "main" | "backup" | "none",
	isMandatory = false,
): PlanYear {
	const entry = {
		course_id: "game-theory",
		title: "Теорія ігор",
		type_kind: "ELECTIVE" as const,
		faculty_name: "ФІ",
		credits: "3.0",
		weekly_hours: 2,
		is_mandatory: isMandatory,
	};
	return {
		study_year: 3,
		academic_year_start: 2027,
		year_status: "planned",
		semesters: [
			{
				semester_term: "FALL",
				main: slot === "main" ? [entry] : [],
				backup: slot === "backup" ? [entry] : [],
				is_graduation_summer: false,
			},
		],
	};
}

beforeEach(() => {
	state.flag = { enabled: true, isReady: true };
	state.isStudent = true;
	state.personalPlanAvailable = true;
	state.years = [];
	state.isLoading = false;
	state.add = vi.fn();
	state.remove = vi.fn();
});

describe("AddToPlanButton (US-5.1)", () => {
	it("is hidden for a master's student, whom the plan does not support", () => {
		state.personalPlanAvailable = false;

		const { container } = render(<AddToPlanButton course={COURSE} />);

		expect(container.innerHTML).toBe("");
	});

	it("adds the course to the first open semester in one click", async () => {
		state.years = [yearWith("none")];
		render(<AddToPlanButton course={COURSE} />);

		const button = screen.getByTestId(testIds.personalPlan.addToPlanButton);
		expect(button.textContent).toBe("Додати в 3 курс, осінь");

		await userEvent.click(button);
		expect(state.add).toHaveBeenCalledWith(
			{ study_year: 3, semester_term: "FALL" },
			"game-theory",
			"MAIN",
			expect.any(Function),
		);
	});

	it("says the course is in the plan, with its year and semester, instead of offering to add it again", () => {
		state.years = [yearWith("main")];

		render(<AddToPlanButton course={COURSE} />);

		expect(
			screen.getByTestId(testIds.personalPlan.inPlanButton).textContent,
		).toBe("У ІНП: 3 курс, осінь");
		expect(
			screen.queryByTestId(testIds.personalPlan.addToPlanButton),
		).toBeNull();
	});

	it("labels a backup pick as backup", () => {
		state.years = [yearWith("backup")];

		render(<AddToPlanButton course={COURSE} />);

		expect(
			screen.getByTestId(testIds.personalPlan.inPlanButton).textContent,
		).toBe("У ІНП: 3 курс, осінь, запасна");
	});

	it("removes the course from the plan through its menu", async () => {
		state.years = [yearWith("main")];
		render(<AddToPlanButton course={COURSE} />);

		await userEvent.click(
			screen.getByTestId(testIds.personalPlan.planMenuTrigger),
		);
		await userEvent.click(
			await screen.findByRole("menuitem", { name: "Прибрати з ІНП" }),
		);

		expect(state.remove).toHaveBeenCalledWith(
			"game-theory",
			expect.any(Function),
		);
	});

	it("does not let the student change a mandatory course", () => {
		state.years = [yearWith("main", true)];

		render(<AddToPlanButton course={COURSE} />);

		expect(screen.getByTestId(testIds.personalPlan.inPlanButton)).toBeTruthy();
		expect(
			screen.queryByTestId(testIds.personalPlan.planMenuTrigger),
		).toBeNull();
	});

	it("shows nothing for a user who is not a student", () => {
		state.isStudent = false;

		const { container } = render(<AddToPlanButton course={COURSE} />);

		expect(container.innerHTML).toBe("");
	});

	it("shows nothing while the feature flag is off", () => {
		state.flag = { enabled: false, isReady: true };

		const { container } = render(<AddToPlanButton course={COURSE} />);

		expect(container.innerHTML).toBe("");
	});

	it("waits for the plan so a planned course never offers to add itself", () => {
		state.isLoading = true;

		const { container } = render(<AddToPlanButton course={COURSE} />);

		expect(container.innerHTML).toBe("");
	});
});
