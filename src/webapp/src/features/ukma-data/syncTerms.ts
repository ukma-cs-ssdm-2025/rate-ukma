const TERM_NAMES = [
	"applied",
	"rejected",
	"reverted",
	"auto",
	"needs_approval",
	"never_auto",
	"skipped",
	"console",
	"cases",
] as const;

export type TermName = (typeof TERM_NAMES)[number];

interface TermCopy {
	label: string;
	hint: string;
}

export const TERMS = {
	applied: {
		label: "Застосовано",
		hint: "Зміну записано на сайт.",
	},
	rejected: {
		label: "Відхилено",
		hint: "Зміну не записано. Якщо в САЗ усе ще так, вона повернеться після наступного читання.",
	},
	reverted: {
		label: "Відкочено",
		hint: "Записане повернуто до попередніх значень окремим рішенням. Якщо в САЗ усе ще так, зміна повернеться після наступного читання.",
	},
	auto: {
		label: "Авто",
		hint: "Такі зміни записуються щоночі без людини, крім тих, що зачіпають оцінки чи плани.",
	},
	needs_approval: {
		label: "Потребує рішення",
		hint: "Такі зміни чекають, поки людина застосує їх тут або в консолі.",
	},
	never_auto: {
		label: "Лише вручну",
		hint: "Питання й зміни, що переносять оцінки, завжди вирішує людина; зробити їх авто не можна.",
	},
	skipped: {
		label: "Не потрапили сюди",
		hint: "Рядки САЗ, які сайт не може зберегти: без семестру, з нулем кредитів тощо. Їх не запропоновано; виправляють у САЗ.",
	},
	console: {
		label: "консолі",
		hint: "Адміністратор просить Claude показати зміни, перевіряє список і каже «ок». Claude застосовує їх командою manage.py catalog_sync. Кроки описано в docs/runbooks/catalog-sync-console.md.",
	},
	cases: {
		label: "справ",
		hint: "Записи, які UKMA Data не змогла зіставити сама, наприклад студент, схожий на вже відомого. Частину вирішують тут, решту поки лише в самій UKMA Data.",
	},
} satisfies Record<TermName, TermCopy>;
