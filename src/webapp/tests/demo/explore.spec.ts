import { test } from "@playwright/test";

import { quickSignIn } from "./demo-kit";

const USERNAME = process.env.DEMO_USERNAME ?? "student";
const PASSWORD = process.env.DEMO_PASSWORD ?? "student";
const AUTOLOGIN = process.env.DEMO_AUTOLOGIN === "1";

/**
 * A small checklist in the corner that ticks itself as the person walks the
 * main scenario; the browser stays open until they close it.
 */
const guideScript = (username: string, password: string) => `
(() => {
	const STEPS = [
		{ id: "login", title: "Увійти", hint: "На сторінці входу натисніть Ctrl+Shift+D: ${username} / ${password}" },
		{ id: "search", title: "Знайти дисципліну", hint: "Пошук і фільтри на головній" },
		{ id: "course", title: "Відкрити сторінку дисципліни", hint: "Оцінки, відгуки, викладачі" },
		{ id: "rate", title: "Оцінити курс", hint: "«Мої оцінки» → «Оцінити»" },
		{ id: "plan", title: "Подивитися «Мій ІНП»", hint: "План на всі роки навчання" },
	];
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
		panel.setAttribute("aria-label", "Кроки перевірки");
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
			'<span style="font-weight:500">Перевірка Rate UKMA · ' + done + ' з ' + STEPS.length + '</span>' +
			'<button type="button" style="font:inherit;color:#0074a3;background:none;border:0;cursor:pointer;padding:2px 4px">' + (open ? "Згорнути" : "Показати") + '</button></div>' +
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

test("Rate UKMA: самостійна перевірка", async ({ page }) => {
	test.setTimeout(0);
	await page.context().addInitScript(guideScript(USERNAME, PASSWORD));
	await page.context().addInitScript(() => {
		try {
			localStorage.setItem("rate-ukma-theme", "light");
		} catch {
			/* storage blocked */
		}
	});
	if (AUTOLOGIN) {
		await quickSignIn(page, USERNAME, PASSWORD);
	} else {
		await page.goto("/login");
	}
	// The run ends when the person closes the browser window.
	await new Promise<void>((resolve) => {
		page.on("close", () => resolve());
		page
			.context()
			.browser()
			?.on("disconnected", () => resolve());
	});
});
