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
	it("starts with the first value", () => {
		// Arrange & Act
		const { result } = renderHook(() => useDebouncedValue("алгебра", 300));

		// Assert
		expect(result.current).toBe("алгебра");
	});

	it("keeps the old value until the delay has passed", () => {
		// Arrange
		const { result, rerender } = renderHook(
			({ value }) => useDebouncedValue(value, 300),
			{ initialProps: { value: "а" } },
		);

		// Act
		rerender({ value: "ал" });
		act(() => {
			vi.advanceTimersByTime(299);
		});

		// Assert
		expect(result.current).toBe("а");
		act(() => {
			vi.advanceTimersByTime(1);
		});
		expect(result.current).toBe("ал");
	});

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
