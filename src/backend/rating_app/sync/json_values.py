"""Read the loosely typed JSON that sync stores without trusting its shape.

`SyncChange.after`, `before` and snapshot rows are JSON columns written by
older runs too, so readers take whatever is there and fall back to empty.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from typing import Any, cast


def as_dict(value: object) -> dict[str, Any]:
    return cast(dict[str, Any], value) if isinstance(value, dict) else {}


def as_list(value: object) -> list[object]:
    return cast(list[object], value) if isinstance(value, list) else []


def as_text(value: object) -> str | None:
    """A non-empty string, or None for anything else."""
    return value if isinstance(value, str) and value else None


def as_id(value: object) -> str | None:
    """Any id-like value as a string; None and empty values are None."""
    if value is None:
        return None
    return str(value) or None


def as_uuid(value: object) -> uuid.UUID | None:
    """A UUID parsed from any id-like value, or None when it is not one."""
    if value is None:
        return None
    try:
        return uuid.UUID(str(value))
    except ValueError:
        return None


def as_uuids(values: Iterable[object]) -> set[uuid.UUID]:
    return {parsed for value in values if (parsed := as_uuid(value)) is not None}
