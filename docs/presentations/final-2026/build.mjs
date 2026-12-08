#!/usr/bin/env node
// Builds the final deck from one file per speaker, so five people edit without merge conflicts.
//   node docs/presentations/final-2026/build.mjs              slides.md, slides.html, slides.pdf
//   node docs/presentations/final-2026/build.mjs --md         only regenerate slides.md
//   node docs/presentations/final-2026/build.mjs --png <dir>  one PNG per slide
// Each part is parts/NN-*.md; its first line `<!-- [part] ... -->` names the speaker and budget
// and is dropped from the deck. `<!-- chart:name -->` inlines charts/name.svg.html.
// Image paths in a part are relative to parts/ (so link checks pass); slides.md sits one level up,
// so each `src="../` loses one `../`.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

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

const front = [
  "---",
  "marp: true",
  "theme: studio",
  "paginate: true",
  "title: Rate UKMA, фінальна презентація",
  "lang: uk",
  "size: 16:9",
  "# Generated from parts/*.md by build.mjs. Edit the parts, not this file.",
  "---",
  "",
].join("\n");
writeFileSync(join(here, "slides.md"), front + body + "\n");
if (args.includes("--md")) process.exit(0);

const themeSet = ["themes/final-base.css", "themes/studio.css"];
// Node refuses to spawn npx.cmd without a shell (EINVAL), so on Windows run npm's npx-cli.js with node.
const npx =
  process.platform === "win32"
    ? [process.execPath, [join(dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js")]]
    : ["npx", []];
const marp = (argv) => {
  const bin = process.env.MARP_BIN;
  const [cmd, rest] = bin ? [bin, argv] : [npx[0], [...npx[1], "-y", "@marp-team/marp-cli@4", ...argv]];
  const run = spawnSync(cmd, rest, { cwd: here, stdio: "inherit" });
  if (run.status !== 0) process.exit(run.status ?? 1);
};

const pngAt = args.indexOf("--png");
const common = ["slides.md", "--no-stdin", "--html", "--allow-local-files", "--theme-set", ...themeSet];
if (pngAt !== -1) {
  marp([...common, "--images", "png", "--image-scale", "1", "-o", join(args[pngAt + 1], "s.png")]);
} else {
  marp([...common, "-o", "slides.html"]);
  marp([...common, "--pdf", "--pdf-notes", "-o", "slides.pdf"]);
}
