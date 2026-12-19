import { describe, expect, it } from "vitest";

import plugin, { mockTargetProblem } from "./no-mock-own-modules.ts";
import type { Node } from "./no-mock-own-modules.ts";

describe("mockTargetProblem", () => {
	const inLibApi = "/repo/src/webapp/src/lib/api/x.test.ts";
	const inFlags = "/repo/src/webapp/src/lib/feature-flags/x.test.tsx";

	it.each([
		["@/lib/api/apiClient", inFlags],
		["@/lib/api/generated", inFlags],
		["@/env", inFlags],
		["@/env.ts", inFlags],
		["@/lib/api/apiClient.ts", inFlags],
		["@/lib/api/generated/index.ts", inFlags],
		["../api/generated", inFlags],
		["./apiClient", inLibApi],
		["../../env", inLibApi],
		["@tanstack/react-router", inFlags],
		["@sentry/react", inFlags],
	])("allows the HTTP edge and packages: %s from %s", (specifier, file) => {
		expect(mockTargetProblem(specifier, file)).toBeUndefined();
	});

	it.each([
		["@/lib/auth/useAuth", inFlags],
		["@/features/courses/components/CoursesTable", inFlags],
		["./RatingModal", inFlags],
		["../hooks/usePersonalPlan", inFlags],
		["@/lib/api/apiClientHelpers", inFlags],
		["@/lib/api/apiClientHelpers.ts", inFlags],
		["@/environment", inFlags],
		["./networkError", inLibApi],
		["../generated", inLibApi],
		["@/lib/api/generated/../networkError", inFlags],
		["@/lib/api/generated/../../auth/useAuth", inFlags],
	])("rejects our own module: %s from %s", (specifier, file) => {
		expect(mockTargetProblem(specifier, file)).toBeDefined();
	});
});

describe("no-mock-own-modules", () => {
	const literal = (value: string): Node => ({ type: "Literal", value });
	const viMock = (
		target: Node,
		object = "vi",
		property: Node = { type: "Identifier", name: "mock" },
	): Node => ({
		type: "CallExpression",
		callee: {
			type: "MemberExpression",
			object: { type: "Identifier", name: object },
			property,
		},
		arguments: [target],
	});
	const reported = (call: Node, imports: Node[] = []) => {
		const messages: string[] = [];
		const visitor = plugin.rules["no-mock-own-modules"].create({
			filename: "/repo/src/webapp/src/features/x.test.tsx",
			report: ({ message }) => messages.push(message),
		});
		for (const declaration of imports) {
			visitor.ImportDeclaration(declaration);
		}
		visitor.CallExpression(call);
		return messages.length;
	};
	const importVi = (source: string, local: string): Node => ({
		type: "ImportDeclaration",
		source: literal(source),
		specifiers: [
			{
				type: "ImportSpecifier",
				imported: { type: "Identifier", name: "vi" },
				local: { type: "Identifier", name: local },
			},
		],
	});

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

	it("reports vi.mock written as a computed member", () => {
		const call = viMock(literal("./RatingModal"), "vi", literal("mock"));
		expect(reported(call)).toBe(1);
	});

	it("reports vi.doMock through a renamed vitest import", () => {
		const call = viMock(literal("./RatingModal"), "vitestVi", {
			type: "Identifier",
			name: "doMock",
		});
		expect(reported(call, [importVi("vitest", "vitestVi")])).toBe(1);
	});

	it("ignores a mock function imported from another package", () => {
		const call = viMock(literal("./RatingModal"), "other");
		expect(reported(call, [importVi("not-vitest", "other")])).toBe(0);
	});
});
