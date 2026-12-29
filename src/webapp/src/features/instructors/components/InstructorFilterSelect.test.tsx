import type { AxiosRequestConfig } from "axios";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeApi } from "@/test-utils/api";
import { render, screen } from "@/test-utils/render";
import { InstructorFilterSelect } from "./InstructorFilterSelect";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

const MENTIONED = {
	id: "instructor-1",
	last_name: "Сегін",
	first_name: "Олена",
	patronymic: "Петрівна",
};
const NEVER_MENTIONED = {
	id: "instructor-2",
	last_name: "Коваль",
	first_name: "Тарас",
	patronymic: "Іванович",
};

function page(items: unknown[]) {
	return { items, total: items.length, page: 1, next_page: null };
}

beforeEach(() => {
	fetcherMock.mockReset();
	fetcherMock.mockImplementation(
		fakeApi({
			"GET /api/v1/instructors/": (config: AxiosRequestConfig) =>
				config.params?.mentioned_only
					? page([MENTIONED])
					: page([MENTIONED, NEVER_MENTIONED]),
		}),
	);
});

describe("InstructorFilterSelect", () => {
	it("lists only instructors mentioned in ratings when mentionedOnly is set", async () => {
		render(
			<InstructorFilterSelect value="" onChange={vi.fn()} mentionedOnly />,
		);

		await userEvent.click(screen.getByRole("combobox"));

		expect(await screen.findByText("Сегін Олена Петрівна")).toBeInTheDocument();
		expect(screen.queryByText("Коваль Тарас Іванович")).not.toBeInTheDocument();
	});

	it("lists every instructor by default", async () => {
		render(<InstructorFilterSelect value="" onChange={vi.fn()} />);

		await userEvent.click(screen.getByRole("combobox"));

		expect(
			await screen.findByText("Коваль Тарас Іванович"),
		).toBeInTheDocument();
	});
});
