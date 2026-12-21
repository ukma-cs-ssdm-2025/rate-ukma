import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { testIds } from "@/lib/test-ids";
import { PersonalPlanPage } from "./PersonalPlanPage";

const state = vi.hoisted(() => ({
	isStudent: true,
	personalPlanAvailable: true,
	loadPlan: vi.fn(),
}));

vi.mock("@/components/Layout", () => ({
	default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children }: { children: React.ReactNode }) => (
		<a href="/">{children}</a>
	),
}));
vi.mock("@/lib/feature-flags/useFeatureFlag", () => ({
	useFeatureFlagState: () => ({ enabled: true, isReady: true }),
}));
vi.mock("@/lib/auth/useAuth", () => ({
	useAuth: () => ({
		isStudent: state.isStudent,
		personalPlanAvailable: state.personalPlanAvailable,
		user: { id: 1 },
	}),
}));
vi.mock("../hooks/usePersonalPlan", () => ({
	usePersonalPlan: () => {
		state.loadPlan();
		return { isLoading: true, years: [] };
	},
}));

beforeEach(() => {
	state.isStudent = true;
	state.personalPlanAvailable = true;
	state.loadPlan = vi.fn();
});

describe("PersonalPlanPage", () => {
	it("shows a note instead of the plan to a master's student", () => {
		state.personalPlanAvailable = false;

		render(<PersonalPlanPage />);

		expect(
			screen.getByTestId(testIds.personalPlan.unavailableState).textContent,
		).toContain("ІНП поки що лише для бакалаврату");
		expect(state.loadPlan).not.toHaveBeenCalled();
	});

	it("loads the plan for a bachelor's student", () => {
		render(<PersonalPlanPage />);

		expect(
			screen.queryByTestId(testIds.personalPlan.unavailableState),
		).toBeNull();
		expect(state.loadPlan).toHaveBeenCalled();
	});
});
