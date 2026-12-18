import { test as setup } from "@playwright/test";

import { deleteLeftoverE2eRatings } from "./framework/rating-api";

setup("delete e2e ratings an earlier run left behind", async ({ page }) => {
	await page.goto("/");
	await deleteLeftoverE2eRatings(page);
});
