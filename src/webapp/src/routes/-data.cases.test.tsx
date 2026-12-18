import type { ComponentType } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MockAdapter from "axios-mock-adapter";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { authorizedHttpClient } from "@/lib/api/apiClient";
import type {
	UkmaDataCasePerson1,
	UkmaDataReviewCase,
	UkmaDataReviewCasePage,
	UkmaDataStudentCase,
} from "@/lib/api/generated";
import {
	CASES_URL,
	keyStatus,
	keyStatusWithDecide,
	STATUS_URL,
} from "@/features/ukma-data/components/dataTestData";
import { Route } from "./data.cases.index";

vi.mock("@tanstack/react-router", async () => ({
	createFileRoute: () => (options: object) => options,
	Link: (await import("@/test-utils/router")).MockLink,
}));

const studentCase: UkmaDataReviewCase = {
	id: "rc-101",
	kind: "student_match",
	subject_id: "s-1",
	candidates: ["s-2", "s-3"],
	safe_answer: null,
	status: "open",
	run_id: "r-1",
	decision_id: null,
	opened_at: "2030-09-01T08:00:00Z",
	change_no: 6,
};

const courseCase: UkmaDataReviewCase = {
	id: "rc-201",
	kind: "course_match",
	subject_id: "c-201",
	candidates: ["c-202", "c-203"],
	safe_answer: null,
	status: "open",
	run_id: "r-1",
	decision_id: null,
	opened_at: "2030-09-01T09:00:00Z",
	change_no: 7,
};

const casePage = (items: UkmaDataReviewCase[]): UkmaDataReviewCasePage => ({
	items,
	cursor: items.at(-1)?.change_no ?? 0,
	has_more: false,
	data_updated_at: "2030-09-10T06:10:00Z",
	total: items.length,
});

const caseUrl = (id: string) => `/api/v1/ukma-data/review-cases/${id}/`;

const person = (
	lastName: string,
	middleName: string,
	programme: string,
	studyYear: number,
): UkmaDataCasePerson1 => ({
	student_id: "s-2",
	record_id: null,
	first_name: "Тестя",
	middle_name: middleName,
	last_name: lastName,
	programme,
	study_year: studyYear,
	status: "inactive",
});

const details = (
	id: string,
	newSurname: string,
	oldSurname: string,
	oldMiddle = "Тестівна",
): UkmaDataStudentCase => ({
	id,
	kind: "student_match",
	status: "open",
	opened_at: "2030-09-01T08:00:00Z",
	record: person(newSurname, "Тестівна", "Нова програма", 1),
	joined_student_id: "s-2",
	candidates: [person(oldSurname, oldMiddle, "Тестова програма", 4)],
});

const ReviewCases = (Route as unknown as { component: ComponentType })
	.component;

let mock: MockAdapter;

function renderCases(search = "") {
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
	});
	render(
		<QueryClientProvider client={queryClient}>
			<NuqsTestingAdapter searchParams={search} hasMemory>
				<ReviewCases />
			</NuqsTestingAdapter>
		</QueryClientProvider>,
	);
	return queryClient;
}

beforeEach(() => {
	mock = new MockAdapter(authorizedHttpClient);
	mock.onGet(STATUS_URL).reply(200, keyStatus);
});

afterEach(() => {
	mock.restore();
	vi.clearAllMocks();
});

