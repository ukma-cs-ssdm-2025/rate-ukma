import type { ReactNode } from "react";

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HelmetProvider } from "react-helmet-async";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FollowUpRating } from "@/features/ratings/RatingContinuationContext";
import { RatingContinuationContext } from "@/features/ratings/RatingContinuationContext";
import { useUserCourseRating } from "@/features/ratings/hooks/useUserCourseRating";
import {
	useCoursesOfferingsList,
	useCoursesRetrieve,
} from "@/lib/api/generated";
import { AppMetadataDefaults } from "@/lib/app-metadata";
import { sendProductEvent } from "@/lib/events/sendProductEvent";
import { DEFAULT_PAGE_TITLE } from "@/lib/site-metadata";
import { Route } from "./courses.$courseId";

vi.mock("@tanstack/react-router", () => ({
	createFileRoute: () => (options: object) => ({
		...options,
		useParams: () => ({ courseId: "course-1" }),
	}),
}));

vi.mock("@/components/Layout", () => ({
	default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/ui/ExpandableText", () => ({
	ExpandableText: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/ui/Skeleton", () => ({
	Skeleton: () => <div data-testid="skeleton" />,
}));

vi.mock("@/features/course-offerings/components/CourseAbout", () => ({
	CourseAbout: () => <div data-testid="course-about" />,
	CourseAboutSkeleton: () => null,
	offeringLoad: () => ({ credits: null, weeklyHours: null }),
}));

vi.mock("@/features/course-offerings/components/CourseCazRecords", () => ({
	CourseCazRecords: () => <div data-testid="course-offerings" />,
	getLatestOffering: vi.fn(() => undefined),
	getLatestOfferingTerms: vi.fn(() => []),
}));

vi.mock("@/features/courses/components/CourseDetailsHeader", () => ({
	CourseDetailsHeader: ({ title }: { title: string }) => (
		<div data-testid="course-header">{title}</div>
	),
	CourseDetailsHeaderSkeleton: () => (
		<div data-testid="course-header-skeleton" />
	),
}));

vi.mock("@/features/courses/components/CourseStatsCards", () => ({
	CourseStatsHero: () => <div data-testid="course-stats" />,
	CourseStatsHeroSkeleton: () => <div data-testid="course-stats-skeleton" />,
}));

vi.mock("@/features/ratings/components/CourseRatingsList", () => ({
	CourseRatingsList: ({
		onEditUserRating,
	}: {
		onEditUserRating: () => void;
	}) => (
		<div data-testid="course-ratings">
			<button type="button" onClick={onEditUserRating}>
				Редагувати
			</button>
		</div>
	),
	CourseRatingsHeaderSkeleton: () => null,
	CourseRatingsListSkeleton: () => (
		<div data-testid="course-ratings-skeleton" />
	),
}));

vi.mock("@/features/ratings/components/DeleteRatingDialog", () => ({
	DeleteRatingDialog: () => null,
}));

vi.mock("@/features/ratings/components/RatingSuggestionPrompt", () => ({
	RatingSuggestionPrompt: () => null,
}));

vi.mock("@/features/ratings/components/RatingModal", () => ({
	RatingModal: () => null,
}));

vi.mock("@/lib/auth/withAuth", () => ({
	withAuth: <P extends object>(Component: React.ComponentType<P>) => Component,
}));

vi.mock("@/lib/api/generated", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/api/generated")>()),
	useCoursesRetrieve: vi.fn(),
	useCoursesOfferingsList: vi.fn(),
}));

vi.mock("@/lib/events/sendProductEvent", () => ({
	sendProductEvent: vi.fn(),
}));

vi.mock("@/features/ratings/hooks/useUserCourseRating", () => ({
	useUserCourseRating: vi.fn(),
}));

