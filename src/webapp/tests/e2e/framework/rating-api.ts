import type { Page, Response as PlaywrightResponse } from "@playwright/test";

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
	const response = await page.request.delete(
		`${apiOrigin}/api/v1/courses/${courseId}/ratings/${ratingId}/`,
		{ headers: await getUnsafeRequestHeaders(page, apiOrigin) },
	);

	if (!response.ok() && response.status() !== 404) {
		throw new Error(`Rating cleanup failed with HTTP ${response.status()}`);
	}
}

async function getUnsafeRequestHeaders(
	page: Page,
	apiOrigin: string,
): Promise<Record<string, string>> {
	let csrfToken = await getCsrfToken(page, apiOrigin);

	if (!csrfToken) {
		const response = await page.request.get(`${apiOrigin}/api/v1/auth/csrf/`);
		if (!response.ok()) {
			throw new Error(
				`CSRF token request failed with HTTP ${response.status()}`,
			);
		}
		csrfToken = await getCsrfToken(page, apiOrigin);
	}

	return {
		"X-Requested-With": "XMLHttpRequest",
		...(csrfToken ? { "X-CSRFToken": decodeURIComponent(csrfToken) } : {}),
	};
}

async function getCsrfToken(
	page: Page,
	apiOrigin: string,
): Promise<string | undefined> {
	const cookies = await page.context().cookies(apiOrigin);
	return cookies.find((cookie) => cookie.name === "csrftoken")?.value;
}
