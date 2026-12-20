import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AxiosRequestConfig } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CourseAnalytics } from "@/lib/api/generated";
import { FakeApiError, fakeApi, never } from "@/test-utils/api";
import {
	FLAGS_URL,
	flags,
	renderApp,
	SESSION_URL,
	signedIn,
} from "@/test-utils/app";
import { createMockFilterOptions } from "@/test-utils/factories";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

const ANALYTICS_URL = "GET /api/v1/analytics/";

const ALGEBRA: CourseAnalytics = {
	id: "course-algebra",
	name: "Алгебра",
	avg_usefulness: 4.2,
	avg_difficulty: 3.1,
	ratings_count: 9,
	faculty_name: "Факультет інформатики",
};

function serve(analytics: (config: AxiosRequestConfig) => unknown) {
	fetcherMock.mockImplementation(
		fakeApi({
			[SESSION_URL]: signedIn(),
			[FLAGS_URL]: flags(),
			"GET /api/v1/notifications/unread-count/": { count: 0 },
			"GET /api/v1/courses/filter-options/": createMockFilterOptions(),
			[ANALYTICS_URL]: analytics,
		}),
	);
}

beforeEach(() => {
	fetcherMock.mockReset();
	globalThis.history.replaceState(null, "", "/explore");
});

describe("/explore", () => {
	it("asks the user to change filters when no course has scores", async () => {
		// Arrange
		serve(() => [{ ...ALGEBRA, avg_usefulness: null, avg_difficulty: null }]);

		// Act
		renderApp("/explore");

		// Assert
		expect(await screen.findByText("Немає даних")).toBeInTheDocument();
		expect(
			screen.getByText("Змініть фільтри, щоб побачити дисципліни"),
		).toBeInTheDocument();
	});

	it("shows neither the chart nor an empty state while the data loads", async () => {
		// Arrange
		serve(never);

		// Act
		renderApp("/explore");

		// Assert
		expect(
			await screen.findByRole("button", { name: "Відкрити фільтри" }),
		).toBeInTheDocument();
		expect(screen.queryByText("Немає даних")).toBeNull();
		expect(screen.queryByText("Не вдалося завантажити діаграму")).toBeNull();
	});

	it("recovers from a failed load on retry", async () => {
		// Arrange
		let fail = true;
		serve(() => {
			if (fail) {
				throw new FakeApiError(500, "Server Error");
			}
			return [];
		});
		const user = userEvent.setup();
		renderApp("/explore");
		await screen.findByText("Не вдалося завантажити діаграму");
		fail = false;

		// Act
		await user.click(screen.getByRole("button", { name: "Спробувати знову" }));

		// Assert
		expect(await screen.findByText("Немає даних")).toBeInTheDocument();
		expect(screen.queryByText("Не вдалося завантажити діаграму")).toBeNull();
	});

	it("applies filters from the URL and counts them on the filter button", async () => {
		// Arrange
		const requests: AxiosRequestConfig["params"][] = [];
		serve((config) => {
			requests.push(config.params);
			return [ALGEBRA];
		});

		// Act
		renderApp("/explore?term=FALL&q=алг");

		// Assert
		expect(
			await screen.findByRole("button", {
				name: "Відкрити фільтри (1 активних)",
			}),
		).toBeInTheDocument();
		await waitFor(() =>
			expect(requests.at(-1)).toMatchObject({
				name: "алг",
				semester_terms: ["FALL"],
			}),
		);
		expect(screen.getByRole("link", { name: "Таблиця" })).toHaveAttribute(
			"href",
			"/?term=FALL&q=%D0%B0%D0%BB%D0%B3",
		);
	});

	it.each([
		{
			url: "/explore?diff=2-4&use=1-3&faculty=fac-1&dept=dep-1",
			sent: {
				avg_difficulty_min: 2,
				avg_difficulty_max: 4,
				avg_usefulness_min: undefined,
				avg_usefulness_max: 3,
				faculty: "fac-1",
				department: "dep-1",
			},
		},
		{
			url: "/explore?year=2024&credits=3-6",
			sent: { semester_year: "2024", credits_min: 3, credits_max: 6 },
		},
		{
			url: "/explore?credits=3-6",
			sent: { credits_min: undefined, credits_max: undefined },
		},
		{
			url: "/explore",
			sent: {
				avg_difficulty_min: undefined,
				avg_difficulty_max: undefined,
				avg_usefulness_min: undefined,
				avg_usefulness_max: undefined,
				faculty: undefined,
				department: undefined,
			},
		},
	])(
		"asks the API for $url with only the narrowed filters",
		async ({ url, sent }) => {
			// Arrange
			const requests: AxiosRequestConfig["params"][] = [];
			serve((config) => {
				requests.push(config.params);
				return [ALGEBRA];
			});

			// Act
			renderApp(url);

			// Assert
			await waitFor(() => expect(requests.length).toBeGreaterThan(0));
			for (const [key, value] of Object.entries(sent)) {
				expect(requests.at(-1)?.[key]).toBe(value);
			}
		},
	);

	it("opens the filters panel", async () => {
		// Arrange
		serve(() => [ALGEBRA]);
		const user = userEvent.setup();
		renderApp("/explore");

		// Act
		await user.click(
			await screen.findByRole("button", { name: "Відкрити фільтри" }),
		);

		// Assert
		const panel = screen.getByRole("dialog", { name: "Фільтри дисциплін" });
		expect(within(panel).getAllByText(/Факультет/).length).toBeGreaterThan(0);
	});
});