describe("CourseDetailsRoute", () => {
	const CourseDetailsRouteComponent = (
		Route as unknown as {
			component: React.ComponentType;
		}
	).component;
	const renderWithMetadata = (showCourse = true) =>
		render(
			<HelmetProvider>
				<AppMetadataDefaults />
				{showCourse ? <CourseDetailsRouteComponent /> : null}
			</HelmetProvider>,
		);

	beforeEach(() => {
		document.title = DEFAULT_PAGE_TITLE;
		vi.mocked(sendProductEvent).mockClear();

		vi.mocked(useCoursesRetrieve).mockReturnValue({
			data: {
				title: "Основи фреймворків",
				specialities: [],
				department_name: "",
				faculty_name: "",
				description: "",
				avg_difficulty: null,
				avg_usefulness: null,
				ratings_count: null,
			},
			isLoading: false,
			isError: false,
		} as unknown as ReturnType<typeof useCoursesRetrieve>);

		vi.mocked(useCoursesOfferingsList).mockReturnValue({
			data: {
				course_offerings: [],
			},
			isLoading: false,
			isError: false,
		} as unknown as ReturnType<typeof useCoursesOfferingsList>);

		vi.mocked(useUserCourseRating).mockReturnValue({
			rating: null,
			ratingId: null,
			ratedOffering: null,
			attendedOfferings: [],
			hasAttendedCourse: false,
			selectedOffering: null,
			attendedCourseId: null,
			isLoading: false,
		} as unknown as ReturnType<typeof useUserCourseRating>);
	});

	it("sets the document title to the course title", async () => {
		renderWithMetadata();

		await waitFor(() => {
			expect(document.title).toBe("Основи фреймворків | Rate UKMA");
		});
	});

	it("restores the default title when the page unmounts", async () => {
		const { rerender } = renderWithMetadata();

		await waitFor(() => {
			expect(document.title).toBe("Основи фреймворків | Rate UKMA");
		});

		rerender(
			<HelmetProvider>
				<AppMetadataDefaults />
			</HelmetProvider>,
		);

		expect(document.title).toBe(DEFAULT_PAGE_TITLE);
	});

	describe("rating form events", () => {
		const OFFERING = { id: "offering-1", can_rate: true, rated: null };
		const COURSE_PAGE_OPENED = {
			name: "rating_form_opened",
			page: "/courses/$courseId",
			course: "course-1",
		};

		const attendCourse = (rated: object | null = null) => {
			vi.mocked(useUserCourseRating).mockReturnValue({
				rating: null,
				ratingId: null,
				ratedOffering: rated ? { ...OFFERING, rated } : null,
				attendedOfferings: [OFFERING],
				hasAttendedCourse: true,
				selectedOffering: OFFERING,
				attendedCourseId: "course-1",
				isLoading: false,
			} as unknown as ReturnType<typeof useUserCourseRating>);
		};

		it("reports the form opened from the rate button", async () => {
			// Arrange
			attendCourse();
			renderWithMetadata();

			// Act
			await userEvent.click(
				screen.getByRole("button", { name: "Оцінити дисципліну" }),
			);

			// Assert
			expect(sendProductEvent).toHaveBeenCalledOnce();
			expect(sendProductEvent).toHaveBeenCalledWith({
				...COURSE_PAGE_OPENED,
				source: "course_page",
			});
		});

		it("reports the form opened to edit the user's rating", async () => {
			// Arrange
			attendCourse({ id: "rating-1" });
			renderWithMetadata();

			// Act
			await userEvent.click(screen.getByRole("button", { name: "Редагувати" }));

			// Assert
			expect(sendProductEvent).toHaveBeenCalledOnce();
			expect(sendProductEvent).toHaveBeenCalledWith({
				...COURSE_PAGE_OPENED,
				name: "rating_edit_opened",
				source: "course_page",
			});
		});

		const renderWithFollowUp = (cancelFollowUp = vi.fn()) => {
			const followUp: FollowUpRating = {
				course_id: "course-1",
				course_offering_id: "offering-1",
				course_title: "Основи фреймворків",
				semester: { year: 2026, season: "SPRING" },
				ratings_count: 0,
				isAnonymous: false,
				status: "requested",
			};
			render(
				<HelmetProvider>
					<RatingContinuationContext.Provider
						value={{
							complete: vi.fn(),
							followUp,
							beginFollowUp: vi.fn(),
							cancelFollowUp,
						}}
					>
						<CourseDetailsRouteComponent />
					</RatingContinuationContext.Provider>
				</HelmetProvider>,
			);
		};

		it("reports the form opened for the follow-up after a review", () => {
			// Arrange
			attendCourse();

			// Act
			renderWithFollowUp();

			// Assert
			expect(sendProductEvent).toHaveBeenCalledOnce();
			expect(sendProductEvent).toHaveBeenCalledWith({
				...COURSE_PAGE_OPENED,
				source: "after_review",
			});
		});

		it("cancels the follow-up without an event when the course fails to load", () => {
			// Arrange
			attendCourse();
			vi.mocked(useCoursesRetrieve).mockReturnValue({
				data: undefined,
				isLoading: false,
				isError: true,
			} as unknown as ReturnType<typeof useCoursesRetrieve>);
			const cancelFollowUp = vi.fn();

			// Act
			renderWithFollowUp(cancelFollowUp);

			// Assert
			expect(sendProductEvent).not.toHaveBeenCalled();
			expect(cancelFollowUp).toHaveBeenCalledOnce();
		});
	});
});
