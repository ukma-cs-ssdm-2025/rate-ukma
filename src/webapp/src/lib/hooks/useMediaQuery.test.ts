import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useMediaQuery } from "./useMediaQuery";

type ChangeListener = (event: MediaQueryListEvent) => void;

function fakeScreen(initiallyMatches: boolean) {
	let matches = initiallyMatches;
	const listeners = new Set<ChangeListener>();
	vi.mocked(globalThis.matchMedia).mockImplementation(
		(query: string) =>
			({
				get matches() {
					return matches;
				},
				media: query,
				addEventListener: (_: string, listener: ChangeListener) =>
					listeners.add(listener),
				removeEventListener: (_: string, listener: ChangeListener) =>
					listeners.delete(listener),
			}) as unknown as MediaQueryList,
	);
	return {
		resize(next: boolean) {
			matches = next;
			for (const listener of listeners) {
				listener({ matches: next } as MediaQueryListEvent);
			}
		},
		listenerCount: () => listeners.size,
	};
}

afterEach(() => {
	vi.mocked(globalThis.matchMedia).mockReset();
});

describe("useMediaQuery", () => {
	it.each([true, false])("reports %s on first render", (matches) => {
		// Arrange
		fakeScreen(matches);

		// Act
		const { result } = renderHook(() => useMediaQuery("(min-width: 768px)"));

		// Assert
		expect(result.current).toBe(matches);
	});

	it("follows the screen as it crosses the breakpoint", () => {
		// Arrange
		const screen = fakeScreen(false);
		const { result } = renderHook(() => useMediaQuery("(min-width: 768px)"));

		// Act
		act(() => screen.resize(true));

		// Assert
		expect(result.current).toBe(true);
		act(() => screen.resize(false));
		expect(result.current).toBe(false);
	});

	it("stops listening once unmounted", () => {
		// Arrange
		const screen = fakeScreen(false);
		const { unmount } = renderHook(() => useMediaQuery("(min-width: 768px)"));

		// Act
		unmount();

		// Assert
		expect(screen.listenerCount()).toBe(0);
	});
});
