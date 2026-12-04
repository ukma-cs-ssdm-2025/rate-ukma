import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { COURSE } from "./fixtures/data";
import { mockBackend } from "./fixtures/mockBackend";

const out = resolve(process.env.SHOT_DIR ?? "shots/course-enrollment-label");

const cases = [
	{ state: "upcoming", label: "Ви записані на цю дисципліну" },
	{ state: "rateable", label: "Ви слухали цю дисципліну" },
] as const;

for (const { state, label } of cases) {
	for (const width of [1280, 390]) {
		test(`${state} enrollment says «${label}» at ${width}px`, async ({
			page,
		}) => {
			await page.clock.setFixedTime(new Date(2026, 11, 4));
			await page.setViewportSize({ width, height: 900 });
			await mockBackend(page, { myCourses: state });
			await page.goto(`/courses/${COURSE.id}`);

			await expect(page.getByText(label)).toBeVisible();
			mkdirSync(out, { recursive: true });
			await page.screenshot({ path: resolve(out, `${state}-${width}.png`) });
		});
	}
}
