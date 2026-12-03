import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

/** Captions and the checklist speak Ukrainian unless DEMO_LANG=en. */
export const LANG = process.env.DEMO_LANG === "en" ? "en" : "uk";

export function t(uk: string, en: string): string {
	return LANG === "en" ? en : uk;
}

/** Speeds the walkthrough up or down: DEMO_SPEED=2 is twice as fast. */
const SPEED = Number(process.env.DEMO_SPEED ?? "1") || 1;

/** A visible arrow pointer and a caption bar, so a recording reads on its own. */
const overlayScript = `
(() => {
	const install = () => {
		if (document.getElementById("__demo-cursor")) return;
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
		caption.style.cssText = "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483645;pointer-events:none;max-width:880px;padding:14px 22px;border-radius:12px;background:rgba(17,24,39,.92);color:#fff;font:500 18px/1.45 system-ui,-apple-system,'Segoe UI',sans-serif;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.25);transition:opacity 200ms;opacity:0;";
		document.documentElement.appendChild(caption);
		if (window.__demoCaption) { caption.textContent = window.__demoCaption; caption.style.opacity = "1"; }
	};
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
	else install();
})();
`;

export class Demo {
	constructor(readonly page: Page) {}

	static async start(page: Page): Promise<Demo> {
		await page.context().addInitScript(overlayScript);
		await page.context().addInitScript(() => {
			try {
				localStorage.setItem("rate-ukma-theme", "light");
			} catch {
				/* storage blocked */
			}
		});
		return new Demo(page);
	}

	async wait(ms: number) {
		await this.page.waitForTimeout(ms / SPEED);
	}

	/** Shows a caption and leaves time to read it (about 55 ms a character). */
	async say(text: string, { min = 2200 } = {}) {
		await this.page.evaluate((value) => {
			(window as unknown as { __demoCaption?: string }).__demoCaption = value;
			const caption = document.getElementById("__demo-caption");
			if (caption) {
				caption.textContent = value;
				caption.style.opacity = "1";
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
