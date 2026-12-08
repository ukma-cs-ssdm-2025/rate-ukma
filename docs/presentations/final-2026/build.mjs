#!/usr/bin/env node
// Builds the final deck from one file per speaker, so five people edit without merge conflicts.
//   node docs/presentations/final-2026/build.mjs            all three directions, HTML + PDF
//   node docs/presentations/final-2026/build.mjs studio     one direction
//   node docs/presentations/final-2026/build.mjs --md       only regenerate the slides*.md
//   node docs/presentations/final-2026/build.mjs studio --png <dir>   one PNG per slide
// Each part is parts/NN-*.md; its first line `<!-- [part] ... -->` names the speaker and budget
// and is dropped from the deck. `<!-- chart:name -->` inlines charts/name.svg.html.
// Image paths in a part are relative to parts/ (so link checks pass); the decks sit one level up,
// so each `src="../` loses one `../`.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const DIRECTIONS = {
  studio: { file: "slides.md", shots: "light", title: "Студія" },
  night: { file: "slides.night.md", shots: "dark", title: "Ніч" },
  paper: { file: "slides.paper.md", shots: "light", title: "Папір" },
};

const parts = readdirSync(join(here, "parts"))
  .filter((f) => /^\d\d-.*\.md$/.test(f))
  .sort()
  .map((f) =>
    readFileSync(join(here, "parts", f), "utf8")
      .replace(/^<!-- \[part\][\s\S]*?-->\s*/, "")
      .replaceAll('src="../', 'src="')
      .replace(/<!-- chart:([a-z-]+) -->/g, (_, name) =>
        readFileSync(join(here, "charts", `${name}.svg.html`), "utf8").trim(),
      )
      .trim(),
  );

const body = parts.join("\n\n---\n\n");

const pick = args.find((a) => DIRECTIONS[a]);
const names = pick ? [pick] : Object.keys(DIRECTIONS);
for (const name of names) {
  const d = DIRECTIONS[name];
  const front = [
    "---",
    "marp: true",
    `theme: ${name}`,
    "paginate: true",
    "title: Rate UKMA, фінальна презентація",
    "lang: uk",
    "size: 16:9",
    `# Generated from parts/*.md by build.mjs. Edit the parts, not this file. Direction: ${d.title}.`,
    "---",
    "",
  ].join("\n");
  const md = front + body.replaceAll("-light.png", `-${d.shots}.png`) + "\n";
  writeFileSync(join(here, d.file), md);
}
if (args.includes("--md")) process.exit(0);

const themeSet = ["themes/final-base.css", "themes/studio.css", "themes/night.css", "themes/paper.css"];
const marp = (argv) => {
  const bin = process.env.MARP_BIN;
  const [cmd, rest] = bin
    ? [bin, argv]
    : [process.platform === "win32" ? "npx.cmd" : "npx", ["-y", "@marp-team/marp-cli@4", ...argv]];
  const run = spawnSync(cmd, rest, { cwd: here, stdio: "inherit" });
  if (run.status !== 0) process.exit(run.status ?? 1);
};

const pngAt = args.indexOf("--png");
for (const name of names) {
  const src = DIRECTIONS[name].file;
  const common = [src, "--no-stdin", "--html", "--allow-local-files", "--theme-set", ...themeSet, "--"];
  if (pngAt !== -1) {
    marp([...common.slice(0, -1), "--images", "png", "--image-scale", "1", "-o", join(args[pngAt + 1], name, "s.png")]);
    continue;
  }
  const base = src.replace(/\.md$/, "");
  marp([...common.slice(0, -1), "-o", `${base}.html`]);
  marp([...common.slice(0, -1), "--pdf", "--pdf-notes", "-o", `${base}.pdf`]);
}
