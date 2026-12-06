import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ThemeProvider, useTheme } from "./ThemeProvider";

function ThemeProbe() {
	const { theme, setTheme } = useTheme();
	return (
		<div>
			<span data-testid="current-theme">{theme}</span>
			<button type="button" onClick={() => setTheme("light")}>
				to-light
			</button>
			<button type="button" onClick={() => setTheme("dark")}>
				to-dark
			</button>
			<button type="button" onClick={() => setTheme("system")}>
				to-system
			</button>
		</div>
	);
}

const STORAGE_KEY = "rate-ukma-theme";

function colorScheme() {
	return document.documentElement.dataset.colorScheme;
}

function renderProvider() {
	return render(
		<ThemeProvider>
			<ThemeProbe />
		</ThemeProvider>,
	);
}

beforeEach(() => {
	localStorage.clear();
	delete document.documentElement.dataset.colorScheme;
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("ThemeProvider", () => {
	it("applies a stored explicit choice to <html>", () => {
		localStorage.setItem(STORAGE_KEY, "light");

		renderProvider();

		expect(screen.getByTestId("current-theme")).toHaveTextContent("light");
		expect(colorScheme()).toBe("light");
	});

	it("still works when storage is blocked", async () => {
		const blocked = () => {
			throw new DOMException("blocked", "SecurityError");
		};
		vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
		const user = userEvent.setup();
		renderProvider();

		expect(screen.getByTestId("current-theme")).toHaveTextContent("system");

		await user.click(screen.getByRole("button", { name: "to-dark" }));

		expect(screen.getByTestId("current-theme")).toHaveTextContent("dark");
		expect(colorScheme()).toBe("dark");
	});
});
