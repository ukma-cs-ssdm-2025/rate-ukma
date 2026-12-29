import { posix } from "node:path";

const OWN_MODULE = /^(@\/|\.{1,2}\/)/;
const RELATIVE = /^\.{1,2}\//;
const HTTP_EDGE =
	/^@\/(lib\/api\/(apiClient(\.ts)?$|generated(\/|$))|env(\.ts)?$)/;
const MOCK_CALLS = new Set(["mock", "doMock"]);
const VI_EXPORTS = new Set(["vi", "vitest"]);

const NOT_ALLOWED =
	"Feed data at the HTTP edge (authorizedFetcher in lib/api/apiClient or a generated query hook), not by mocking our own module. A child that does network or animation the test can't run: `oxlint-disable-next-line rate-ukma-tests/no-mock-own-modules -- <why>`.";

function asAlias(specifier: string, filename: string): string {
	if (specifier.startsWith("@/")) {
		return `@/${posix.normalize(specifier.slice("@/".length))}`;
	}
	if (!RELATIVE.test(specifier)) {
		return specifier;
	}
	const resolved = posix.join(
		posix.dirname(filename.replaceAll("\\", "/")),
		specifier,
	);
	const src = resolved.lastIndexOf("/src/");
	return src === -1 ? specifier : `@/${resolved.slice(src + "/src/".length)}`;
}

export function mockTargetProblem(
	specifier: string,
	filename = "",
): string | undefined {
	if (
		!OWN_MODULE.test(specifier) ||
		HTTP_EDGE.test(asAlias(specifier, filename))
	) {
		return undefined;
	}
	return NOT_ALLOWED;
}

export type Node = {
	type: string;
	callee?: Node;
	object?: Node;
	property?: Node;
	name?: string;
	value?: unknown;
	arguments?: Node[];
	source?: Node;
	specifiers?: Node[];
	imported?: Node;
	local?: Node;
	quasis?: Node[];
	expressions?: Node[];
};
type Context = {
	filename: string;
	report(descriptor: { node: Node; message: string }): void;
};

function memberName(property: Node | undefined): string | undefined {
	if (property?.type === "Identifier") {
		return property.name;
	}
	return property?.type === "Literal" && typeof property.value === "string"
		? property.value
		: undefined;
}

function isViMock(callee: Node | undefined, viNames: Set<string>): boolean {
	return (
		callee?.type === "MemberExpression" &&
		callee.object?.type === "Identifier" &&
		viNames.has(callee.object.name ?? "") &&
		MOCK_CALLS.has(memberName(callee.property) ?? "")
	);
}

function importedVi(node: Node): string[] {
	if (node.source?.value !== "vitest") {
		return [];
	}
	return (node.specifiers ?? [])
		.filter(
			(specifier) =>
				specifier.type === "ImportSpecifier" &&
				VI_EXPORTS.has(memberName(specifier.imported) ?? ""),
		)
		.map((specifier) => specifier.local?.name ?? "vi");
}

function staticString(node: Node | undefined): string | undefined {
	if (node?.type === "Literal") {
		return typeof node.value === "string" ? node.value : undefined;
	}
	if (
		node?.type === "TemplateLiteral" &&
		node.expressions?.length === 0 &&
		node.quasis?.length === 1
	) {
		const quasi = node.quasis[0].value;
		return typeof quasi === "object" &&
			quasi !== null &&
			"cooked" in quasi &&
			typeof quasi.cooked === "string"
			? quasi.cooked
			: undefined;
	}
	return undefined;
}

function mockedTarget(
	target: Node | undefined,
): { node: Node; value: string } | undefined {
	const node = target?.type === "ImportExpression" ? target.source : target;
	const value = staticString(node);
	return node !== undefined && value !== undefined
		? { node, value }
		: undefined;
}

export default {
	meta: { name: "rate-ukma-tests" },
	rules: {
		"no-mock-own-modules": {
			create(context: Context) {
				const viNames = new Set(["vi"]);
				return {
					ImportDeclaration(node: Node) {
						for (const name of importedVi(node)) {
							viNames.add(name);
						}
					},
					CallExpression(node: Node) {
						const target = mockedTarget(node.arguments?.[0]);
						if (!isViMock(node.callee, viNames) || target === undefined) {
							return;
						}
						const message = mockTargetProblem(target.value, context.filename);
						if (message !== undefined) {
							context.report({ node: target.node, message });
						}
					},
				};
			},
		},
	},
};
