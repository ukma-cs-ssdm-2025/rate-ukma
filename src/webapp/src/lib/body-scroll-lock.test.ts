import { beforeEach, describe, expect, it } from "vitest";

import { lockBodyScroll } from "./body-scroll-lock";

beforeEach(() => {
	document.body.style.overflow = "";
});

describe("lockBodyScroll", () => {
	it("stops the page from scrolling and gives back what was there before", () => {
		// Arrange
		document.body.style.overflow = "scroll";

		// Act
		const unlock = lockBodyScroll();

		// Assert
		expect(document.body.style.overflow).toBe("hidden");
		unlock();
		expect(document.body.style.overflow).toBe("scroll");
	});

	it("keeps the page locked until the last of two overlays closes", () => {
		// Arrange
		const unlockMenu = lockBodyScroll();
		const unlockDialog = lockBodyScroll();

		// Act
		unlockMenu();

		// Assert
		expect(document.body.style.overflow).toBe("hidden");
		unlockDialog();
		expect(document.body.style.overflow).toBe("");
	});

	it("does not let an extra unlock break the next lock", () => {
		// Arrange
		const unlock = lockBodyScroll();
		unlock();
		unlock();

		// Act
		const unlockAgain = lockBodyScroll();

		// Assert
		expect(document.body.style.overflow).toBe("hidden");
		unlockAgain();
		expect(document.body.style.overflow).toBe("");
	});
});
