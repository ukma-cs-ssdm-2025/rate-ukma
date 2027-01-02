import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { AxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RatingRead, RatingsWithUserList } from "@/lib/api/generated";
import { fakeApi, never } from "@/test-utils/api";
import { createTestQueryClient } from "@/test-utils/app";
import { useInfiniteScrollRatings } from "./useInfiniteScrollRatings";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

const COURSE_ID = "5b0a3c1e-2f4d-4a8b-9c6e-1d2f3a4b5c6d";
const RATINGS_URL = `GET /api/v1/courses/${COURSE_ID}/ratings/`;

function rating(comment: string): RatingRead {
	return {
		id: `rating-${comment}`,
		student_id: null,
		student_name: null,
		student_avatar_url: null,
		course: COURSE_ID,
		course_offering: "offering-1",
		course_offering_term: "FALL",
		course_offering_year: 2025,
		difficulty: 3,
		usefulness: 4,
		comment,
		instructor: null,
		instructors: [],
		is_anonymous: true,
		created_at: "2026-10-01T10:00:00Z",
		upvotes: 0,
		downvotes: 0,
		viewer_vote: null,
		comments_count: 0,
		comment_authors: [],
	};
}

function serveReviews(
	comments: readonly string[],
	{ mine }: { mine?: string } = {},
) {
	const seen: Record<string, unknown>[] = [];
	fetcherMock.mockImplementation(
		fakeApi({
			[RATINGS_URL]: (config: AxiosRequestConfig): RatingsWithUserList => {
				const params = config.params as {
					page: number;
					page_size: number;
				};
				seen.push(config.params as Record<string, unknown>);
				const start = (params.page - 1) * params.page_size;
				const totalPages = Math.max(
					1,
					Math.ceil(comments.length / params.page_size),
				);
				return {
					items: {
						ratings: comments
							.slice(start, start + params.page_size)
							.map((comment) => rating(comment)),
						user_ratings: mine ? [rating(mine)] : [],
					},
					filters: {},
					page: params.page,
					page_size: params.page_size,
					total: comments.length,
					total_pages: totalPages,
					next_page: params.page < totalPages ? params.page + 1 : null,
					previous_page: params.page > 1 ? params.page - 1 : null,
				};
			},
		}),
	);
	return seen;
}

let scrollIntoView: (() => void) | undefined;

function Reviews(
	props: Readonly<Parameters<typeof useInfiniteScrollRatings>[1]>,
) {
	const {
		allRatings,
		userRating,
		totalRatings,
		hasMoreRatings,
		isLoading,
		isFetchingNextPage,
		loaderRef,
	} = useInfiniteScrollRatings(COURSE_ID, props);
	if (isLoading) {
		return <p>Завантаження…</p>;
	}
	return (
		<div>
			<p>{`Усього: ${totalRatings ?? "?"}`}</p>
			{userRating ? <p>{`Мій відгук: ${userRating.comment}`}</p> : null}
			<ul>
				{allRatings.map((item) => (
					<li key={item.id}>{item.comment}</li>
				))}
			</ul>
			{isFetchingNextPage ? <p>Довантаження…</p> : null}
			{hasMoreRatings ? <div ref={loaderRef}>Ще відгуки</div> : null}
		</div>
	);
}

function renderReviews(props?: Parameters<typeof useInfiniteScrollRatings>[1]) {
	return render(
		<QueryClientProvider client={createTestQueryClient()}>
			<Reviews {...props} />
		</QueryClientProvider>,
	);
}

function shown() {
	return screen.queryAllByRole("listitem").map((item) => item.textContent);
}

const TWELVE = Array.from({ length: 12 }, (_, index) => `Відгук ${index + 1}`);

beforeEach(() => {
	fetcherMock.mockReset();
	scrollIntoView = undefined;
	vi.mocked(globalThis.IntersectionObserver).mockImplementation(function (
		callback: IntersectionObserverCallback,
	) {
		scrollIntoView = () =>
			callback(
				[{ isIntersecting: true } as IntersectionObserverEntry],
				{} as IntersectionObserver,
			);
		return {
			observe: vi.fn(),
			unobserve: vi.fn(),
			disconnect: vi.fn(),
			root: null,
			rootMargin: "",
			thresholds: [],
			takeRecords: () => [],
		};
	});
});

afterEach(() => {
	vi.mocked(globalThis.IntersectionObserver).mockClear();
});

describe("useInfiniteScrollRatings", () => {
	it("is loading until the first page arrives", () => {
		// Arrange
		fetcherMock.mockImplementation(fakeApi({ [RATINGS_URL]: never }));

		// Act
		renderReviews();

		// Assert
		expect(screen.getByText("Завантаження…")).toBeInTheDocument();
	});

	it("shows nothing to load for a course with no reviews", async () => {
		// Arrange
		serveReviews([]);

		// Act
		renderReviews();

		// Assert
		expect(await screen.findByText("Усього: 0")).toBeInTheDocument();
		expect(shown()).toEqual([]);
		expect(screen.queryByText("Ще відгуки")).toBeNull();
	});

	it("shows the first page and the total", async () => {
		// Arrange
		serveReviews(TWELVE);

		// Act
		renderReviews();

		// Assert
		expect(await screen.findByText("Усього: 12")).toBeInTheDocument();
		expect(shown()).toEqual(TWELVE.slice(0, 10));
		expect(screen.getByText("Ще відгуки")).toBeInTheDocument();
	});

	it("loads the next page when the loader scrolls into view, then stops", async () => {
		// Arrange
		serveReviews(TWELVE);
		renderReviews();
		await screen.findByText("Ще відгуки");

		// Act
		act(() => scrollIntoView?.());

		// Assert
		await waitFor(() => expect(shown()).toEqual(TWELVE));
		expect(screen.queryByText("Ще відгуки")).toBeNull();
	});

	it("pulls the viewer's own review out of the list when asked", async () => {
		// Arrange
		const seen = serveReviews(["Відгук 1"], { mine: "Мій чесний відгук" });

		// Act
		renderReviews({ separateCurrentUser: true, timeOrder: "asc", pageSize: 5 });

		// Assert
		expect(
			await screen.findByText("Мій відгук: Мій чесний відгук"),
		).toBeInTheDocument();
		expect(seen[0]).toMatchObject({
			page: 1,
			page_size: 5,
			separate_current_user: true,
			time_order: "asc",
		});
	});

	it("shows no list when the request fails", async () => {
		// Arrange
		fetcherMock.mockImplementation(fakeApi({}));

		// Act
		renderReviews();

		// Assert
		expect(await screen.findByText("Усього: ?")).toBeInTheDocument();
		expect(shown()).toEqual([]);
	});
});
