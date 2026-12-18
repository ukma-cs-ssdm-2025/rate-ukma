import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { testIds } from "@/lib/test-ids";

export const RATE_FLOWS = ["on", "off"] as const;
export type RateFlow = (typeof RATE_FLOWS)[number];

export interface RatingData {
	difficulty: number;
	usefulness: number;
	comment: string;
}

export class RatingModal {
	private readonly modal: Locator;

	private readonly difficultyStars: Locator;
	private readonly usefulnessStars: Locator;
	private readonly commentTextarea: Locator;

	private readonly saveButton: Locator;

	private readonly page: Page;
	private readonly instructorTrigger: Locator;
	private readonly instructorToggle: Locator;
	private readonly instructorList: Locator;
	private readonly instructorSearchInput: Locator;

	constructor(
		page: Page,
		private readonly rateFlow?: RateFlow,
	) {
		this.page = page;
		this.modal = page.getByTestId(testIds.rating.modal);
		this.difficultyStars = page.getByTestId(testIds.rating.difficultySlider);
		this.usefulnessStars = page.getByTestId(testIds.rating.usefulnessSlider);
		this.commentTextarea = page.getByTestId(testIds.rating.commentTextarea);
		this.instructorTrigger = page.getByTestId(
			testIds.rating.instructorMultiSelect,
		);
		this.instructorToggle = page.getByTestId(
			`${testIds.rating.instructorMultiSelect}-toggle`,
		);
		this.instructorList = page.getByTestId(
			`${testIds.rating.instructorMultiSelect}-list`,
		);
		this.instructorSearchInput = page.locator(
			`[data-testid='${testIds.rating.instructorMultiSelect}-content'] [cmdk-input]`,
		);

		this.saveButton = page.getByTestId(testIds.rating.submitButton);
	}

	instructorMultiSelectLocator(): Locator {
		return this.instructorTrigger;
	}

	async openInstructorPicker(): Promise<void> {
		await expect(this.modal).toBeVisible();
		await expect
			.poll(() =>
				this.page.evaluate(
					() => !!document.activeElement?.closest('[role="dialog"]'),
				),
			)
			.toBe(true);
		await this.instructorToggle.click();
		await expect(this.instructorList).toBeVisible();
	}

	async cancel(): Promise<void> {
		await this.page.getByTestId(testIds.rating.cancelButton).click();
		await this.waitForHidden();
	}

	async searchInstructor(query: string): Promise<void> {
		await expect(this.instructorList).toBeVisible();
		await this.instructorSearchInput.fill(query);
	}

	async clearInstructorSearch(): Promise<void> {
		await this.instructorSearchInput.fill("");
	}

	async getListedInstructorNames(limit = 5): Promise<string[]> {
		await expect(this.instructorList).toBeVisible();
		const options = this.instructorList.getByRole("option");
		await expect(options.first()).toBeVisible();
		const count = Math.min(await options.count(), limit);
		const names: string[] = [];
		for (let i = 0; i < count; i++) {
			names.push((await options.nth(i).innerText()).trim());
		}
		return names;
	}

	async pickInstructorByText(text: string): Promise<void> {
		await this.searchInstructor(text);
		const option = this.instructorList.getByRole("option", {
			name: text,
			exact: true,
		});
		await expect(option).toBeVisible();
		await option.click();
	}

	async closeInstructorPicker(): Promise<void> {
		await this.page.keyboard.press("Escape");
		await expect(this.instructorList).toBeHidden();
	}

	private get instructorChips(): Locator {
		return this.instructorTrigger.getByTestId(
			`${testIds.rating.instructorMultiSelect}-chip`,
		);
	}

	async getSelectedInstructorCount(): Promise<number> {
		return this.instructorChips.count();
	}

	async getSelectedInstructorNames(): Promise<string[]> {
		const count = await this.instructorChips.count();
		const names: string[] = [];
		for (let i = 0; i < count; i++) {
			names.push((await this.instructorChips.nth(i).innerText()).trim());
		}
		return names;
	}

	instructorQuickPick(fullName: string): Locator {
		return this.modal
			.getByTestId(testIds.rating.instructorQuickPicks)
			.getByRole("button", { name: `Додати: ${fullName}`, exact: true });
	}

	async getQuickPickNames(): Promise<string[]> {
		const picks = this.modal
			.getByTestId(testIds.rating.instructorQuickPicks)
			.getByRole("button", { name: /^Додати: / });
		const labels = await picks.evaluateAll((buttons) =>
			buttons.map((button) => button.getAttribute("aria-label") ?? ""),
		);
		return labels.map((label) => label.replace(/^Додати: /, ""));
	}

	async removeInstructorChipByIndex(index: number): Promise<void> {
		await this.instructorChips.nth(index).click();
	}

	async waitForHidden(): Promise<void> {
		await this.modal.waitFor({ state: "hidden" });
	}

	private async getStarValue(container: Locator): Promise<number> {
		await expect(container).toBeVisible();
		const selected = container.locator('[data-state="on"]');
		if ((await selected.count()) === 0) {
			return 0;
		}
		return Number((await selected.first().innerText()).trim());
	}

	private async setStarValue(
		container: Locator,
		targetValue: number,
	): Promise<void> {
		await expect(container).toBeVisible();

		if (!Number.isInteger(targetValue) || targetValue < 1 || targetValue > 5) {
			throw new RangeError(
				`Star value must be an integer between 1 and 5, got: ${targetValue}`,
			);
		}

		const starButton = container.getByRole("radio", {
			name: `${targetValue} з 5`,
		});
		await starButton.click();
	}

	async getCurrentDifficultyValue(): Promise<number> {
		return await this.getStarValue(this.difficultyStars);
	}

	async setDifficultyRating(targetValue: number): Promise<void> {
		await this.setStarValue(this.difficultyStars, targetValue);
	}

	async getCurrentUsefulnessValue(): Promise<number> {
		return await this.getStarValue(this.usefulnessStars);
	}

	async setUsefulnessRating(targetValue: number): Promise<void> {
		await this.setStarValue(this.usefulnessStars, targetValue);
	}

	async setComment(comment: string): Promise<void> {
		await expect(this.commentTextarea).toBeVisible();
		await this.commentTextarea.fill(comment);
	}

	async submitRating(): Promise<void> {
		await expect(this.saveButton).toBeVisible();
		await this.saveButton.click();
	}

	async fillRatingForm(data: RatingData): Promise<void> {
		await this.setDifficultyRating(data.difficulty);
		await this.setUsefulnessRating(data.usefulness);
		await this.setComment(data.comment);
	}

	async saveNewRating(): Promise<void> {
		await this.submitRating();
		await this.expectSaved();
	}

	async expectSaved(): Promise<void> {
		if (this.rateFlow === "off") {
			await expect(this.page.getByText("Оцінку успішно додано")).toBeVisible();
			await this.waitForHidden();
			return;
		}
		if (this.rateFlow === "on") {
			await this.waitForHidden();
			const thanks = this.page.getByTestId("rating-saved-modal");
			await expect(thanks).toBeVisible();
			await expect(
				thanks.getByRole("heading", { name: "Дякуємо за оцінку!" }),
			).toBeVisible();
			await thanks.getByRole("button", { name: /^(Не зараз|Готово)$/ }).click();
			await expect(thanks).toBeHidden();
			return;
		}
		throw new Error(
			"A new rating's save depends on fe_rate_flow: set the rateFlow option",
		);
	}

	async submitCompleteRating(data: RatingData): Promise<void> {
		await this.fillRatingForm(data);
		await this.submitRating();
		await this.waitForHidden();
	}
}
