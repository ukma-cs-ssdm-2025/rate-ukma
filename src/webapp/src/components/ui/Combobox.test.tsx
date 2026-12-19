import { useState } from "react";

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { Combobox } from "./Combobox";
import type { ComboboxOption } from "./Combobox";

const COURSE_TYPES: readonly ComboboxOption[] = [
	{ value: "COMPULSORY", label: "Обов'язковий" },
	{ value: "ELECTIVE", label: "Вибірковий" },
	{ value: "PROF_ORIENTED", label: "Професійно-орієнтований" },
];

function CourseTypePicker({
	initial = "",
	options = COURSE_TYPES,
	disabled = false,
}: Readonly<{
	initial?: string;
	options?: readonly ComboboxOption[];
	disabled?: boolean;
}>) {
	const [value, setValue] = useState(initial);
	return (
		<Combobox
			options={options}
			value={value}
			onValueChange={setValue}
			placeholder="Тип дисципліни"
			disabled={disabled}
		/>
	);
}

function options() {
	return screen.queryAllByRole("option").map((option) => option.textContent);
}

beforeEach(() => {
	document.body.style.overflow = "";
});

describe("Combobox", () => {
	it("shows the placeholder until something is picked", () => {
		// Arrange & Act
		render(<CourseTypePicker />);

		// Assert
		expect(screen.getByRole("combobox")).toHaveTextContent("Тип дисципліни");
	});

	it("shows the label of the picked option", () => {
		// Arrange & Act
		render(<CourseTypePicker initial="ELECTIVE" />);

		// Assert
		expect(screen.getByRole("combobox")).toHaveTextContent("Вибірковий");
	});

	it("picks an option, closes and gives the page its scroll back", async () => {
		// Arrange
		const user = userEvent.setup();
		render(<CourseTypePicker />);
		await user.click(screen.getByRole("combobox"));
		expect(document.body.style.overflow).toBe("hidden");

		// Act
		await user.click(screen.getByRole("option", { name: "Вибірковий" }));

		// Assert
		expect(screen.getByRole("combobox")).toHaveTextContent("Вибірковий");
		expect(screen.getByRole("combobox")).toHaveAttribute(
			"aria-expanded",
			"false",
		);
		await waitFor(() => expect(document.body.style.overflow).toBe(""));
	});

	it("clears the choice when the picked option is chosen again", async () => {
		// Arrange
		const user = userEvent.setup();
		render(<CourseTypePicker initial="ELECTIVE" />);
		await user.click(screen.getByRole("combobox"));

		// Act
		await user.click(screen.getByRole("option", { name: "Вибірковий" }));

		// Assert
		expect(screen.getByRole("combobox")).toHaveTextContent("Тип дисципліни");
	});

	it("narrows the list as the user types, ignoring case", async () => {
		// Arrange
		const user = userEvent.setup();
		render(<CourseTypePicker />);
		await user.click(screen.getByRole("combobox"));

		// Act
		await user.type(screen.getByPlaceholderText("Пошук..."), "ВИБІР");

		// Assert
		expect(options()).toEqual(["Вибірковий"]);
	});

	it.each([
		{ name: "a typographic apostrophe", typed: "обов’яз" },
		{ name: "the Ukrainian apostrophe letter", typed: "обовʼяз" },
		{ name: "a backtick", typed: "обов`яз" },
		{ name: "a plain apostrophe", typed: "обов'яз" },
	])("finds Обов'язковий when the user types $name", async ({ typed }) => {
		// Arrange
		const user = userEvent.setup();
		render(<CourseTypePicker />);
		await user.click(screen.getByRole("combobox"));

		// Act
		await user.type(screen.getByPlaceholderText("Пошук..."), typed);

		// Assert
		expect(options()).toEqual(["Обов'язковий"]);
	});

	it("finds an option written with ʼ when the user types a plain apostrophe", async () => {
		// Arrange
		const user = userEvent.setup();
		render(
			<CourseTypePicker
				options={[{ value: "dept-1", label: "Кафедра компʼютерних наук" }]}
			/>,
		);
		await user.click(screen.getByRole("combobox"));

		// Act
		await user.type(screen.getByPlaceholderText("Пошук..."), "комп'ют");

		// Assert
		expect(options()).toEqual(["Кафедра компʼютерних наук"]);
	});

	it("says so when nothing matches", async () => {
		// Arrange
		const user = userEvent.setup();
		render(<CourseTypePicker />);
		await user.click(screen.getByRole("combobox"));

		// Act
		await user.type(screen.getByPlaceholderText("Пошук..."), "хімія");

		// Assert
		expect(options()).toEqual([]);
		expect(screen.getByText("Нічого не знайдено.")).toBeInTheDocument();
	});

	it("does not open while disabled", async () => {
		// Arrange
		const user = userEvent.setup();
		render(<CourseTypePicker disabled />);

		// Act
		await user.click(screen.getByRole("combobox"));

		// Assert
		expect(screen.queryByRole("option")).toBeNull();
	});
});
