import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useHorizontalScroll } from "./useHorizontalScroll";

function Strip({ items }: Readonly<{ items: readonly string[] }>) {
	const { ref, canScrollPrev, canScrollNext, scrollPrev, scrollNext } =
		useHorizontalScroll(items.length);
	return (
		<div>
			<button type="button" disabled={!canScrollPrev} onClick={scrollPrev}>
				Назад
			</button>
			<div ref={ref} data-testid="strip">
				{items.map((item) => (
					<span key={item}>{item}</span>
				))}
			</div>
			<button type="button" disabled={!canScrollNext} onClick={scrollNext}>
				Далі
			</button>
		</div>
	);
}

interface Size {
	scrollLeft: number;
	scrollWidth: number;
}

function layout(el: HTMLElement, size: Size) {
	Object.defineProperties(el, {
		scrollLeft: { configurable: true, get: () => size.scrollLeft },
		clientWidth: { configurable: true, get: () => 300 },
		scrollWidth: { configurable: true, get: () => size.scrollWidth },
	});
}

const scrollBy = vi.fn();

function renderStrip(items: readonly string[], size: Size) {
	HTMLElement.prototype.scrollBy = scrollBy;
	const view = render(<Strip items={items} />);
	const strip = screen.getByTestId("strip");
	layout(strip, size);
	fireEvent.scroll(strip);
	return { ...view, strip };
}

afterEach(() => {
	scrollBy.mockReset();
});

const COURSES = ["Алгебра", "Геометрія", "Логіка"];

describe("useHorizontalScroll", () => {
	it("offers neither arrow when everything fits", () => {
		// Arrange & Act
		renderStrip(COURSES, { scrollLeft: 0, scrollWidth: 300 });

		// Assert
		expect(screen.getByRole("button", { name: "Назад" })).toBeDisabled();
		expect(screen.getByRole("button", { name: "Далі" })).toBeDisabled();
	});

	it("offers only the next arrow at the start of a long strip", () => {
		// Arrange & Act
		renderStrip(COURSES, { scrollLeft: 0, scrollWidth: 900 });

		// Assert
		expect(screen.getByRole("button", { name: "Назад" })).toBeDisabled();
		expect(screen.getByRole("button", { name: "Далі" })).toBeEnabled();
	});

	it("offers both arrows in the middle and only back at the end", () => {
		// Arrange
		const size = { scrollLeft: 300, scrollWidth: 900 };
		const { strip } = renderStrip(COURSES, size);
		expect(screen.getByRole("button", { name: "Назад" })).toBeEnabled();
		expect(screen.getByRole("button", { name: "Далі" })).toBeEnabled();

		// Act
		size.scrollLeft = 599.5;
		fireEvent.scroll(strip);

		// Assert
		expect(screen.getByRole("button", { name: "Назад" })).toBeEnabled();
		expect(screen.getByRole("button", { name: "Далі" })).toBeDisabled();
	});

	it("scrolls by most of a screen in the clicked direction", async () => {
		// Arrange
		const user = userEvent.setup();
		renderStrip(COURSES, { scrollLeft: 300, scrollWidth: 900 });

		// Act
		await user.click(screen.getByRole("button", { name: "Далі" }));
		await user.click(screen.getByRole("button", { name: "Назад" }));

		// Assert
		expect(scrollBy.mock.calls).toEqual([
			[{ left: 270, behavior: "smooth" }],
			[{ left: -270, behavior: "smooth" }],
		]);
	});

	it("jumps without animation for reduced motion", async () => {
		// Arrange
		vi.mocked(globalThis.matchMedia).mockImplementationOnce(
			(query: string) =>
				({
					matches: query === "(prefers-reduced-motion: reduce)",
					media: query,
				}) as MediaQueryList,
		);
		const user = userEvent.setup();
		renderStrip(COURSES, { scrollLeft: 0, scrollWidth: 900 });

		// Act
		await user.click(screen.getByRole("button", { name: "Далі" }));

		// Assert
		expect(scrollBy).toHaveBeenCalledWith({ left: 270, behavior: "auto" });
	});

	it("re-measures when more items arrive", () => {
		// Arrange
		const size = { scrollLeft: 0, scrollWidth: 300 };
		const { rerender } = renderStrip(COURSES, size);
		expect(screen.getByRole("button", { name: "Далі" })).toBeDisabled();

		// Act
		size.scrollWidth = 900;
		act(() => rerender(<Strip items={[...COURSES, "Статистика"]} />));

		// Assert
		expect(screen.getByRole("button", { name: "Далі" })).toBeEnabled();
	});
});
