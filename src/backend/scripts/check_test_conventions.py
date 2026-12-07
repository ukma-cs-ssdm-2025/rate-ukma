"""Fail on test conventions ruff can't check (docs/testing/testing-strategy.md).

- A hardcoded "/api/v..." path: build it with reverse() so a renamed route fails loudly.
- `status_code in (401, 403)`: assert the one status the endpoint returns.

Files in HARDCODED_PATH_ALLOWLIST predate the rule. Fix a file, then remove it from the list:
the script fails on an entry that no longer breaks the rule.
"""

import ast
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIP_DIRS = {".venv", "mutants", "node_modules"}

HARDCODED_PATH_ALLOWLIST: set[str] = {
    "rating_app/views/test_auth.py",
    "rating_app/views/test_comment.py",
    "rating_app/views/test_course.py",
    "rating_app/views/test_course_offering.py",
    "rating_app/views/test_notification.py",
    "rating_app/views/test_rating.py",
    "rating_app/views/test_rating_cache_invalidation.py",
    "rating_app/views/test_rating_suggestions.py",
    "rating_app/views/test_student_stats.py",
    "rating_app/views/test_vote.py",
}


def test_files() -> list[Path]:
    return sorted(
        path
        for pattern in ("test_*.py", "conftest.py")
        for path in ROOT.rglob(pattern)
        if not SKIP_DIRS.intersection(path.relative_to(ROOT).parts)
    )


def is_api_path(node: ast.AST) -> bool:
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value.startswith("/api/v")
    if isinstance(node, ast.JoinedStr) and node.values:
        return is_api_path(node.values[0])
    return False


def is_status_tuple(node: ast.Compare) -> bool:
    left = node.left
    if not (isinstance(left, ast.Attribute) and left.attr == "status_code"):
        return False
    return any(
        isinstance(op, ast.In) and isinstance(comparator, ast.Tuple | ast.List | ast.Set)
        for op, comparator in zip(node.ops, node.comparators, strict=True)
    )


def check(path: Path) -> tuple[list[str], bool]:
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    name = str(path.relative_to(ROOT))
    problems: list[str] = []
    has_api_path = False
    in_fstring = {
        id(part)
        for node in ast.walk(tree)
        if isinstance(node, ast.JoinedStr)
        for part in node.values
    }
    for node in ast.walk(tree):
        if id(node) not in in_fstring and is_api_path(node):
            has_api_path = True
            if name not in HARDCODED_PATH_ALLOWLIST:
                problems.append(f"{name}:{node.lineno}: hardcoded API path, use reverse()")
        if isinstance(node, ast.Compare) and is_status_tuple(node):
            problems.append(f"{name}:{node.lineno}: assert one status code, not a set of them")
    return problems, has_api_path


def main() -> int:
    problems: list[str] = []
    with_api_paths: set[str] = set()
    for path in test_files():
        file_problems, has_api_path = check(path)
        problems += file_problems
        if has_api_path:
            with_api_paths.add(str(path.relative_to(ROOT)))
    for stale in sorted(HARDCODED_PATH_ALLOWLIST - with_api_paths):
        problems.append(
            f"{stale} has no hardcoded API path: remove it from HARDCODED_PATH_ALLOWLIST"
        )
    for problem in problems:
        print(problem, file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
