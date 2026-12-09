import { QueryClient } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getStudentsMePlanRetrieveQueryKey } from "@/lib/api/generated";
import type { PlanYear } from "@/lib/api/generated";
import { testIds } from "@/lib/test-ids";
import { fakeApi, never } from "@/test-utils/api";
import { renderWithProviders, screen } from "@/test-utils/render";
import { AddToPlanButton } from "./AddToPlanButton";
import type { PlanCandidate } from "./AddToPlanButton";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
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

const PLAN_URL = "/api/v1/students/me/plan/";
const COURSE_URL = "/api/v1/students/me/plan/courses/game-theory/";

function servePlan(years: PlanYear[]) {
	let current = years;
	const plan = () => ({ plan_years: current, current_year_start: 2026 });
	fetcherMock.mockImplementation(
		fakeApi({
			[`GET ${PLAN_URL}`]: plan,
			[`PUT ${COURSE_URL}`]: () => {
				current = [yearWith("main")];
				return plan();
			},
			[`DELETE ${COURSE_URL}`]: () => {
				current = [yearWith("none")];
				return undefined;
			},
		}),
	);
}

function render(
	options: {
		isStudent?: boolean;
		flagOn?: boolean;
		queryClient?: QueryClient;
	} = {},
) {
	return renderWithProviders(<AddToPlanButton course={COURSE} />, {
		auth: { isStudent: options.isStudent ?? true },
		flags: { fe_personal_plan: options.flagOn ?? true },
		queryClient: options.queryClient,
	});
}

function withLoadedPlan(): QueryClient {
	const queryClient = new QueryClient();
	queryClient.setQueryData(getStudentsMePlanRetrieveQueryKey(), {
		plan_years: [yearWith("none")],
		current_year_start: 2026,
	});
	return queryClient;
}

beforeEach(() => {
	fetcherMock.mockReset();
	servePlan([]);
});

describe("AddToPlanButton (US-5.1)", () => {
	it("adds the course to the first open semester in one click", async () => {
		servePlan([yearWith("none")]);
		render();

		const button = await screen.findByTestId(
			testIds.personalPlan.addToPlanButton,
		);
		expect(button.textContent).toBe("Додати в 3 курс, осінь");

		await userEvent.click(button);

		expect(
			(await screen.findByTestId(testIds.personalPlan.inPlanButton))
				.textContent,
		).toBe("У ІНП: 3 курс, осінь");
		expect(fetcherMock).toHaveBeenCalledWith(
			expect.objectContaining({
				url: COURSE_URL,
				method: "PUT",
				data: { study_year: 3, semester_term: "FALL", slot: "MAIN" },
			}),
		);
	});

	it("says the course is in the plan, with its year and semester, instead of offering to add it again", async () => {
		servePlan([yearWith("main")]);

		render();

		expect(
			(await screen.findByTestId(testIds.personalPlan.inPlanButton))
				.textContent,
		).toBe("У ІНП: 3 курс, осінь");
		expect(
			screen.queryByTestId(testIds.personalPlan.addToPlanButton),
		).toBeNull();
	});

	it("labels a backup pick as backup", async () => {
		servePlan([yearWith("backup")]);

		render();

		expect(
			(await screen.findByTestId(testIds.personalPlan.inPlanButton))
				.textContent,
		).toBe("У ІНП: 3 курс, осінь, запасна");
	});

	it("removes the course from the plan through its menu", async () => {
		servePlan([yearWith("main")]);
		render();

		await userEvent.click(
			await screen.findByTestId(testIds.personalPlan.planMenuTrigger),
		);
		await userEvent.click(
			await screen.findByRole("menuitem", { name: "Прибрати з ІНП" }),
		);

		expect(
			await screen.findByTestId(testIds.personalPlan.addToPlanButton),
		).toBeInTheDocument();
	});

	it("does not let the student change a mandatory course", async () => {
		servePlan([yearWith("main", true)]);

		render();

		expect(
			await screen.findByTestId(testIds.personalPlan.inPlanButton),
		).toBeTruthy();
		expect(
			screen.queryByTestId(testIds.personalPlan.planMenuTrigger),
		).toBeNull();
	});

	it("shows nothing for a user who is not a student", () => {
		const { container } = render({
			isStudent: false,
			queryClient: withLoadedPlan(),
		});

		expect(container.innerHTML).toBe("");
	});

	it("shows nothing while the feature flag is off", () => {
		const { container } = render({
			flagOn: false,
			queryClient: withLoadedPlan(),
		});

		expect(container.innerHTML).toBe("");
	});

	it("waits for the plan so a planned course never offers to add itself", () => {
		fetcherMock.mockImplementation(fakeApi({ [`GET ${PLAN_URL}`]: never }));

		const { container } = render();

		expect(container.innerHTML).toBe("");
	});
});
