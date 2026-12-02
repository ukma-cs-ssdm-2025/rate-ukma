import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { testIds } from "@/lib/test-ids";

export class CoursePlanControls {
	readonly addButton: Locator;
	readonly inPlanNotice: Locator;
	private readonly page: Page;
	private readonly menuTrigger: Locator;

	constructor(page: Page) {
		this.page = page;
		this.addButton = page.getByTestId(testIds.personalPlan.addToPlanButton);
		this.inPlanNotice = page.getByTestId(testIds.personalPlan.inPlanButton);
		this.menuTrigger = page.getByTestId(testIds.personalPlan.planMenuTrigger);
	}

	async goto(courseId: string): Promise<void> {
		await this.page.goto(`/courses/${courseId}`);
	}

	async addToPlan(): Promise<void> {
		await this.addButton.click();
		await expect(this.inPlanNotice).toBeVisible();
	}

	async removeIfPlanned(courseId: string): Promise<void> {
		await this.goto(courseId);
		await expect(this.addButton.or(this.inPlanNotice)).toBeVisible();
		if (await this.addButton.isVisible()) {
			return;
		}
		await this.menuTrigger.click();
		await this.page.getByRole("menuitem", { name: "Прибрати з ІНП" }).click();
		await expect(this.addButton).toBeVisible();
	}
}
