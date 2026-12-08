const OWN_MODULE = /^(@\/|\.{1,2}\/)/;
const HTTP_EDGE = /(^|\/)(lib\/)?api\/(apiClient|generated)(\/|$)|^@\/env$/;
const MOCK_CALLS = new Set(["mock", "doMock"]);

const NOT_ALLOWED =
	"Feed data at the HTTP edge (authorizedFetcher in lib/api/apiClient or a generated query hook), not by mocking our own module. A child that does network or animation the test can't run: `oxlint-disable-next-line rate-ukma-tests/no-mock-own-modules -- <why>`.";

export function mockTargetProblem(specifier: string): string | undefined {
	if (!OWN_MODULE.test(specifier) || HTTP_EDGE.test(specifier)) {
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
};
type Context = { report(descriptor: { node: Node; message: string }): void };

function isViMock(callee: Node | undefined): boolean {
	return (
		callee?.type === "MemberExpression" &&
		callee.object?.type === "Identifier" &&
		callee.object.name === "vi" &&
		callee.property?.type === "Identifier" &&
		MOCK_CALLS.has(callee.property.name ?? "")
	);
}

function mockedLiteral(target: Node | undefined): Node | undefined {
	const literal = target?.type === "ImportExpression" ? target.source : target;
	return literal?.type === "Literal" && typeof literal.value === "string"
		? literal
		: undefined;
}

export default {
	meta: { name: "rate-ukma-tests" },
	rules: {
		"no-mock-own-modules": {
			create(context: Context) {
				return {
					CallExpression(node: Node) {
						const target = mockedLiteral(node.arguments?.[0]);
						if (!isViMock(node.callee) || typeof target?.value !== "string") {
							return;
						}
						const message = mockTargetProblem(target.value);
						if (message !== undefined) {
							context.report({ node: target, message });
						}
					},
				};
			},
		},
	},
};
