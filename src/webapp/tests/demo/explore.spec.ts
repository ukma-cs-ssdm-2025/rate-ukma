import { test } from "@playwright/test";

import { quickSignIn } from "./demo-kit";
import { guideScript, waitForClose } from "./guide";

const USERNAME = process.env.DEMO_USERNAME ?? "student";
const PASSWORD = process.env.DEMO_PASSWORD ?? "student";
const AUTOLOGIN = process.env.DEMO_AUTOLOGIN === "1";

test("Rate UKMA: самостійна перевірка", async ({ page }) => {
	test.setTimeout(0);
	await page.context().addInitScript(guideScript(USERNAME, PASSWORD));
	await page.context().addInitScript(() => {
		try {
			localStorage.setItem("rate-ukma-theme", "light");
		} catch {
			/* storage blocked */
		}
	});
	if (AUTOLOGIN) {
		await quickSignIn(page, USERNAME, PASSWORD);
	} else {
		await page.goto("/login");
	}
	// The run ends when the person closes the browser window.
	await waitForClose(page);
});
