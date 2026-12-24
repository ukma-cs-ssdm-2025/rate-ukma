export const PRODUCTS = [
	{
		id: "rate",
		name: "Rate UKMA",
		blurb: "Оцінки й відгуки про дисципліни",
		href: "https://rateukma.com",
	},
	{
		id: "schedule",
		name: "Розклад НаУКМА",
		blurb: "Вибір груп і пари в календарі",
		href: "https://ukmaschedule.com",
	},
] as const;

export type ProductId = (typeof PRODUCTS)[number]["id"];

export const PRODUCT_MENU_LABEL = "Сайти для студентів НаУКМА";
export const SIGN_IN_NOTE =
	"На іншому сайті вхід окремий, з тією самою поштою НаУКМА.";
