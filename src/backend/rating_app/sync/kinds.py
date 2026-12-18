"""Every kind of change a sync run can propose, in apply order.

The never-auto set is derived here, never listed by hand: a kind in the
`mapping` group, one that can move ratings between courses, one that drops
students' enrollments, or one marked `never_auto` always needs a person. The
database check constraint on `SyncPolicy` is built from the same tuple, so
adding such a kind without a migration fails CI.
"""

from __future__ import annotations

from dataclasses import dataclass

TEACHERS = "teachers"
CATALOG = "catalog"
ENROLLMENTS = "enrollments"

LINK = "link"
NEW = "new"
CHANGE = "change"
MAPPING = "mapping"
REMOVED = "removed"


@dataclass(frozen=True, slots=True)
class SyncKind:
    name: str
    source: str
    group: str
    order: int
    moves_ratings: bool = False
    drops_enrollments: bool = False
    # Needs a person for another reason: a student's identity, or enrollments
    # until a month of runs has matched the reviews (ADR-0027).
    never_auto: bool = False


KINDS: tuple[SyncKind, ...] = (
    SyncKind("new_faculty", CATALOG, NEW, 10),
    SyncKind("link_faculty", CATALOG, LINK, 11),
    SyncKind("change_faculty", CATALOG, CHANGE, 12),
    SyncKind("new_department", CATALOG, NEW, 20),
    SyncKind("link_department", CATALOG, LINK, 21),
    SyncKind("change_department", CATALOG, CHANGE, 22),
    SyncKind("new_course", CATALOG, NEW, 30),
    SyncKind("link_course", CATALOG, LINK, 31),
    SyncKind("change_course", CATALOG, CHANGE, 32),
    SyncKind("new_offering", CATALOG, NEW, 40),
    SyncKind("link_offering", CATALOG, LINK, 41),
    SyncKind("change_offering", CATALOG, CHANGE, 42),
    # A speciality row САЗ does not list: older scrapes wrote rows no sync took
    # back. Removing one can take a mandatory course out of a student's plan.
    SyncKind("change_specialities", CATALOG, CHANGE, 43, never_auto=True),
    SyncKind("teacher_created", TEACHERS, NEW, 50),
    SyncKind("teacher_link_added", TEACHERS, CHANGE, 51),
    SyncKind("teacher_link_removed", TEACHERS, CHANGE, 52),
    # Relink before place and move, so a move sees the course's new link;
    # merge last, once every offering is where it belongs.
    SyncKind("relink_course", CATALOG, MAPPING, 60),
    SyncKind("place_offering", CATALOG, MAPPING, 61),
    SyncKind("move_offering", CATALOG, MAPPING, 62, moves_ratings=True),
    SyncKind("merge_courses", CATALOG, MAPPING, 63, moves_ratings=True),
    SyncKind("removed_course", CATALOG, REMOVED, 70),
    SyncKind("removed_offering", CATALOG, REMOVED, 71),
    SyncKind("cancelled_offering", CATALOG, REMOVED, 72, drops_enrollments=True),
    # Students first, so an enrollment finds the student it names.
    SyncKind("link_student", ENROLLMENTS, LINK, 80, never_auto=True),
    SyncKind("new_student", ENROLLMENTS, NEW, 81, never_auto=True),
    SyncKind("new_enrollment", ENROLLMENTS, NEW, 82, never_auto=True),
    SyncKind("change_enrollment", ENROLLMENTS, CHANGE, 83, never_auto=True),
    SyncKind("dropped_enrollment", ENROLLMENTS, REMOVED, 84, drops_enrollments=True),
)

KIND_BY_NAME: dict[str, SyncKind] = {kind.name: kind for kind in KINDS}

# The UKMA Data lists a kind's changes come from; an apply saves only the
# cursors of the lists whose kinds it applied (D2).
KIND_LISTS: dict[str, tuple[str, ...]] = {
    "new_faculty": ("faculties",),
    "link_faculty": ("faculties",),
    "change_faculty": ("faculties",),
    "new_department": ("departments",),
    "link_department": ("departments",),
    "change_department": ("departments",),
    "new_course": ("courses",),
    "link_course": ("courses",),
    "change_course": ("courses",),
    "new_offering": ("offerings",),
    "link_offering": ("offerings",),
    "change_offering": ("offerings",),
    "change_specialities": ("offerings",),
    "teacher_created": (),
    "teacher_link_added": (),
    "teacher_link_removed": (),
    "relink_course": ("courses",),
    "place_offering": ("offerings",),
    "move_offering": ("offerings",),
    "merge_courses": ("courses", "offerings"),
    # An acknowledgement writes nothing and saves no cursor.
    "removed_course": (),
    "removed_offering": (),
    # Writes enrollments only, which no UKMA Data list cursor covers.
    "cancelled_offering": (),
    # The enrollments run reads every list from 0 and saves no cursor.
    "link_student": (),
    "new_student": (),
    "new_enrollment": (),
    "change_enrollment": (),
    "dropped_enrollment": (),
}

NEVER_AUTO_KINDS: tuple[str, ...] = tuple(
    sorted(
        kind.name
        for kind in KINDS
        if kind.group == MAPPING or kind.moves_ratings or kind.drops_enrollments or kind.never_auto
    )
)
