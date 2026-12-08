"""Writes the deck's charts as inline-SVG fragments into charts/*.svg.html.

Run: python3 docs/presentations/final-2026/charts/charts.py
Colours come from the theme (CSS classes ch-*), so every visual direction recolours them.
Numbers and their sources: data.json next to this file.
"""

import json
import random
from pathlib import Path

HERE = Path(__file__).parent
DATA = json.loads((HERE / "data.json").read_text(encoding="utf-8"))


def write(name: str, svg: str) -> None:
    (HERE / f"{name}.svg.html").write_text(svg.strip() + "\n", encoding="utf-8", newline="\n")


def course_grid(lit: int, label: str) -> str:
    """3 008 dots, one per course offered this academic year; `lit` of them glow."""
    cov = DATA["coverage"]
    total, cols = cov["courses_available"], 56
    rows = -(-total // cols)
    step, r = 10.6, 3.3
    rng = random.Random(7)
    on = set(rng.sample(range(total), lit)) if lit else set()
    dots = []
    for i in range(total):
        x, y = 6 + (i % cols) * step, 6 + (i // cols) * step
        cls = "ch-dot on" if i in on else "ch-dot"
        dots.append(f'<circle class="{cls}" cx="{x:.1f}" cy="{y:.1f}" r="{r}"/>')
    w, h = 12 + (cols - 1) * step, 6 + rows * step
    return (
        f'<svg class="ch grid" viewBox="0 0 {w:.0f} {h:.0f}" role="img" aria-label="{label}">'
        + "".join(dots)
        + "</svg>"
    )


def reviews_by_month() -> str:
    rows = DATA["reviews_by_month"]
    w, h, left, bottom, top = 1000, 300, 20, 40, 34
    peak = max(v for _, v in rows)
    bw = (w - left * 2) / len(rows)
    parts = []
    for i, (month, v) in enumerate(rows):
        bh = (h - bottom - top) * v / peak
        x = left + i * bw + 8
        y = h - bottom - bh
        hot = "ch-bar on" if v == peak or month == "2026-11" else "ch-bar"
        parts.append(f'<rect class="{hot}" x="{x:.1f}" y="{y:.1f}" width="{bw - 16:.1f}" height="{bh:.1f}" rx="4"/>')
        if v >= 100:
            parts.append(f'<text class="ch-val" x="{x + (bw - 16) / 2:.1f}" y="{y - 8:.1f}" text-anchor="middle">{v}</text>')
        mm = month[5:]
        lab = {"01": "січ", "02": "лют", "03": "бер", "04": "кві", "05": "тра", "06": "чер",
               "07": "лип", "08": "сер", "09": "вер", "10": "жов", "11": "лис", "12": "гру"}[mm]
        parts.append(f'<text class="ch-lab" x="{x + (bw - 16) / 2:.1f}" y="{h - 16}" text-anchor="middle">{lab}</text>')
    parts.append(f'<line class="ch-axis" x1="{left}" x2="{w - left}" y1="{h - bottom}" y2="{h - bottom}"/>')
    return f'<svg class="ch" viewBox="0 0 {w} {h}" role="img" aria-label="Відгуки по місяцях">{"".join(parts)}</svg>'


def reach_by_faculty() -> str:
    rows = DATA["reach_by_faculty"]
    w, rowh, labw = 1000, 44, 330
    h = rowh * len(rows) + 10
    parts = []
    for i, f in enumerate(rows):
        y = 6 + i * rowh
        share = f["accounts"] / f["students"]
        bw = (w - labw - 90) * share / 0.6
        cls = "ch-bar on" if f["short"] == "Інформатики" else "ch-bar"
        parts.append(f'<text class="ch-lab big" x="{labw - 16}" y="{y + 24}" text-anchor="end">{f["short"]}</text>')
        parts.append(f'<rect class="ch-track" x="{labw}" y="{y + 6}" width="{w - labw - 90}" height="26" rx="6"/>')
        parts.append(f'<rect class="{cls}" x="{labw}" y="{y + 6}" width="{bw:.1f}" height="26" rx="6"/>')
        parts.append(f'<text class="ch-val big" x="{labw + bw + 10:.1f}" y="{y + 26}">{round(share * 100)}%</text>')
    avg_x = labw + (w - labw - 90) * DATA["reach_all"]["share"] / 0.6
    parts.append(f'<line class="ch-avg" x1="{avg_x:.1f}" x2="{avg_x:.1f}" y1="0" y2="{h}"/>')
    return f'<svg class="ch" viewBox="0 0 {w} {h}" role="img" aria-label="Студенти з акаунтом за факультетами">{"".join(parts)}</svg>'


def prs_cumulative() -> str:
    rows = DATA["repo_by_month"]
    w, h, left, bottom, top, right = 1000, 300, 20, 40, 52, 30
    total = sum(r["prs"] for r in rows)
    n = len(rows)
    xs = [left + i * (w - left - right) / (n - 1) for i in range(n)]
    cum, acc = [], 0
    for r in rows:
        acc += r["prs"]
        cum.append(acc)
    ys = [h - bottom - (h - bottom - top) * c / total for c in cum]
    bands = []
    for start, end, label in (("2025-09", "2025-12", "1 семестр"), ("2026-09", "2026-12", "цей семестр")):
        i0 = next(i for i, r in enumerate(rows) if r["month"] == start)
        i1 = next(i for i, r in enumerate(rows) if r["month"] == end)
        x0, x1 = xs[i0] - 20, xs[i1] + 20
        bands.append(f'<rect class="ch-band" x="{x0:.1f}" y="{top - 10}" width="{x1 - x0:.1f}" height="{h - bottom - top + 10}" rx="8"/>')
        bands.append(f'<text class="ch-lab" x="{(x0 + x1) / 2:.1f}" y="{h - bottom - 12}" text-anchor="middle">{label}</text>')
    area = f"M{xs[0]:.1f},{h - bottom} " + " ".join(f"L{x:.1f},{y:.1f}" for x, y in zip(xs, ys)) + f" L{xs[-1]:.1f},{h - bottom} Z"
    line = "M" + " L".join(f"{x:.1f},{y:.1f}" for x, y in zip(xs, ys))
    labels = []
    for i, r in enumerate(rows):
        if r["month"][5:] in ("09", "01", "05"):
            labels.append(f'<text class="ch-lab" x="{xs[i]:.1f}" y="{h - 14}" text-anchor="middle">{r["month"][5:]}.{r["month"][2:4]}</text>')
    # the label sits above-left of the end dot: the line comes in from below, so nothing crosses it
    end = f'<circle class="ch-end" cx="{xs[-1]:.1f}" cy="{ys[-1]:.1f}" r="7"/><text class="ch-val big" x="{xs[-1] - 16:.1f}" y="{ys[-1] - 16:.1f}" text-anchor="end">{total} PR</text>'
    return (
        f'<svg class="ch" viewBox="0 0 {w} {h}" role="img" aria-label="Змерджені PR наростаючим підсумком">'
        + "".join(bands)
        + f'<path class="ch-area" d="{area}"/><path class="ch-line" d="{line}"/>'
        + f'<line class="ch-axis" x1="{left}" x2="{w - right}" y1="{h - bottom}" y2="{h - bottom}"/>'
        + "".join(labels)
        + end
        + "</svg>"
    )


if __name__ == "__main__":
    write("courses-dark", course_grid(0, "3 008 дисциплін цього навчального року"))
    write("courses-lit", course_grid(DATA["coverage"]["courses_covered"], f'{DATA["coverage"]["courses_covered"]} з 3 008 дисциплін мають відгук'))
    write("reviews-by-month", reviews_by_month())
    write("reach-by-faculty", reach_by_faculty())
    write("prs-cumulative", prs_cumulative())
    print("charts written")
