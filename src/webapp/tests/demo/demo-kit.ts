import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

/** Captions and the checklist speak Ukrainian unless DEMO_LANG=en. */
export const LANG = process.env.DEMO_LANG === "en" ? "en" : "uk";

export function t(uk: string, en: string): string {
	return LANG === "en" ? en : uk;
}

/** Speeds the walkthrough up or down: DEMO_SPEED=2 is twice as fast. */
const SPEED = Number(process.env.DEMO_SPEED ?? "1") || 1;

/** Thrown inside the walkthrough once the person presses «Взяти керування». */
export class DemoPaused extends Error {
	constructor() {
		super("The person took over the demo.");
	}
}

/**
 * A visible arrow pointer and a caption bar, so a recording reads on its own,
 * and a «Взяти керування» button that stops the show and hands the browser over.
 */
const overlayScript = (takeOverLabel: string | null) => `
(() => {
	const PAUSED = "__demo-paused";
	const isPaused = () => {
		try { return sessionStorage.getItem(PAUSED) === "1"; } catch { return false; }
	};
	// The caption docks at the bottom of the frame and moves to the top whenever
	// it would cover what the demo is showing (the outlined target or an open
	// dialog) or the «Взяти керування» button.
	const EDGE = 24;
	const TOP = 72;
	const overlap = (a, b) =>
		Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
		Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
	const placeCaption = () => {
		const caption = document.getElementById("__demo-caption");
		if (!caption || caption.style.opacity === "0") return;
		// In a narrow window the centred caption leaves room for «Взяти керування» on both
		// sides, so it wraps instead of jumping to the top over the page title, unless
		// that would squeeze the text below 320 px.
		const button = document.getElementById("__demo-takeover");
		const reserve = button ? 2 * (button.offsetWidth + 32) : 48;
		const room = window.innerWidth - reserve >= 320 ? reserve : 48;
		caption.style.maxWidth = "min(820px, calc(100vw - " + room + "px))";
		const height = caption.offsetHeight;
		const width = caption.offsetWidth;
		const left = (window.innerWidth - width) / 2;
		const atBottom = { left, right: left + width, top: window.innerHeight - EDGE - height - 8, bottom: window.innerHeight };
		const atTop = { left, right: left + width, top: TOP - 8, bottom: TOP + height + 8 };
		const busy = [];
		for (const id of ["__demo-ring", "__demo-takeover"]) {
			const element = document.getElementById(id);
			if (element) busy.push(element.getBoundingClientRect());
		}
		for (const dialog of document.querySelectorAll("[role=dialog],[role=alertdialog]")) {
			const rect = dialog.getBoundingClientRect();
			if (rect.width && rect.height) busy.push(rect);
		}
		const cost = (zone) => busy.reduce((sum, rect) => sum + overlap(zone, rect), 0);
		const fitsTop = atTop.bottom <= window.innerHeight;
		const top = fitsTop && cost(atBottom) > 0 && cost(atTop) < cost(atBottom);
		caption.style.top = top ? TOP + "px" : "auto";
		caption.style.bottom = top ? "auto" : EDGE + "px";
	};
	const install = () => {
		if (isPaused() || document.getElementById("__demo-cursor")) return;
		const cursor = document.createElement("div");
		cursor.id = "__demo-cursor";
		cursor.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transition:transform 40ms linear;";
		cursor.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" style="filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))"><path d="M4 2.5v17.2l4.6-4.4 2.9 6.6 2.9-1.3-2.9-6.5H18L4 2.5z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
		document.documentElement.appendChild(cursor);
		const pos = window.__demoPos || { x: -40, y: -40 };
		cursor.style.transform = "translate(" + pos.x + "px," + pos.y + "px)";
		document.addEventListener("mousemove", (event) => {
			window.__demoPos = { x: event.clientX, y: event.clientY };
			cursor.style.transform = "translate(" + event.clientX + "px," + event.clientY + "px)";
		}, true);
		document.addEventListener("mousedown", (event) => {
			const ring = document.createElement("div");
			ring.style.cssText = "position:fixed;z-index:2147483646;pointer-events:none;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;border:3px solid #0074a3;left:" + event.clientX + "px;top:" + event.clientY + "px;transition:transform 400ms ease-out,opacity 400ms;";
			document.documentElement.appendChild(ring);
			requestAnimationFrame(() => { ring.style.transform = "scale(1.8)"; ring.style.opacity = "0"; });
			setTimeout(() => ring.remove(), 450);
		}, true);
		const caption = document.createElement("div");
		caption.id = "__demo-caption";
		caption.style.cssText = "position:fixed;left:0;right:0;margin:0 auto;bottom:" + EDGE + "px;z-index:2147483645;pointer-events:none;box-sizing:border-box;width:fit-content;max-width:min(820px,calc(100vw - 48px));padding:12px 20px 12px 18px;border-left:4px solid #38bdf8;border-radius:10px;background:rgba(15,23,42,.94);color:#f8fafc;font:500 19px/1.45 system-ui,-apple-system,'Segoe UI',sans-serif;letter-spacing:.005em;text-align:left;text-wrap:pretty;box-shadow:0 10px 30px rgba(15,23,42,.28);transition:opacity 200ms;opacity:0;";
		document.documentElement.appendChild(caption);
		// Room under the last row of every page, so scrolling to the end clears the caption.
		const space = document.createElement("style");
		space.id = "__demo-space";
		space.textContent = "body{padding-bottom:" + (EDGE + 104) + "px !important}";
		document.head.appendChild(space);
		if (window.__demoCaption) { caption.textContent = window.__demoCaption; caption.style.opacity = "1"; }
		window.__demoPlace = placeCaption;
		setInterval(placeCaption, 120);
		const label = ${JSON.stringify(takeOverLabel)};
		if (label) {
			const button = document.createElement("button");
			button.id = "__demo-takeover";
			button.type = "button";
			button.textContent = label;
			button.style.cssText = "position:fixed;right:20px;bottom:28px;z-index:2147483646;padding:10px 16px;border-radius:10px;border:1px solid #d1d5db;background:#fff;color:#111827;font:500 15px/1.2 system-ui,-apple-system,'Segoe UI',sans-serif;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.12);";
			button.addEventListener("click", (event) => {
				event.stopPropagation();
				try { sessionStorage.setItem(PAUSED, "1"); } catch {}
				for (const id of ["__demo-cursor", "__demo-caption", "__demo-ring", "__demo-takeover", "__demo-space"]) {
					document.getElementById(id)?.remove();
				}
			}, true);
			document.documentElement.appendChild(button);
		}
	};
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
	else install();
})();
`;