describe("/data/cases", () => {
	it("lists open cases in words with their state", async () => {
		mock.onGet(CASES_URL).reply(200, casePage([studentCase, courseCase]));

		renderCases();

		const list = await screen.findByRole("region", {
			name: "Справи UKMA Data",
		});
		const rows = within(list).getAllByRole("listitem");
		expect(rows).toHaveLength(2);
		expect(rows[0]).toHaveTextContent(
			"Новий запис студента схожий на наявного",
		);
		expect(rows[0]).toHaveTextContent("Збігся з 2 студентами");
		expect(rows[0]).toHaveTextContent("Чекає рішення");
		expect(rows[1]).toHaveTextContent(
			"Семестр із САЗ схожий на кілька дисциплін",
		);
		expect(screen.queryByRole("button", { name: /та сама людина/ })).toBeNull();
		const listCall = mock.history.get.find(
			(request) => request.url === CASES_URL,
		);
		expect(listCall?.params).toMatchObject({
			limit: 1000,
			status: "open",
		});
		expect(screen.getByText(/2 справи чекають рішення/)).toBeInTheDocument();
	});

	it("names each student case, groups surname changes and closes the group", async () => {
		const user = userEvent.setup();
		mock.onGet(STATUS_URL).reply(200, keyStatusWithDecide);
		const second = { ...studentCase, id: "rc-102", change_no: 8 };
		const third = { ...studentCase, id: "rc-103", change_no: 9 };
		mock
			.onGet(CASES_URL)
			.reply(() => [
				200,
				casePage(
					mock.history.post.length >= 2
						? [third]
						: [studentCase, second, third],
				),
			]);
		mock
			.onGet(caseUrl("rc-101"))
			.reply(200, details("rc-101", "Новенко", "Давненко"));
		mock
			.onGet(caseUrl("rc-102"))
			.reply(200, details("rc-102", "Іншенко", "Старенко"));
		mock
			.onGet(caseUrl("rc-103"))
			.reply(200, details("rc-103", "Новенко", "Давненко", "Інша"));
		mock.onPost(/\/decide\/$/).reply(200, {
			decision_id: 1,
			action: "decide_case",
			outcome: "done",
			detail: "Справу закрито: це та сама людина.",
		});

		renderCases();

		const surname = await screen.findByRole("list", {
			name: "Інше лише прізвище",
		});
		const rows = within(surname).getAllByRole("listitem");
		expect(rows).toHaveLength(2);
		expect(rows[0]).toHaveTextContent("Давненко → Новенко Тестя Тестівна");
		expect(rows[0]).toHaveTextContent(
			"Тестова програма, 4 рік → Нова програма, 1 рік",
		);
		const other = screen.getByRole("list", {
			name: "Інше ім'я чи по батькові",
		});
		expect(other).toHaveTextContent(
			"Давненко Тестя Інша / Новенко Тестя Тестівна",
		);
		expect(
			screen.getAllByRole("button", { name: /ті самі люди/ }),
		).toHaveLength(1);

		await user.click(
			screen.getByRole("button", { name: "Закрити всі 2: це ті самі люди" }),
		);
		expect(
			await screen.findByText(
				/Давненко → Новенко Тестя Тестівна; Старенко → Іншенко/,
			),
		).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Закрити справи" }));

		await waitFor(() =>
			expect(
				screen.queryByRole("list", { name: "Інше лише прізвище" }),
			).toBeNull(),
		);
		expect(screen.getByText("Закрито 2 з 2.")).toBeInTheDocument();
		await waitFor(() =>
			expect(mock.history.post.map((request) => request.url)).toEqual([
				"/api/v1/ukma-data/review-cases/rc-101/decide/",
				"/api/v1/ukma-data/review-cases/rc-102/decide/",
			]),
		);
	});

	it("keeps the group button off when the key cannot decide", async () => {
		mock.onGet(CASES_URL).reply(200, casePage([studentCase]));
		mock
			.onGet(caseUrl("rc-101"))
			.reply(200, details("rc-101", "Новенко", "Давненко"));

		renderCases();

		expect(
			await screen.findByRole("button", { name: "Це та сама людина" }),
		).toBeDisabled();
	});

	it("says which student details failed and retries them", async () => {
		const user = userEvent.setup();
		mock.onGet(CASES_URL).reply(200, casePage([studentCase]));
		mock
			.onGet(caseUrl("rc-101"))
			.replyOnce(502, { detail: "down", status: 502 })
			.onGet(caseUrl("rc-101"))
			.reply(200, details("rc-101", "Новенко", "Давненко"));

		renderCases();

		expect(
			await screen.findByText(/Не вдалося завантажити дані 1 справи студента/),
		).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Спробувати ще" }));

		expect(
			await screen.findByText("Давненко → Новенко Тестя Тестівна"),
		).toBeInTheDocument();
		expect(screen.queryByText(/Не вдалося завантажити дані/)).toBeNull();
	});

	it("says when nothing waits behind the filter", async () => {
		mock.onGet(CASES_URL).reply(200, casePage([]));

		renderCases();

		expect(
			await screen.findByText("За цим фільтром справ немає"),
		).toBeInTheDocument();
	});
});
