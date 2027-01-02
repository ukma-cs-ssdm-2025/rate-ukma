import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { UserAvatar } from "./UserAvatar";

describe("UserAvatar", () => {
	it.each([
		{ name: "Тарас Коваль", initials: "ТК" },
		{ name: "  Олена   Мельник  Іванівна", initials: "ОМ" },
		{ name: "admin", initials: "AD" },
	])("shows $initials for $name", ({ name, initials }) => {
		// Arrange & Act
		render(<UserAvatar name={name} />);

		// Assert
		expect(screen.getByText(initials)).toBeInTheDocument();
	});

	it("hides who wrote an anonymous review", () => {
		// Arrange & Act
		render(
			<UserAvatar
				name="Тарас Коваль"
				avatarUrl="https://example.com/avatar.png"
				isAnonymous
			/>,
		);

		// Assert
		expect(screen.getByText("?")).toBeInTheDocument();
		expect(screen.queryByText("ТК")).toBeNull();
	});

	it("gives the same name the same colour every time", () => {
		// Arrange
		const { unmount } = render(<UserAvatar name="Тарас Коваль" />);
		const first = screen.getByText("ТК").className;
		unmount();

		// Act
		render(<UserAvatar name="Тарас Коваль" />);

		// Assert
		expect(screen.getByText("ТК").className).toBe(first);
		expect(first).toMatch(/bg-avatar-\w+/);
	});
});
