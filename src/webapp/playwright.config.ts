import { defineConfig, devices } from "@playwright/test";

const isCI = process.env.CI === "true";
const timeoutMs = 30_000;

const authenticatedUse = {
	...devices["Desktop Chrome"],
	storageState: "playwright/.auth/microsoft.json",
};

// These specs write to the one shared account, so they run one at a time and
// only after every other spec has finished.
const writingSpecs = [
	"**/ratings/comments.spec.ts",
	"**/ratings/instructor-multiselect.spec.ts",
	"**/ratings/rate-course.spec.ts",
	"**/personal-plan/plan.spec.ts",
];

export default defineConfig({
	testDir: "./tests/e2e",
	fullyParallel: true,
	forbidOnly: isCI,
	retries: isCI ? 2 : 0,
	workers: isCI ? 4 : undefined,
	timeout: timeoutMs * 2,
	expect: {
		timeout: timeoutMs,
	},
	use: {
		baseURL: process.env.BASE_URL || "http://localhost:3000",
		headless: process.env.HEADLESS !== "false",
		screenshot: "only-on-failure",
		actionTimeout: timeoutMs,
		navigationTimeout: timeoutMs,
		// A trace holds the test account's sign-in cookies, and CI artifacts are public.
		trace: "off",
		video: isCI ? "on-first-retry" : "off",
	},
	projects: [
		{
			name: "login",
			testMatch: "**/login.spec.ts",
			workers: 1,
			use: { ...devices["Desktop Chrome"] },
		},
		{
			name: "leftover-ratings",
			dependencies: ["login"],
			testMatch: "**/leftover-ratings.setup.ts",
			use: authenticatedUse,
		},
		{
			name: "chromium-auth",
			dependencies: ["leftover-ratings"],
			testIgnore: ["**/login.spec.ts", "**/logout.spec.ts", ...writingSpecs],
			use: authenticatedUse,
		},
		{
			name: "chromium-auth-writes",
			dependencies: ["chromium-auth"],
			testMatch: writingSpecs,
			workers: 1,
			use: authenticatedUse,
		},
		{
			name: "chromium-auth-logout",
			dependencies: ["chromium-auth-writes"],
			testMatch: "**/logout.spec.ts",
			use: authenticatedUse,
		},
	],
	reporter: isCI ? "github" : "line",
});
