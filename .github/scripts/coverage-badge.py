#!/usr/bin/env python3
"""Draw a README coverage badge from the line totals of a Cobertura report.

Usage: coverage-badge.py <label> <coverage.xml> <output.svg>
"""

import sys
import xml.etree.ElementTree as ET
from pathlib import Path

COLORS = [
    (95, "#4c1"),
    (90, "#97CA00"),
    (75, "#a4a61d"),
    (60, "#dfb317"),
    (40, "#fe7d37"),
    (0, "#e05d44"),
]

TEMPLATE = """<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="99" height="20" role="img" aria-label="{label}: {percent}%">
    <linearGradient id="b" x2="0" y2="100%">
        <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>
        <stop offset="1" stop-opacity=".1"/>
    </linearGradient>
    <mask id="a">
        <rect width="99" height="20" rx="3" fill="#fff"/>
    </mask>
    <g mask="url(#a)">
        <path fill="#555" d="M0 0h63v20H0z"/>
        <path fill="{color}" d="M63 0h36v20H63z"/>
        <path fill="url(#b)" d="M0 0h99v20H0z"/>
    </g>
    <g fill="#fff" text-anchor="middle" font-family="DejaVu Sans,Verdana,Geneva,sans-serif" font-size="11">
        <text x="31.5" y="15" fill="#010101" fill-opacity=".3">{label}</text>
        <text x="31.5" y="14">{label}</text>
        <text x="80" y="15" fill="#010101" fill-opacity=".3">{percent}%</text>
        <text x="80" y="14">{percent}%</text>
    </g>
</svg>
"""


def rounded_percent(covered: int, valid: int) -> int:
    """Round like the PR coverage comment: 100 and 0 only when exact."""
    percent = covered / valid * 100
    if 99 < percent < 100:
        return 99
    if 0 < percent < 1:
        return 1
    return int(percent + 0.5)


def main(label: str, report: str, output: str) -> None:
    totals = ET.parse(report).getroot().attrib
    percent = rounded_percent(int(totals["lines-covered"]), int(totals["lines-valid"]))
    color = next(color for floor, color in COLORS if percent >= floor)
    Path(output).write_text(TEMPLATE.format(label=label, percent=percent, color=color))
    print(f"{label}: {percent}%")


if __name__ == "__main__":
    main(*sys.argv[1:])
