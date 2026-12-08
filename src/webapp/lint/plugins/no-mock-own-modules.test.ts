import { describe, expect, it } from "vitest";

import plugin, { mockTargetProblem } from "./no-mock-own-modules.ts";
import type { Node } from "./no-mock-own-modules.ts";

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

describe("no-mock-own-modules", () => {
	const literal = (value: string): Node => ({ type: "Literal", value });
	const viMock = (target: Node): Node => ({
		type: "CallExpression",
		callee: {
			type: "MemberExpression",
			object: { type: "Identifier", name: "vi" },
			property: { type: "Identifier", name: "mock" },
		},
		arguments: [target],
	});
	const reported = (call: Node) => {
		const messages: string[] = [];
		plugin.rules["no-mock-own-modules"]
			.create({ report: ({ message }) => messages.push(message) })
			.CallExpression(call);
		return messages.length;
	};

	it.each([
		["a string", literal("./RatingModal")],
		[
			"a dynamic import",
			{ type: "ImportExpression", source: literal("./RatingModal") },
		],
	])("reports our own module passed as %s", (_, target) => {
		expect(reported(viMock(target))).toBe(1);
	});

	it("allows a dynamic import of the generated client", () => {
		const target = {
			type: "ImportExpression",
			source: literal("@/lib/api/generated"),
		};
		expect(reported(viMock(target))).toBe(0);
	});
});
