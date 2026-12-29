"""Builders the catalog sync tests share: Rate UKMA's side of a diff, and draft lookups.

A new snapshot field gets its default here, once.
"""

from collections.abc import Collection, Sequence

from rating_app.sync.drafts import ChangeDraft
from rating_app.sync.snapshot import (
    RateUkmaSnapshot,
    RuCourse,
    RuDepartment,
    RuFaculty,
    RuOffering,
)


def ru_course(
    course_id: str = "ru-course",
    *,
    title: str = "Курс",
    department_id: str = "ru-dept",
    education_level: str = "BACHELOR",
    status: str = "ACTIVE",
    description: str = "",
    ukma_data_id: str | None = "ud-course",
    ratings: int = 0,
) -> RuCourse:
    return RuCourse(
        id=course_id,
        title=title,
        department_id=department_id,
        education_level=education_level,
        status=status,
        description=description,
        ukma_data_id=ukma_data_id,
        ratings=ratings,
    )


def ru_snapshot(
    *,
    faculties: Sequence[RuFaculty] = (),
    departments: Sequence[RuDepartment] = (),
    courses: Sequence[RuCourse] = (),
    offerings: Sequence[RuOffering] = (),
    speciality_names: Collection[str] = (),
) -> RateUkmaSnapshot:
    return RateUkmaSnapshot(
        faculties={row.id: row for row in faculties},
        departments={row.id: row for row in departments},
        courses={row.id: row for row in courses},
        offerings={row.id: row for row in offerings},
        instructors={},
        speciality_names=frozenset(speciality_names),
    )


def by_kind(drafts: Sequence[ChangeDraft], kind: str) -> list[ChangeDraft]:
    return [draft for draft in drafts if draft.kind == kind]


def only(drafts: Sequence[ChangeDraft], kind: str) -> ChangeDraft:
    matches = by_kind(drafts, kind)
    assert len(matches) == 1, matches
    return matches[0]


class CountingOfferings(dict[str, RuOffering]):
    """Counts whole-catalog scans; the builders must read the index instead."""

    def __init__(self, rows: dict[str, RuOffering]) -> None:
        super().__init__(rows)
        self.values_calls = 0

    def values(self):
        self.values_calls += 1
        return super().values()
