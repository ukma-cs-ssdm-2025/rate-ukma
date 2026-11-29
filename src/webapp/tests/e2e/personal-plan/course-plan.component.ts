import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { testIds } from "@/lib/test-ids";

export class CoursePlanControls {
	readonly addButton: Locator;
	readonly inPlanNotice: Locator;
	private readonly page: Page;
	private readonly dialog: Locator;
	private readonly changeButton: Locator;

	constructor(page: Page) {
		this.page = page;
		this.addButton = page.getByTestId(testIds.personalPlan.addToPlanButton);
		this.inPlanNotice = page.getByText("У вашому ІНП");
		this.dialog = page.getByTestId(testIds.personalPlan.addToPlanDialog);
		this.changeButton = page.getByRole("button", {
			name: "Змінити",
			exact: true,
		});
	}

	async goto(courseId: string): Promise<void> {
		await this.page.goto(`/courses/${courseId}`);
	}

	async addToPlan(): Promise<void> {
		await this.addButton.click();
		await expect(this.dialog).toBeVisible();
		await this.dialog
			.getByRole("button", { name: "Додати", exact: true })
			.click();
		await expect(this.inPlanNotice).toBeVisible();
	}

	async removeIfPlanned(courseId: string): Promise<void> {
		await this.goto(courseId);
		await expect(this.addButton.or(this.changeButton)).toBeVisible();
		if (await this.addButton.isVisible()) {
			return;
		}
		await this.changeButton.click();
		await this.dialog.getByRole("button", { name: "Прибрати з ІНП" }).click();
		await expect(this.addButton).toBeVisible();
	}
}
