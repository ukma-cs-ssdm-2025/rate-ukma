import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
	InlineCourseOffering,
	StudentRatingsLight,
} from "@/lib/api/generated";
import { fakeApi, never } from "@/test-utils/api";
import { hookWrapper } from "@/test-utils/app";
import { useUserCourseRating } from "./useUserCourseRating";

const { fetcherMock } = vi.hoisted(() => ({ fetcherMock: vi.fn() }));

vi.mock("@/lib/api/apiClient", async () => ({
	...(await vi.importActual("@/lib/api/apiClient")),
	authorizedFetcher: fetcherMock,
}));

const MY_COURSES_URL = "GET /api/v1/students/me/courses/";
const COURSE_ID = "course-algebra";

function offering(
	id: string,
	rated: InlineCourseOffering["rated"] = null,
): InlineCourseOffering {
	return {
		id,
		course_id: COURSE_ID,
		year: 2025,
		season: "FALL",
		can_rate: true,
		rated,
	};
}

const RATING = {
	id: "rating-1",
	difficulty: 4,
	usefulness: 5,
	comment: "Варто",
	instructors: [],
	created_at: "2026-10-01T10:00:00Z",
	is_anonymous: false,
};

function serveMyCourses(courses: StudentRatingsLight[]) {
	fetcherMock.mockImplementation(fakeApi({ [MY_COURSES_URL]: courses }));
}

beforeEach(() => {
	fetcherMock.mockReset();
});

describe("useUserCourseRating", () => {
	it("is loading until the student's courses arrive", () => {
		// Arrange
		fetcherMock.mockImplementation(fakeApi({ [MY_COURSES_URL]: never }));

		// Act
		const { result } = renderHook(
			() => useUserCourseRating(COURSE_ID),
			hookWrapper(),
		);

		// Assert
		expect(result.current.isLoading).toBe(true);
		expect(result.current.hasAttendedCourse).toBe(false);
	});

	it("finds the rated offering among the ones the student attended", async () => {
		// Arrange
		serveMyCourses([
			{
				id: COURSE_ID,
				offerings: [offering("fall-2024"), offering("fall-2025", RATING)],
			},
		]);

		// Act
		const { result } = renderHook(
			() => useUserCourseRating(COURSE_ID),
			hookWrapper(),
		);

		// Assert
		await waitFor(() => expect(result.current.isLoading).toBe(false));
		expect(result.current).toMatchObject({
			rating: RATING,
			ratingId: "rating-1",
			ratedOffering: { id: "fall-2025" },
			selectedOffering: { id: "fall-2025" },
			hasAttendedCourse: true,
			attendedCourseId: COURSE_ID,
		});
		expect(result.current.attendedOfferings).toHaveLength(2);
	});

	it("preselects the first attended offering when nothing is rated yet", async () => {
		// Arrange
		serveMyCourses([
			{
				id: COURSE_ID,
				offerings: [offering("fall-2024"), offering("fall-2025")],
			},
		]);

		// Act
		const { result } = renderHook(
			() => useUserCourseRating(COURSE_ID),
			hookWrapper(),
		);

		// Assert
		await waitFor(() => expect(result.current.hasAttendedCourse).toBe(true));
		expect(result.current.rating).toBeNull();
		expect(result.current.ratingId).toBeUndefined();
		expect(result.current.selectedOffering?.id).toBe("fall-2024");
	});

	it("reports a course the student never took", async () => {
		// Arrange
		serveMyCourses([{ id: "course-other", offerings: [offering("x")] }]);

		// Act
		const { result } = renderHook(
			() => useUserCourseRating(COURSE_ID),
			hookWrapper(),
		);

		// Assert
		await waitFor(() => expect(result.current.isLoading).toBe(false));
		expect(result.current).toMatchObject({
			rating: null,
			ratedOffering: null,
			selectedOffering: null,
			hasAttendedCourse: false,
			attendedCourseId: undefined,
			attendedOfferings: [],
		});
	});

	it("does not ask for courses when the user is not a student", async () => {
		// Arrange
		serveMyCourses([]);

		// Act
		const { result } = renderHook(
			() => useUserCourseRating(COURSE_ID),
			hookWrapper({ isStudent: false }),
		);

		// Assert
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(result.current.hasAttendedCourse).toBe(false);
		expect(fetcherMock).not.toHaveBeenCalled();
	});

	it("treats a failed request as not attended", async () => {
		// Arrange
		fetcherMock.mockImplementation(fakeApi({}));

		// Act
		const { result } = renderHook(
			() => useUserCourseRating(COURSE_ID),
			hookWrapper(),
		);

		// Assert
		await waitFor(() => expect(result.current.isLoading).toBe(false));
		expect(result.current.hasAttendedCourse).toBe(false);
	});
});