export class Demo {
	constructor(readonly page: Page) {}

	static async start(page: Page): Promise<Demo> {
		// No button in a recording: nobody can press it there.
		const takeOver = process.env.DEMO_VIDEO_DIR
			? null
			: t("Взяти керування", "Take control");
		await page.context().addInitScript(overlayScript(takeOver));
		await page.context().addInitScript(() => {
			try {
				localStorage.setItem("rate-ukma-theme", "light");
			} catch {
				/* storage blocked */
			}
		});
		return new Demo(page);
	}

	/** Waits, and stops the walkthrough as soon as the person takes over. */
	async wait(ms: number) {
		let left = ms / SPEED;
		do {
			await this.checkPaused();
			const step = Math.min(left, 200);
			await this.page.waitForTimeout(step);
			left -= step;
		} while (left > 0);
		await this.checkPaused();
	}

	async isPaused() {
		return this.page
			.evaluate(() => sessionStorage.getItem("__demo-paused") === "1")
			.catch(() => false);
	}

	async checkPaused() {
		if (await this.isPaused()) {
			throw new DemoPaused();
		}
	}

	/** Shows a caption and leaves time to read it (about 55 ms a character). */
	async say(text: string, { min = 2200 } = {}) {
		await this.page.evaluate((value) => {
			(window as unknown as { __demoCaption?: string }).__demoCaption = value;
			const caption = document.getElementById("__demo-caption");
			if (caption) {
				caption.textContent = value;
				caption.style.opacity = "1";
				(window as unknown as { __demoPlace?: () => void }).__demoPlace?.();
			}
		}, text);
		await this.wait(Math.max(min, text.length * 55));
	}

