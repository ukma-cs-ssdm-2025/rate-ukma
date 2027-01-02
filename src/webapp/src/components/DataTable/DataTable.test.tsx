import { useState } from "react";

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
	getCoreRowModel,
	getPaginationRowModel,
	useReactTable,
} from "@tanstack/react-table";
import type { ColumnDef, RowSelectionState } from "@tanstack/react-table";
import { beforeAll, describe, expect, it } from "vitest";

import { testIds } from "@/lib/test-ids";
import { DataTable } from "./DataTable";

interface Course {
	title: string;
	difficulty: number;
}

const COURSES: Course[] = [
	{ title: "Алгебра", difficulty: 4 },
	{ title: "Геометрія", difficulty: 2 },
	{ title: "Логіка", difficulty: 5 },
	{ title: "Статистика", difficulty: 3 },
	{ title: "Топологія", difficulty: 1 },
];

const columns: ColumnDef<Course>[] = [
	{
		accessorKey: "title",
		header: "Назва",
		cell: ({ row }) => (
			<a href={`/courses/${row.original.title}`}>{row.original.title}</a>
		),
	},
	{
		accessorKey: "difficulty",
		header: "Складність",
	},
];

function CoursesTable({
	data = COURSES,
	pageSize = 2,
	serverPageCount,
	initialSelection = {},
}: Readonly<{
	data?: Course[];
	pageSize?: number;
	serverPageCount?: number;
	initialSelection?: RowSelectionState;
}>) {
	const [opened, setOpened] = useState<string | null>(null);
	const [rowSelection, setRowSelection] = useState(initialSelection);
	const table = useReactTable({
		data,
		columns,
		state: { rowSelection },
		onRowSelectionChange: setRowSelection,
		getCoreRowModel: getCoreRowModel(),
		getPaginationRowModel: getPaginationRowModel(),
		initialState: { pagination: { pageIndex: 0, pageSize } },
	});
	return (
		<>
			<p>{opened ? `Відкрито: ${opened}` : "Нічого не відкрито"}</p>
			<DataTable
				table={table}
				serverPageCount={serverPageCount}
				emptyStateMessage="Курсів не знайдено"
				emptyStateAction={<button type="button">Скинути фільтри</button>}
				onRowClick={(course) => setOpened(course.title)}
				actionBar={<p>Обрано курси</p>}
			/>
		</>
	);
}

function shownTitles() {
	return screen
		.getAllByRole("row")
		.slice(1)
		.map((row) => within(row).getAllByRole("cell")[0].textContent);
}

beforeAll(() => {
	Element.prototype.hasPointerCapture ??= () => false;
	Element.prototype.releasePointerCapture ??= () => undefined;
});

describe("DataTable", () => {
	it("shows the empty message and its action when there are no rows", () => {
		// Arrange & Act
		render(<CoursesTable data={[]} />);

		// Assert
		expect(screen.getByText("Курсів не знайдено")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Скинути фільтри" }),
		).toBeInTheDocument();
		expect(
			screen.getByTestId(testIds.common.paginationLabel),
		).toHaveTextContent("Сторінка 1 з 0");
	});

	it("opens a row on click", async () => {
		// Arrange
		const user = userEvent.setup();
		render(<CoursesTable />);

		// Act
		await user.click(screen.getByRole("cell", { name: "4" }));

		// Assert
		expect(screen.getByText("Відкрито: Алгебра")).toBeInTheDocument();
	});

	it("leaves a click on a link inside the row to the link", async () => {
		// Arrange
		const user = userEvent.setup();
		render(<CoursesTable />);

		// Act
		await user.click(screen.getByRole("link", { name: "Алгебра" }));

		// Assert
		expect(screen.getByText("Нічого не відкрито")).toBeInTheDocument();
	});

	it("leaves a modified click to the browser", async () => {
		// Arrange
		const user = userEvent.setup();
		render(<CoursesTable />);

		// Act
		await user.keyboard("{Control>}");
		await user.click(screen.getByRole("cell", { name: "4" }));
		await user.keyboard("{/Control}");

		// Assert
		expect(screen.getByText("Нічого не відкрито")).toBeInTheDocument();
	});

	it("shows the action bar only while rows are selected", () => {
		// Arrange & Act
		const { unmount } = render(<CoursesTable />);
		expect(screen.queryByText("Обрано курси")).toBeNull();
		unmount();
		render(<CoursesTable initialSelection={{ "0": true }} />);

		// Assert
		expect(screen.getByText("Обрано курси")).toBeInTheDocument();
	});
});

describe("DataTablePagination", () => {
	it("pages forward and back, disabling the ends", async () => {
		// Arrange
		const user = userEvent.setup();
		render(<CoursesTable />);
		const label = screen.getByTestId(testIds.common.paginationLabel);
		const previous = screen.getByRole("button", {
			name: "Go to previous page",
		});
		const next = screen.getByRole("button", { name: "Go to next page" });
		expect(label).toHaveTextContent("Сторінка 1 з 3");
		expect(previous).toBeDisabled();

		// Act
		await user.click(screen.getByRole("button", { name: "Go to last page" }));

		// Assert
		expect(label).toHaveTextContent("Сторінка 3 з 3");
		expect(shownTitles()).toEqual(["Топологія"]);
		expect(next).toBeDisabled();
		await user.click(previous);
		expect(shownTitles()).toEqual(["Логіка", "Статистика"]);
		await user.click(screen.getByRole("button", { name: "Go to first page" }));
		expect(label).toHaveTextContent("Сторінка 1 з 3");
	});

	it("counts pages the server reports", () => {
		// Arrange & Act
		render(<CoursesTable serverPageCount={12} />);

		// Assert
		expect(
			screen.getByTestId(testIds.common.paginationLabel),
		).toHaveTextContent("Сторінка 1 з 12");
	});

	it("changes how many rows a page shows", async () => {
		// Arrange
		const user = userEvent.setup();
		render(<CoursesTable pageSize={10} />);
		expect(shownTitles()).toHaveLength(5);

		// Act
		await user.click(screen.getByRole("combobox"));
		await user.click(screen.getByRole("option", { name: "20" }));

		// Assert
		expect(screen.getByRole("combobox")).toHaveTextContent("20");
		expect(
			screen.getByTestId(testIds.common.paginationLabel),
		).toHaveTextContent("Сторінка 1 з 1");
	});
});
