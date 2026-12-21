import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useNavigationItems } from "./useNavigationItems";

const state = vi.hoisted(() => ({ personalPlanAvailable: true }));

vi.mock("@/lib/feature-flags/useFeatureFlag", () => ({
	useFeatureFlags: () => ({ flags: { fe_personal_plan: true } }),
}));
vi.mock("@/lib/auth/useAuth", () => ({
	useAuth: () => ({ personalPlanAvailable: state.personalPlanAvailable }),
}));

const hrefs = () =>
	renderHook(() => useNavigationItems()).result.current.map(
		(item) => item.href,
	);

beforeEach(() => {
	state.personalPlanAvailable = true;
});

describe("useNavigationItems", () => {
	it("links the personal plan for a bachelor's student", () => {
		expect(hrefs()).toContain("/plan");
	});

	it("drops the personal plan link for a master's student", () => {
		state.personalPlanAvailable = false;

		expect(hrefs()).not.toContain("/plan");
		expect(hrefs()).toContain("/my-ratings");
	});
});
