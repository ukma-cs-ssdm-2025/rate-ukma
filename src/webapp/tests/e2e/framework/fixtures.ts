import { test as base, expect } from "@playwright/test";
import type { APIRequestContext, Page } from "@playwright/test";

import type {
	StudentRatingsDetailed,
	CourseList,
	CourseListResponse,
	PersonalPlan,
} from "@/lib/api/generated";
import { testIds } from "@/lib/test-ids";
import { CourseDetailsPage } from "../courses/course-details.page";
import { CoursePlanControls } from "../personal-plan/course-plan.component";
import { MyRatingsPage } from "../ratings/my-ratings.page";
import { setFeatureFlagOverride } from "../shared/feature-flags";
import { deleteRatingViaApi, isRatingCreateResponse } from "./rating-api";
import { RatingModal } from "../shared/rating-modal.component";
import type { RateFlow } from "../shared/rating-modal.component";

export interface RatingCleanup {
	markCreated(): void;
}

interface Options {
	rateFlow: RateFlow | undefined;
}

interface Fixtures {
	coursePage: CourseDetailsPage;
	myRatingsPage: MyRatingsPage;
	ratingModal: RatingModal;
	ratingCleanup: RatingCleanup;
	courseWithoutRatings: CourseList;
	coursePlan: CoursePlanControls;
	unplannedCourse: CourseList;
	rateFlowOverride: void;
	createdRatingsSweep: void;
}

export const test = base.extend<Fixtures & Options>({
	rateFlow: [undefined, { option: true }],
	rateFlowOverride: [
		async ({ page, rateFlow }, use) => {
			if (rateFlow) {
				await setFeatureFlagOverride(page, "fe_rate_flow", rateFlow === "on");
			}
			await use();
		},
		{ auto: true },
	],
	createdRatingsSweep: [
		async ({ page }, use) => {
			await deleteLeftoverE2eRatings(page);
			const created: Promise<void>[] = [];
			const sweep: (() => Promise<void>)[] = [];
			page.on("response", (response) => {
				if (!isRatingCreateResponse(response) || !response.ok()) {
					return;
				}
				created.push(
					response.json().then((body: { id?: string }) => {
						const url = new URL(response.url());
						const courseId = url.pathname.split("/")[4];
						if (body.id) {
							const ratingId = body.id;
							sweep.push(() =>
								deleteRatingViaApi(page, url.origin, courseId, ratingId),
							);
						}
					}),
				);
			});
			await use();
			await Promise.allSettled(created);
			for (const remove of sweep) {
				await remove();
			}
		},
		{ auto: true, timeout: 30_000 },
	],
	coursePage: async ({ page }, use) => {
		await use(new CourseDetailsPage(page));
	},
	myRatingsPage: async ({ page }, use) => {
		await use(new MyRatingsPage(page));
	},
	ratingModal: async ({ page, rateFlow }, use) => {
		await use(new RatingModal(page, rateFlow));
	},
	courseWithoutRatings: async ({ request }, use) => {
		const coursesPage = async (page: number) => {
			const response = await request.get("/api/v1/courses/", {
				params: { last_review_order: "desc", page_size: 100, page },
			});
			if (!response.ok()) {
				throw new Error(
					`Course list request failed with HTTP ${response.status()}`,
				);
			}
			return (await response.json()) as CourseListResponse;
		};
		const { total_pages } = await coursesPage(1);
		const { items } = await coursesPage(Math.max(total_pages, 1));
		const course = items.find((item) => item.ratings_count === 0);
		if (!course) {
			test.skip(
				true,
				"The API returned no course without ratings, so the no-ratings checks cannot run.",
			);
			return;
		}
		await use(course);
	},
	coursePlan: async ({ page }, use) => {
		await use(new CoursePlanControls(page));
	},
	unplannedCourse: async ({ request, coursePlan }, use) => {
		const course = await findUnplannedCourse(request);
		await use(course);
		await coursePlan.removeIfPlanned(course.id);
	},
	ratingCleanup: async ({ page, coursePage }, use) => {
		let created = false;
		await use({
			markCreated: () => {
				created = true;
			},
		});
		if (!created) {
			return;
		}
		await closeRatingModal(page);
		await coursePage.deleteUserRating();
		await coursePage.expectNoUserRating();
	},
});

export { expect };

async function findUnplannedCourse(
	request: APIRequestContext,
): Promise<CourseList> {
	const planResponse = await request.get("/api/v1/students/me/plan/");
	if (!planResponse.ok()) {
		throw new Error(`Plan request failed with HTTP ${planResponse.status()}`);
	}
	const years = ((await planResponse.json()) as PersonalPlan).plan_years ?? [];
	const openYear = years.find((year) => year.year_status !== "done");
	const startYear = openYear?.academic_year_start;
	if (!startYear) {
		throw new Error("The plan has no study year left to add a course to");
	}
	const planned = years
		.flatMap((year) => year.semesters ?? [])
		.flatMap((semester) => [
			...(semester.main ?? []),
			...(semester.backup ?? []),
		]);
	const plannedIds = new Set(planned.map((course) => course.course_id));
	const plannedTitles = new Set(planned.map((course) => course.title));

	const coursesResponse = await request.get("/api/v1/courses/", {
		params: {
			semester_year: `${startYear}–${startYear + 1}`,
			semester_terms: "FALL",
			page_size: 100,
		},
	});
	if (!coursesResponse.ok()) {
		throw new Error(
			`Course list request failed with HTTP ${coursesResponse.status()}`,
		);
	}
	const { items } = (await coursesResponse.json()) as CourseListResponse;
	const course = items.find(
		(item) => !plannedIds.has(item.id) && !plannedTitles.has(item.title),
	);
	if (!course) {
		throw new Error("Every offered course is already in the plan");
	}
	return course;
}

async function closeRatingModal(page: Page): Promise<void> {
	const modal = page.getByTestId(testIds.rating.modal);
	for (let attempt = 0; attempt < 2 && (await modal.isVisible()); attempt++) {
		await page.keyboard.press("Escape");
	}
	await modal.waitFor({ state: "hidden" });
}

async function deleteLeftoverE2eRatings(page: Page): Promise<void> {
	const response = await page.request.get("/api/v1/students/me/grades/");
	if (!response.ok()) {
		throw new Error(`Grades request failed with HTTP ${response.status()}`);
	}
	const origin = new URL(response.url()).origin;
	const grades = (await response.json()) as StudentRatingsDetailed[];
	for (const grade of grades) {
		if (grade.rated?.comment?.startsWith("e2e:")) {
			await deleteRatingViaApi(page, origin, grade.course_id, grade.rated.id);
		}
	}
}
