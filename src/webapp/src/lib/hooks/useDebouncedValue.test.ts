import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDebouncedValue } from "./useDebouncedValue";

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("useDebouncedValue", () => {
	it("settles on the last value when typing keeps restarting the delay", () => {
		// Arrange
		const { result, rerender } = renderHook(
			({ value }) => useDebouncedValue(value, 300),
			{ initialProps: { value: "а" } },
		);

		// Act
		rerender({ value: "ал" });
		act(() => {
			vi.advanceTimersByTime(200);
		});
		rerender({ value: "алг" });
		act(() => {
			vi.advanceTimersByTime(200);
		});

		// Assert
		expect(result.current).toBe("а");
		act(() => {
			vi.advanceTimersByTime(100);
		});
		expect(result.current).toBe("алг");
	});
});
