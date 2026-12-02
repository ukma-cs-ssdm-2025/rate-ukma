import { testIds } from "@/lib/test-ids";
import { expect, test } from "../framework/fixtures";
import { setFeatureFlagOverride } from "../shared/feature-flags";

test.describe("Personal plan (US-5.1, US-5.10a)", () => {
	test.beforeEach(async ({ page }) => {
		await setFeatureFlagOverride(page, "fe_personal_plan", true);
	});

	test("a course added from its page appears in the plan and can be removed again @smoke", async ({
		page,
		coursePlan,
		unplannedCourse,
	}) => {
		await coursePlan.goto(unplannedCourse.id);
		await coursePlan.addToPlan();
		await expect(coursePlan.addButton).toHaveCount(0);

		await page.goto("/plan");
		await expect(page.getByTestId(testIds.personalPlan.page)).toBeVisible();
		const removeButton = page.getByRole("button", {
			name: `Прибрати ${unplannedCourse.title}`,
		});
		await expect(removeButton.first()).toBeVisible();

		await removeButton.first().click();
		await expect(removeButton).toHaveCount(0);

		await coursePlan.goto(unplannedCourse.id);
		await expect(coursePlan.addButton).toBeVisible();
	});
});
