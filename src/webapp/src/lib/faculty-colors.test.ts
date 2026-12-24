import { describe, expect, it } from "vitest";

import { getFacultyHexColor } from "./faculty-colors";

describe("getFacultyHexColor", () => {
	it("falls back to gray for inherited property names", () => {
		expect(getFacultyHexColor("__proto__")).toBe("#6b7280");
		expect(getFacultyHexColor("toString")).toBe("#6b7280");
	});
});
