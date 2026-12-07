import { expect, test } from "@playwright/test";

import { testIds } from "@/lib/test-ids";
import { Demo, DemoPaused, quickSignIn, t } from "./demo-kit";
import { installGuide, waitForClose } from "./guide";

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
	try {
		await play(demo);
	} catch (error) {
		// After a take-over the person may leave the page an assertion waits on.
		if (!(error instanceof DemoPaused) && !(await demo.isPaused())) {
			throw error;
		}
	}
	if (VIDEO_DIR) {
		return;
	}
	// Stopped or finished: the browser is the person's now, with the checklist.
	test.setTimeout(0);
	await page.evaluate(() => {
		sessionStorage.setItem("__demo-paused", "1");
		for (const id of [
			"__demo-cursor",
			"__demo-caption",
			"__demo-ring",
			"__demo-takeover",
			"__demo-space",
		]) {
			document.getElementById(id)?.remove();
		}
	});
	await installGuide(page, USERNAME, PASSWORD);
	await waitForClose(page);
});

async function play(demo: Demo) {
	const { page } = demo;

	// 1. Вхід
	if (AUTOLOGIN) {
		await quickSignIn(page, USERNAME, PASSWORD);
		await demo.say(
			t(
				"Rate UKMA: студенти НаУКМА оцінюють дисципліни, щоб наступні курси обирали свідомо.",
				"Rate UKMA: NaUKMA students rate their courses so the next students can choose with open eyes.",
			),
		);
	} else {
		await page.goto("/login");
		await demo.say(
			t(
				"Rate UKMA: студенти НаУКМА оцінюють дисципліни, щоб наступні курси обирали свідомо.",
				"Rate UKMA: NaUKMA students rate their courses so the next students can choose with open eyes.",
			),
		);
		await demo.say(
			t(
				"На сайті вхід через корпоративну пошту Microsoft. Для локального демо є вхід паролем: Ctrl+Shift+D.",
				"On the live site you sign in with your university Microsoft account. For a local demo there is a password sign-in: Ctrl+Shift+D.",
			),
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
	await demo.say(
		t(
			"Головна. Згори стрічка: свіжі відгуки інших студентів.",
			"The home page. At the top, the feed: the latest reviews from other students.",
		),
	);
	await demo.say(
		t(
			"Нижче каталог: карта дисциплін за корисністю й складністю та таблиця з середніми оцінками.",
			"Below is the catalogue: a map of courses by usefulness and difficulty, and a table of average scores.",
		),
	);
	await demo.scroll(350);
	await demo.say(
		t("Знайдімо дисципліну за назвою.", "Let's find a course by its name."),
	);
	const search = page.getByPlaceholder(/Пошук дисциплін/);
	await demo.type(search, "програмування");
	// The search runs on the server; wait until the table shows only matches.
	const table = page.getByRole("table");
	await expect(table.getByText("Мікроекономіка")).toHaveCount(0);
	const row = table.getByText("Функціональне програмування").first();
	await expect(row).toBeVisible();
	await demo.wait(600);
	await demo.say(
		t(
			"Таблиця відфільтрувалась. Відкриймо «Функціональне програмування».",
			"The table is filtered. Let's open «Функціональне програмування» (Functional programming).",
		),
	);
	await demo.click(row, { after: 1800 });

	// 3. Сторінка дисципліни
	await expect(page.getByTestId(testIds.courseDetails.title)).toBeVisible();
	await demo.say(
		t(
			"Сторінка дисципліни: середня корисність і складність, кількість відгуків, викладачі й семестри.",
			"The course page: average usefulness and difficulty, the number of reviews, teachers and semesters.",
		),
	);
	await demo.scroll(600);
	await demo.say(
		t(
			"Відгуки студентів. Кожен можна підтримати або ні, анонімні відгуки без імені.",
			"Student reviews. Each one can be upvoted or downvoted; anonymous reviews show no name.",
		),
	);
	await demo.scroll(500);
	await demo.wait(800);
	await demo.top();

	// 4. Мої оцінки → оцінити
	await demo.say(
		t(
			"Перейдімо до «Мої оцінки»: тут дисципліни, які студентка прослухала.",
			"Now «Мої оцінки» (My ratings): the courses this student has taken.",
		),
	);
	await demo.click(page.getByRole("link", { name: "Мої оцінки" }).first(), {
		after: 1500,
	});
	await demo.say(
		t(
			"Оцінено 4 з 7. Три ще чекають на відгук. Оцінімо «Логічне програмування».",
			"4 of 7 are rated and three still wait for a review. Let's rate «Логічне програмування» (Logic programming).",
		),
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
		t(
			"Дві оцінки від 1 до 5: складність і корисність. Коментар за бажанням.",
			"Two scores from 1 to 5, difficulty and usefulness. A comment is optional.",
		),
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
	await demo.say(t("Зберігаємо.", "Save."));
	await demo.click(page.getByTestId(testIds.rating.submitButton), {
		after: 600,
	});
	await expect(
		page.getByRole("heading", { name: "Дякуємо за оцінку!", exact: true }),
	).toBeVisible();
	await demo.say(
		t(
			"Відгук збережено. Rate UKMA одразу пропонує, що оцінити далі.",
			"The review is saved, and Rate UKMA suggests what to rate next.",
		),
	);
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toBeHidden();
	await demo.wait(1000);
	await demo.say(
		t(
			"Тепер оцінено 5 з 7, а відгук з'явився в стрічці на головній.",
			"Now 5 of 7 are rated, and the review is in the feed on the home page.",
		),
	);

	// 5. Мій ІНП
	await demo.click(page.getByRole("link", { name: /Мій ІНП/ }).first(), {
		after: 1500,
	});
	await demo.say(
		t(
			"«Мій ІНП» — індивідуальний навчальний план: кредити за всі роки й вибір дисциплін на наступні семестри.",
			"«Мій ІНП» is the personal study plan: credits across all years and the choice of courses for the next semesters.",
		),
	);
	await demo.scroll(400);
	await demo.wait(1500);
	await demo.top();
	await demo.say(
		t(
			"Ось і весь основний сценарій: знайти, порівняти, оцінити, спланувати. Дякуємо!",
			"That is the main scenario: find, compare, rate, plan. Thank you!",
		),
		{
			min: 3500,
		},
	);
	await demo.hush();
	await demo.wait(800);
}
