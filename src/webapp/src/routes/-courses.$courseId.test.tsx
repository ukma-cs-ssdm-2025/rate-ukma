import type { ComponentType, ReactNode } from "react";

import { QueryClient } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { HelmetProvider } from "react-helmet-async";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FollowUpRating } from "@/features/ratings/RatingContinuationContext";
import { RatingContinuationContext } from "@/features/ratings/RatingContinuationContext";
import { AppMetadataDefaults } from "@/lib/app-metadata";
import { DEFAULT_PAGE_TITLE } from "@/lib/site-metadata";
import { FakeApiError, fakeApi } from "@/test-utils/api";
import { renderWithProviders, screen, waitFor } from "@/test-utils/render";
import { Route } from "./courses.$courseId";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

vi.mock("@tanstack/react-router", async () => ({
	...(await vi.importActual("@tanstack/react-router")),
	createFileRoute: () => (options: object) => ({
		...options,
		useParams: () => ({ courseId: "course-1" }),
	}),
	Link: (await import("@/test-utils/router")).MockLink,
}));

const CourseDetailsRoute = (Route as unknown as { component: ComponentType })
	.component;

const COURSE = {
	id: "course-1",
	title: "Основи фреймворків",
	specialities: [],
	department_name: "",
	faculty_name: "",
	description: "",
	avg_difficulty: null,
	avg_usefulness: null,
	ratings_count: null,
};
const OFFERING = {
	id: "offering-1",
	course_id: "course-1",
	year: 2026,
	season: "SPRING",
	can_rate: true,
	rated: null,
};
const MY_RATING = {
	id: "rating-1",
	difficulty: 3,
	usefulness: 4,
	comment: "",
	is_anonymous: false,
};
const COURSE_PAGE_OPENED = {
	name: "rating_form_opened",
	page: "/courses/$courseId",
	course: "course-1",
};

function serve({
	attended = true,
	rated = false,
	courseFails = false,
}: { attended?: boolean; rated?: boolean; courseFails?: boolean } = {}) {
	fetcherMock.mockImplementation(
		fakeApi({
			"GET /api/v1/courses/course-1/": () => {
				if (courseFails) {
					throw new FakeApiError(500, "Server error");
				}
				return COURSE;
			},
			"GET /api/v1/courses/course-1/offerings/": { course_offerings: [] },
			"GET /api/v1/courses/course-1/ratings/": {
				items: { ratings: [], user_ratings: [] },
				page: 1,
				page_size: 10,
				total: 0,
				total_pages: 0,
			},
			"GET /api/v1/students/me/courses/": attended
				? [
						{
							id: "course-1",
							offerings: [{ ...OFFERING, rated: rated ? MY_RATING : null }],
						},
					]
				: [],
			"POST /api/v1/events/": undefined,
		}),
	);
}

function eventsSent() {
	return fetcherMock.mock.calls
		.map(([config]) => config)
		.filter((config) => config.url === "/api/v1/events/")
		.map((config) => config.data);
}

function renderPage(ui: ReactNode = <CourseDetailsRoute />) {
	return renderWithProviders(<HelmetProvider>{ui}</HelmetProvider>, {
		auth: { isStudent: true },
		queryClient: new QueryClient({
			defaultOptions: { queries: { retry: false } },
		}),
	});
}

function renderWithFollowUp(cancelFollowUp = vi.fn()) {
	const followUp: FollowUpRating = {
		course_id: "course-1",
		course_offering_id: "offering-1",
		course_title: "Основи фреймворків",
		semester: { year: 2026, season: "SPRING" },
		ratings_count: 0,
		isAnonymous: false,
		status: "requested",
	};
	renderPage(
		<RatingContinuationContext.Provider
			value={{
				complete: vi.fn(),
				followUp,
				beginFollowUp: vi.fn(),
				cancelFollowUp,
			}}
		>
			<CourseDetailsRoute />
		</RatingContinuationContext.Provider>,
	);
}

beforeEach(() => {
	document.title = DEFAULT_PAGE_TITLE;
	fetcherMock.mockReset();
	serve();
});

describe("CourseDetailsRoute", () => {
	it("sets the document title to the course title", async () => {
		renderPage(
			<>
				<AppMetadataDefaults />
				<CourseDetailsRoute />
			</>,
		);

		await waitFor(() => {
			expect(document.title).toBe("Основи фреймворків | Rate UKMA");
		});
	});

	describe("rating form events", () => {
		it("reports the form opened from the rate button", async () => {
			renderPage();

			await userEvent.click(
				await screen.findByRole("button", { name: "Оцінити дисципліну" }),
			);

			await waitFor(() =>
				expect(eventsSent()).toEqual([
					{ ...COURSE_PAGE_OPENED, source: "course_page" },
				]),
			);
		});

		it("reports the form opened to edit the user's rating", async () => {
			serve({ rated: true });
			renderPage();

			await userEvent.click(
				await screen.findByRole("button", { name: "Редагувати оцінку" }),
			);

			await waitFor(() =>
				expect(eventsSent()).toEqual([
					{
						...COURSE_PAGE_OPENED,
						name: "rating_edit_opened",
						source: "course_page",
					},
				]),
			);
		});

		it("reports the form opened for the follow-up after a review", async () => {
			renderWithFollowUp();

			await waitFor(() =>
				expect(eventsSent()).toEqual([
					{ ...COURSE_PAGE_OPENED, source: "after_review" },
				]),
			);
		});

		it("cancels the follow-up without an event when the course fails to load", async () => {
			serve({ courseFails: true });
			const cancelFollowUp = vi.fn();

			renderWithFollowUp(cancelFollowUp);

			await waitFor(() => expect(cancelFollowUp).toHaveBeenCalledOnce());
			expect(eventsSent()).toEqual([]);
		});
	});
});
