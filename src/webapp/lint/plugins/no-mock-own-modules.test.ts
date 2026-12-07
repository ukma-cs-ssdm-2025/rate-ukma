import { describe, expect, it } from "vitest";

import { mockTargetProblem } from "./no-mock-own-modules.ts";

describe("mockTargetProblem", () => {
	it.each([
		"@/lib/api/apiClient",
		"@/lib/api/generated",
		"../api/generated",
		"@/env",
		"@tanstack/react-router",
		"@sentry/react",
	])("allows the HTTP edge and packages: %s", (specifier) => {
		expect(mockTargetProblem(specifier)).toBeUndefined();
	});

	it.each([
		"@/lib/auth/useAuth",
		"@/features/courses/components/CoursesTable",
		"./RatingModal",
		"../hooks/usePersonalPlan",
		"@/lib/api/apiClientHelpers",
	])("rejects our own module: %s", (specifier) => {
		expect(mockTargetProblem(specifier)).toBeDefined();
	});
});
