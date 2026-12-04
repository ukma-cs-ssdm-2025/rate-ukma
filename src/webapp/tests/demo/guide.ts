import type { Page } from "@playwright/test";

import { LANG } from "./demo-kit";

/**
 * A small checklist in the corner that ticks itself as the person walks the
 * main scenario; the browser stays open until they close it.
 */
const COPY = {
	uk: {
		title: "Перевірка Rate UKMA",
		of: "з",
		hide: "Згорнути",
		show: "Показати",
		label: "Кроки перевірки",
		steps: [
			["Увійти", "На сторінці входу натисніть Ctrl+Shift+D: {login}"],
			["Знайти дисципліну", "Пошук і фільтри на головній"],
			["Відкрити сторінку дисципліни", "Оцінки, відгуки, викладачі"],
			["Оцінити дисципліну", "«Мої оцінки», потім «Оцінити»"],
			["Подивитися «Мій ІНП»", "План на всі роки навчання"],
		],
	},
	en: {
		title: "Try Rate UKMA",
		of: "of",
		hide: "Hide",
		show: "Show",
		label: "Steps to try",
		steps: [
			["Sign in", "On the sign-in page press Ctrl+Shift+D: {login}"],
			["Find a course", "Search and filters on the home page"],
			["Open a course page", "Scores, reviews, teachers"],
			["Rate a course", "«Мої оцінки» (My ratings), then «Оцінити» (Rate)"],
			["Look at «Мій ІНП»", "The study plan for every year"],
		],
	},
};

export const guideScript = (username: string, password: string) => {
	const copy = COPY[LANG];
	const ids = ["login", "search", "course", "rate", "plan"];
	const steps = copy.steps.map(([title, hint], index) => ({
		id: ids[index],
		title,
		hint: hint.replace("{login}", `${username} / ${password}`),
	}));
	return `
(() => {
	const STEPS = ${JSON.stringify(steps)};
	const COPY = ${JSON.stringify({ title: copy.title, of: copy.of, hide: copy.hide, show: copy.show, label: copy.label })};
	const KEY = "__demo-guide";
	const read = () => {
		try { return JSON.parse(sessionStorage.getItem(KEY) || "{}"); } catch { return {}; }
	};
	const write = (state) => {
		try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch {}
	};
	const install = () => {
		if (document.getElementById(KEY)) return;
		const panel = document.createElement("aside");
		panel.id = KEY;
		panel.setAttribute("aria-label", COPY.label);
		panel.style.cssText = "position:fixed;right:20px;bottom:20px;z-index:2147483640;width:300px;background:#fff;color:#111827;border:1px solid #e5e7eb;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.12);font:400 14px/1.4 system-ui,-apple-system,'Segoe UI',sans-serif;";
		document.documentElement.appendChild(panel);
		render();
	};
	const render = () => {
		const panel = document.getElementById(KEY);
		if (!panel) return;
		const state = read();
		const done = STEPS.filter((step) => state[step.id]).length;
		const open = !state.collapsed;
		const rows = STEPS.map((step) => {
			const ok = Boolean(state[step.id]);
			const mark = ok
				? '<span style="flex:none;width:18px;height:18px;border-radius:50%;background:#0074a3;color:#fff;display:grid;place-items:center;font-size:12px">✓</span>'
				: '<span style="flex:none;width:18px;height:18px;border-radius:50%;border:1.5px solid #9ca3af"></span>';
			return '<li style="display:flex;gap:10px;padding:6px 0">' + mark +
				'<span><span style="font-weight:500;' + (ok ? "color:#6b7280" : "") + '">' + step.title + '</span>' +
				'<br><span style="color:#6b7280;font-size:13px">' + step.hint + '</span></span></li>';
		}).join("");
		panel.innerHTML =
			'<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;' + (open ? "border-bottom:1px solid #e5e7eb" : "") + '">' +
			'<span><span style="font-weight:500">' + COPY.title + '</span> <span style="color:#6b7280">' + done + ' ' + COPY.of + ' ' + STEPS.length + '</span></span>' +
			'<button type="button" style="font:inherit;color:#0074a3;background:none;border:0;cursor:pointer;padding:2px 4px">' + (open ? COPY.hide : COPY.show) + '</button></div>' +
			(open ? '<ul style="list-style:none;margin:0;padding:8px 14px 12px">' + rows + '</ul>' : "");
		panel.querySelector("button").onclick = () => {
			const next = read();
			next.collapsed = !next.collapsed;
			write(next);
			render();
		};
	};
	const check = () => {
		const state = read();
		const path = location.pathname;
		const before = JSON.stringify(state);
		if (!path.startsWith("/login")) state.login = true;
		const search = document.querySelector('input[placeholder^="Пошук дисциплін"]');
		if (search && search.value.trim()) state.search = true;
		if (/^\\/courses\\/[^/]+/.test(path)) state.course = true;
		if (document.body && document.body.innerText.includes("Дякуємо за оцінку")) state.rate = true;
		if (path.startsWith("/plan")) state.plan = true;
		if (JSON.stringify(state) !== before) {
			write(state);
			render();
		}
	};
	const start = () => {
		install();
		setInterval(check, 500);
	};
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
	else start();
})();
`;
};

/** Shows the checklist on this page and every page after it. */
export async function installGuide(
	page: Page,
	username: string,
	password: string,
) {
	const script = guideScript(username, password);
	await page.context().addInitScript(script);
	await page.evaluate(script);
}

/** Resolves when the person closes the tab or the browser. */
export function waitForClose(page: Page): Promise<void> {
	return new Promise<void>((resolve) => {
		page.on("close", () => resolve());
		page
			.context()
			.browser()
			?.on("disconnected", () => resolve());
	});
}
