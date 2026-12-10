import type { Page, Response as PlaywrightResponse } from "@playwright/test";

import type { StudentRatingsDetailed } from "@/lib/api/generated";

export function isRatingCreateResponse(response: PlaywrightResponse): boolean {
	if (response.request().method() !== "POST") {
		return false;
	}

	const pathname = new URL(response.url()).pathname;
	return /^\/api\/v1\/courses\/[0-9a-fA-F-]{36}\/ratings\/$/.test(pathname);
}

export async function deleteRatingViaApi(
	page: Page,
	apiOrigin: string,
	courseId: string,
	ratingId: string,
): Promise<void> {
	if (!page.url().startsWith("http")) {
		await page.goto("/");
	}
	const status = await page.evaluate(
		async ({ origin, url }) => {
			const readToken = () =>
				document.cookie
					.split("; ")
					.find((entry) => entry.startsWith("csrftoken="))
					?.slice("csrftoken=".length);
			if (!readToken()) {
				await fetch(`${origin}/api/v1/auth/csrf/`, { credentials: "include" });
			}
			const token = readToken();
			const response = await fetch(url, {
				method: "DELETE",
				credentials: "include",
				headers: {
					"X-Requested-With": "XMLHttpRequest",
					...(token ? { "X-CSRFToken": decodeURIComponent(token) } : {}),
				},
			});
			return response.status;
		},
		{
			origin: apiOrigin,
			url: `${apiOrigin}/api/v1/courses/${courseId}/ratings/${ratingId}/`,
		},
	);

	if (status >= 300 && status !== 404) {
		throw new Error(`Rating cleanup failed with HTTP ${status}`);
	}
}

export async function deleteLeftoverE2eRatings(page: Page): Promise<void> {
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