	async hush() {
		await this.page.evaluate(() => {
			(window as unknown as { __demoCaption?: string }).__demoCaption =
				undefined;
			const caption = document.getElementById("__demo-caption");
			if (caption) {
				caption.style.opacity = "0";
			}
		});
	}

	/** Outlines the element the walkthrough is about to use. */
	async highlight(target: Locator) {
		const box = await target.boundingBox();
		if (!box) {
			return;
		}
		await this.page.evaluate((rect) => {
			document.getElementById("__demo-ring")?.remove();
			const ring = document.createElement("div");
			ring.id = "__demo-ring";
			const pad = 6;
			ring.style.cssText =
				"position:fixed;z-index:2147483644;pointer-events:none;border:2px solid #0074a3;border-radius:10px;background:rgba(0,116,163,.06);opacity:0;transition:opacity 180ms ease-out;" +
				`left:${rect.x - pad}px;top:${rect.y - pad}px;width:${rect.width + pad * 2}px;height:${rect.height + pad * 2}px;`;
			document.documentElement.append(ring);
			requestAnimationFrame(() => {
				ring.style.opacity = "1";
			});
		}, box);
	}

	async unhighlight() {
		await this.page.evaluate(() => {
			const ring = document.getElementById("__demo-ring");
			if (!ring) {
				return;
			}
			ring.style.opacity = "0";
			setTimeout(() => ring.remove(), 200);
		});
	}

	async hover(target: Locator) {
		await target.waitFor({ state: "visible" });
		await target.scrollIntoViewIfNeeded();
		await this.wait(150);
		await this.highlight(target);
		const box = await target.boundingBox();
		if (!box) {
			throw new Error("no box for hover target");
		}
		await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
			steps: 24,
		});
		await this.wait(250);
	}

	async click(target: Locator, { after = 700 } = {}) {
		await this.hover(target);
		await this.wait(250);
		await this.page.mouse.down();
		await this.wait(90);
		await this.page.mouse.up();
		await this.unhighlight();
		await this.wait(after);
	}

	async type(target: Locator, text: string) {
		await this.click(target, { after: 200 });
		await this.page.keyboard.type(text, { delay: 85 / SPEED });
		await this.wait(600);
	}

	async scroll(dy: number) {
		const steps = Math.max(8, Math.round(Math.abs(dy) / 40));
		for (let index = 0; index < steps; index += 1) {
			await this.page.mouse.wheel(0, dy / steps);
			await this.page.waitForTimeout(25);
		}
		await this.wait(500);
	}

	async top() {
		await this.page.evaluate(() =>
			window.scrollTo({ top: 0, behavior: "smooth" }),
		);
		await this.wait(600);
	}
}

/** Signs in through the password form without any show, for autologin. */
export async function quickSignIn(
	page: Page,
	username: string,
	password: string,
) {
	await page.goto("/login");
	const usernameField = page.getByLabel("Username");
	// The shortcut listener mounts with the page; press until the form shows.
	await expect(async () => {
		if (!(await usernameField.isVisible())) {
			await page.keyboard.press("Control+Shift+D");
		}
		await expect(usernameField).toBeVisible({ timeout: 1000 });
	}).toPass({ timeout: 15_000 });
	await usernameField.fill(username);
	await page.locator("input[type=password]").fill(password);
	await page.keyboard.press("Enter");
	await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}
