import { defineConfig } from "@playwright/test";

const FIXED_FRAME =
	Boolean(process.env.DEMO_VIDEO_DIR) || process.env.DEMO_HEADLESS === "1";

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
		// A recording keeps a fixed 1440x900 frame. On screen the page follows the
		// window instead: macOS shrinks a window that does not fit (a 14" MacBook
		// leaves about 820 px), and a fixed 900 px page would hide its bottom edge,
		// captions included, below the window.
		viewport: FIXED_FRAME ? { width: 1440, height: 900 } : null,
		launchOptions: {
			args: ["--window-size=1440,900"],
			// A Chromium of your own; unset, Playwright uses the one it installed.
			executablePath: process.env.DEMO_CHROMIUM || undefined,
		},
	},
});
