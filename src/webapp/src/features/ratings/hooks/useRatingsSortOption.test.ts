import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useRatingsSortOption } from "./useRatingsSortOption";

describe("useRatingsSortOption", () => {
	afterEach(() => localStorage.clear());

	it("defaults to most popular when nothing is stored", () => {
		const { result } = renderHook(() => useRatingsSortOption());
		expect(result.current[0]).toBe("most-popular");
	});

	it("saves the chosen sort for the next mount", () => {
		const first = renderHook(() => useRatingsSortOption());
		act(() => first.result.current[1]("newest"));
		expect(first.result.current[0]).toBe("newest");

		const second = renderHook(() => useRatingsSortOption());
		expect(second.result.current[0]).toBe("newest");
	});
});
