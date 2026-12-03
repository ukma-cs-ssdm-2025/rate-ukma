import { expect, test } from "@playwright/test";

import { testIds } from "@/lib/test-ids";
import { Demo, quickSignIn } from "./demo-kit";

const USERNAME = process.env.DEMO_USERNAME ?? "student";
const PASSWORD = process.env.DEMO_PASSWORD ?? "student";
const VIDEO_DIR = process.env.DEMO_VIDEO_DIR;
const AUTOLOGIN = process.env.DEMO_AUTOLOGIN === "1";

test.use(
	VIDEO_DIR
		? { video: { mode: "on", size: { width: 1440, height: 900 } } }
		: {},
);

test("Rate UKMA: основний сценарій студента", async ({ page }) => {
	const demo = await Demo.start(page);

	// 1. Вхід
	if (AUTOLOGIN) {
		await quickSignIn(page, USERNAME, PASSWORD);
		await demo.say(
			"Rate UKMA: студенти НаУКМА оцінюють дисципліни, щоб наступні курси обирали свідомо.",
		);
	} else {
		await page.goto("/login");
		await demo.say(
			"Rate UKMA: студенти НаУКМА оцінюють дисципліни, щоб наступні курси обирали свідомо.",
		);
		await demo.say(
			"На сайті вхід через корпоративну пошту Microsoft. Для локального демо є вхід паролем: Ctrl+Shift+D.",
		);
		await page.keyboard.press("Control+Shift+D");
		await demo.wait(600);
		await demo.type(page.getByLabel("Username"), USERNAME);
		await demo.type(page.locator("input[type=password]"), PASSWORD);
		await demo.click(page.getByRole("button", { name: "Login" }), {
			after: 1500,
		});
	}
	await expect(page.getByText("Стрічка оновлень")).toBeVisible();

	// 2. Головна: стрічка і каталог
	await demo.say("Головна. Згори стрічка: свіжі відгуки інших студентів.");
	await demo.say(
		"Нижче каталог: карта дисциплін за корисністю й складністю та таблиця з середніми оцінками.",
	);
	await demo.scroll(350);
	await demo.say("Знайдімо дисципліну за назвою.");
	const search = page.getByPlaceholder(/Пошук дисциплін/);
	await demo.type(search, "програмування");
	// The search runs on the server; wait until the table shows only matches.
	const table = page.getByRole("table");
	await expect(table.getByText("Мікроекономіка")).toHaveCount(0);
	const row = table.getByText("Функціональне програмування").first();
	await expect(row).toBeVisible();
	await demo.wait(600);
	await demo.say(
		"Таблиця відфільтрувалась. Відкриймо «Функціональне програмування».",
	);
	await demo.click(row, { after: 1800 });

	// 3. Сторінка дисципліни
	await expect(page.getByTestId(testIds.courseDetails.title)).toBeVisible();
	await demo.say(
		"Сторінка дисципліни: середня корисність і складність, кількість відгуків, викладачі й семестри.",
	);
	await demo.scroll(600);
	await demo.say(
		"Відгуки студентів. Кожен можна підтримати або ні, анонімні відгуки без імені.",
	);
	await demo.scroll(500);
	await demo.wait(800);
	await demo.top();

	// 4. Мої оцінки → оцінити
	await demo.say(
		"Перейдімо до «Мої оцінки»: тут дисципліни, які студентка прослухала.",
	);
	await demo.click(page.getByRole("link", { name: "Мої оцінки" }).first(), {
		after: 1500,
	});
	await demo.say(
		"Оцінено 4 з 7. Три ще чекають на відгук. Оцінімо «Логічне програмування».",
	);
	const card = page
		.getByTestId(testIds.myRatings.card)
		.filter({ hasText: "Логічне програмування" });
	await demo.click(
		card
			.getByRole("button", { name: /Оцінити/ })
			.or(card.getByRole("link", { name: /Оцінити/ }))
			.first(),
		{ after: 1200 },
	);
	const modal = page.getByTestId(testIds.rating.modal);
	await expect(modal).toBeVisible();
	await demo.say(
		"Дві оцінки від 1 до 5: складність і корисність. Коментар за бажанням.",
	);
	await demo.click(
		page
			.getByTestId(testIds.rating.difficultySlider)
			.getByRole("radio", { name: "3 з 5" }),
	);
	await demo.click(
		page
			.getByTestId(testIds.rating.usefulnessSlider)
			.getByRole("radio", { name: "4 з 5" }),
	);
	await demo.type(
		page.getByTestId(testIds.rating.commentTextarea),
		"Prolog спершу дивний, але задачі на логіку дуже розвивають мислення.",
	);
	await demo.say("Зберігаємо.");
	await demo.click(page.getByTestId(testIds.rating.submitButton), {
		after: 600,
	});
	await expect(page.getByRole("dialog")).toBeVisible();
	await demo.say(
		"Відгук збережено. Rate UKMA одразу пропонує, що оцінити далі.",
	);
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toBeHidden();
	await demo.wait(1000);
	await demo.say(
		"Тепер оцінено 5 з 7, а відгук з'явився в стрічці на головній.",
	);

	// 5. Мій ІНП
	await demo.click(page.getByRole("link", { name: /Мій ІНП/ }).first(), {
		after: 1500,
	});
	await demo.say(
		"«Мій ІНП» — індивідуальний навчальний план: кредити за всі роки й вибір дисциплін на наступні семестри.",
	);
	await demo.scroll(400);
	await demo.wait(1500);
	await demo.top();
	await demo.say(
		"Ось і весь основний сценарій: знайти, порівняти, оцінити, спланувати. Дякуємо!",
		{
			min: 3500,
		},
	);
	await demo.hush();
	await demo.wait(800);
});
