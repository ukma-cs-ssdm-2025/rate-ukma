import { QueryClient } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { testIds } from "@/lib/test-ids";
import { FakeApiError, fakeApi } from "@/test-utils/api";
import { createMockCourse } from "@/test-utils/factories";
import { renderWithProviders, screen } from "@/test-utils/render";
import { CoursesPage } from "./CoursesPage";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

vi.mock("@tanstack/react-router", async () => ({
	...(await vi.importActual("@tanstack/react-router")),
	Link: (await import("@/test-utils/router")).MockLink,
}));

const COURSES_URL = "/api/v1/courses/";
const COURSE = createMockCourse({ title: "Теорія ігор" });

function coursePage(items: unknown[]) {
	return { items, page: 1, page_size: 10, total: items.length, total_pages: 1 };
}

function serveCourses(reply: unknown) {
	fetcherMock.mockImplementation(fakeApi({ [`GET ${COURSES_URL}`]: reply }));
}

function courseRequests() {
	return fetcherMock.mock.calls
		.map(([config]) => config)
		.filter((config) => config.url === COURSES_URL);
}

function renderPage(searchParams = "") {
	return renderWithProviders(
		<NuqsTestingAdapter searchParams={searchParams}>
			<CoursesPage />
		</NuqsTestingAdapter>,
		{
			queryClient: new QueryClient({
				defaultOptions: { queries: { retry: false } },
			}),
		},
	);
}

beforeEach(() => {
	fetcherMock.mockReset();
	serveCourses(coursePage([COURSE]));
});

describe("CoursesPage", () => {
	it("shows the error state and loads the courses on retry, keeping the search", async () => {
		serveCourses(() => {
			throw new FakeApiError(500, "Server error");
		});
		renderPage("?q=test");

		const retry = await screen.findByTestId("courses-retry-button");
		serveCourses(coursePage([COURSE]));
		await userEvent.click(retry);

		expect(await screen.findByText("Теорія ігор")).toBeInTheDocument();
		expect(screen.getByTestId(testIds.courses.searchInput)).toHaveValue("test");
	});

	it("renders the courses table with the search from the URL", async () => {
		renderPage("?q=persisted");

		expect(await screen.findByText("Теорія ігор")).toBeInTheDocument();
		expect(screen.queryByTestId("courses-error-state")).not.toBeInTheDocument();
		expect(screen.getByTestId(testIds.courses.searchInput)).toHaveValue(
			"persisted",
		);
		expect(courseRequests().at(-1)?.params).toMatchObject({
			name: "persisted",
			last_review_order: undefined,
		});
	});

	it("uses newest review sorting when explicitly selected", async () => {
		renderPage("?reviewSort=newest");

		await screen.findByText("Теорія ігор");
		expect(courseRequests().at(-1)?.params).toMatchObject({
			last_review_order: "desc",
		});
	});
});
