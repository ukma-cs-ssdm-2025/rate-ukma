import { defineConfig } from "@playwright/test";

/**
 * A slow, captioned walkthrough of the main student scenario on a seeded local
 * app. Started by `scripts/demo.sh`; see tests/demo/README.md.
 */
export default defineConfig({
	testDir: "./tests/demo",
	reporter: [["list"]],
	timeout: 10 * 60_000,
	workers: 1,
	outputDir: process.env.DEMO_VIDEO_DIR ?? "test-results/demo",
	use: {
		baseURL: process.env.DEMO_BASE_URL ?? "http://localhost:3100",
		headless: process.env.DEMO_HEADLESS === "1",
		locale: "uk-UA",
		timezoneId: "Europe/Kyiv",
		colorScheme: "light",
		viewport: { width: 1440, height: 900 },
		launchOptions: {
			args: ["--window-size=1440,1000"],
			// A Chromium of your own; unset, Playwright uses the one it installed.
			executablePath: process.env.DEMO_CHROMIUM || undefined,
		},
	},
});
