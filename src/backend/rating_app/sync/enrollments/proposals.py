"""Propose enrollment changes from UKMA Data's lists (ADR-0027).

Pure over the two sides. Only offerings of the current academic year and later
that UKMA Data links are compared, and only those whose list UKMA Data has read
(it published at least one row for them, live or removed): an offering it never
read keeps its enrollments. A student is matched by UKMA Data id, else by email
and first name among students not yet linked (ADR-0013); two UKMA Data
students are never merged into one.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field

from rating_app.application_schemas import ukma_data_api as ud
from rating_app.models.choices import EducationLevel, EnrollmentStatus
from rating_app.sync.drafts import ChangeDraft
from rating_app.sync.enrollments.snapshot import EnrollmentSnapshot, RuEnrollmentRow, RuStudent

ATTENDED = frozenset({EnrollmentStatus.ENROLLED.value, EnrollmentStatus.FORCED.value})

AMBIGUOUS_STUDENT = "ambiguous_student"
STUDENT_CLAIMED = "student_claimed"
NO_EMAIL = "student_without_email"
UNKNOWN_SPECIALITY = "unknown_speciality"
BAD_NAME = "bad_name"
# A site student with no email cannot be matched (ADR-0013), so it is never
# dropped, and a САЗ student who may be them is not created twice.
SITE_STUDENT_WITHOUT_EMAIL = "site_student_without_email"
MAY_BE_SITE_STUDENT = "may_be_site_student"
# САЗ marks the course «Курс не відбувся» or no longer lists it.
NOT_HELD_OFFERING = "not_held_offering"


@dataclass
class EnrollmentProposals:
    drafts: list[ChangeDraft] = field(default_factory=list)
    skipped: dict[str, set[str]] = field(default_factory=lambda: defaultdict(set))
    # САЗ code -> kind -> count, for the offerings that get changes.
    by_offering: dict[str, Counter[str]] = field(default_factory=lambda: defaultdict(Counter))
    # Attended site rows in the offerings UKMA Data read: the base of the
    # mass-drop guard, so a partial read cannot drop most of what it read.
    compared: int = 0

    def counts(self) -> dict[str, object]:
        counts: dict[str, object] = dict(sorted(Counter(d.kind for d in self.drafts).items()))
        counts["skipped"] = {reason: len(ids) for reason, ids in sorted(self.skipped.items())}
        counts["offerings"] = len(self.by_offering)
        return counts


def latest_rows(pages: Iterable[ud.Enrollment]) -> dict[str, ud.Enrollment]:
    """The newest copy of each enrollment the read returned."""
    rows: dict[str, ud.Enrollment] = {}
    for row in pages:
        seen = rows.get(row.id)
        if seen is None or row.change_no > seen.change_no:
            rows[row.id] = row
    return rows


def propose_enrollment_changes(
    rows: Iterable[ud.Enrollment], ru: EnrollmentSnapshot
) -> EnrollmentProposals:
    result = EnrollmentProposals()
    in_scope = [row for row in rows if row.offering_id in ru.offerings]
    listed: dict[str, dict[str, str]] = defaultdict(dict)  # ud offering -> ud student -> status
    identities: dict[str, ud.EnrollmentStudent] = {}
    first_seen: dict[str, ud.Enrollment] = {}
    read_offerings: set[str] = set()
    withdrawn: set[tuple[str, str]] = set()  # (ud offering, ud student) САЗ marks «виписано»
    for row in sorted(in_scope, key=lambda r: r.change_no):
        read_offerings.add(row.offering_id)
        if row.removed_at is not None:
            continue
        if row.status != ud.EnrollmentStatus.enrolled:
            withdrawn.add((row.offering_id, row.student.id))
            continue
        status = EnrollmentStatus.FORCED if row.is_forced else EnrollmentStatus.ENROLLED
        student = row.student.id
        # A person on one list twice (two programme records) attends once; forced wins.
        if listed[row.offering_id].get(student) != EnrollmentStatus.FORCED.value:
            listed[row.offering_id][student] = status.value
        identities[student] = row.student
        first_seen.setdefault(student, row)

    rows_by_offering: dict[str, list[tuple[str, RuEnrollmentRow]]] = defaultdict(list)
    for (offering_id, student_id), ru_row in sorted(ru.rows.items()):
        rows_by_offering[offering_id].append((student_id, ru_row))
    # First-name keys of the site's students without an email, per САЗ offering.
    no_email_names: dict[str, set[str]] = defaultdict(set)
    for ud_offering_id in read_offerings:
        for student_id, _ in rows_by_offering.get(ru.offerings[ud_offering_id].id, []):
            student = ru.students.get(student_id)
            if student is not None and not student.email and student.ukma_data_id is None:
                no_email_names[ud_offering_id].add(student.first_name_key)
    possible_site_students = {
        student
        for offering_id, wanted in listed.items()
        for student in wanted
        if (identities[student].first_name_key or "") in no_email_names.get(offering_id, set())
    }
    resolved, pending = _resolve_students(
        identities, first_seen, ru, result, possible_site_students
    )

    for ud_offering_id in sorted(read_offerings):
        offering = ru.offerings[ud_offering_id]
        display: dict[str, object] = {"name": f"{offering.code} {offering.title}"}
        wanted = listed.get(ud_offering_id, {})
        kept: set[str] = set()
        listed_identities = {_identity_key(identities[s]) for s in wanted}
        for ud_student, status in sorted(wanted.items()):
            ru_student = resolved.get(ud_student)
            if ru_student is None and ud_student not in pending:
                continue
            row = ru.rows.get((offering.id, ru_student)) if ru_student else None
            if ru_student is not None:
                kept.add(ru_student)
            after: dict[str, object] = {
                "saz_code": offering.code,
                "student": ud_student,
                "status": status,
            }
            if row is None:
                result.drafts.append(
                    ChangeDraft(
                        kind="new_enrollment",
                        key=f"{offering.id}:{ud_student}",
                        ukma_data_id=ud_offering_id,
                        after={**after, "offering_id": offering.id},
                        requires=[pending[ud_student]] if ud_student in pending else [],
                        display=display,
                    )
                )
                result.by_offering[offering.code]["new_enrollment"] += 1
            elif row.status != status:
                result.drafts.append(
                    ChangeDraft(
                        kind="change_enrollment",
                        key=row.id,
                        ukma_data_id=ud_offering_id,
                        target_id=row.id,
                        before={"status": row.status},
                        after={
                            **after,
                            # Not by a link nobody approved yet.
                            "auto": row.status == EnrollmentStatus.DROPPED.value
                            and ud_student not in pending,
                        },
                        display=display,
                    )
                )
                result.by_offering[offering.code]["change_enrollment"] += 1
        for student_id, row in rows_by_offering.get(offering.id, []):
            if row.status not in ATTENDED:
                continue
            result.compared += 1
            if student_id in kept:
                continue
            student = ru.students.get(student_id)
            if student is not None and not student.email and student.ukma_data_id is None:
                result.skipped[SITE_STUDENT_WITHOUT_EMAIL].add(student_id)
                continue
            # One UKMA Data could not resolve is not dropped for being unresolved.
            if (
                student is not None
                and student.ukma_data_id is None
                and (student.email, student.first_name_key) in listed_identities
            ):
                continue
            ud_id = student.ukma_data_id if student and student.ukma_data_id else ""
            result.drafts.append(
                ChangeDraft(
                    kind="dropped_enrollment",
                    key=row.id,
                    ukma_data_id=ud_offering_id,
                    target_id=row.id,
                    before={"status": row.status},
                    after={
                        "saz_code": offering.code,
                        "student": ud_id,
                        "status": EnrollmentStatus.DROPPED.value,
                        # Not for a student who only vanished from the list.
                        "auto": (ud_offering_id, ud_id) in withdrawn,
                    },
                    display=display,
                )
            )
            result.by_offering[offering.code]["dropped_enrollment"] += 1
    return result


def _identity_key(student: ud.EnrollmentStudent) -> tuple[str, str]:
    return ((student.email or "").lower(), student.first_name_key or "")


def _resolve_students(
    identities: dict[str, ud.EnrollmentStudent],
    first_seen: dict[str, ud.Enrollment],
    ru: EnrollmentSnapshot,
    result: EnrollmentProposals,
    possible_site_students: set[str],
) -> tuple[dict[str, str], dict[str, dict[str, str]]]:
    """UKMA Data student -> Rate UKMA student id, and the requirement an
    enrollment of a student not linked yet waits on."""
    linked = ru.students_by_ukma_id()
    unlinked = ru.unlinked_by_identity()
    resolved: dict[str, str] = {}
    pending: dict[str, dict[str, str]] = {}
    claimed: dict[str, str] = {}
    for ud_id in sorted(identities):
        identity = identities[ud_id]
        if ud_id in linked:
            resolved[ud_id] = linked[ud_id].id
            continue
        if not identity.email or not identity.first_name_key:
            result.skipped[NO_EMAIL].add(ud_id)
            continue
        candidates = unlinked.get(_identity_key(identity), [])
        if len(candidates) > 1:
            result.skipped[AMBIGUOUS_STUDENT].add(ud_id)
            continue
        if len(candidates) == 1:
            student = candidates[0]
            if student.id in claimed:
                result.skipped[STUDENT_CLAIMED].add(ud_id)
                result.skipped[STUDENT_CLAIMED].add(claimed[student.id])
                continue
            claimed[student.id] = ud_id
            resolved[ud_id] = student.id
            pending[ud_id] = {"kind": "link_student", "key": ud_id}
            result.drafts.append(_link_student(student, ud_id))
            continue
        if ud_id in possible_site_students:
            result.skipped[MAY_BE_SITE_STUDENT].add(ud_id)
            continue
        draft = _new_student(identity, first_seen[ud_id], ru, result)
        if draft is not None:
            pending[ud_id] = {"kind": "new_student", "key": ud_id}
            result.drafts.append(draft)
    # A pair two UKMA Data students claim is neither one's: unlink both.
    for ud_id in result.skipped.get(STUDENT_CLAIMED, set()):
        if pending.get(ud_id, {}).get("kind") == "link_student":
            pending.pop(ud_id)
            resolved.pop(ud_id, None)
            result.drafts = [
                d for d in result.drafts if not (d.kind == "link_student" and d.key == ud_id)
            ]
    return resolved, pending


def _link_student(student: RuStudent, ud_id: str) -> ChangeDraft:
    return ChangeDraft(
        kind="link_student",
        key=ud_id,
        ukma_data_id=ud_id,
        target_id=student.id,
        before={"ukma_data_id": None},
        after={"ukma_data_id": ud_id},
    )


def _new_student(
    identity: ud.EnrollmentStudent,
    row: ud.Enrollment,
    ru: EnrollmentSnapshot,
    result: EnrollmentProposals,
) -> ChangeDraft | None:
    if identity.programme not in ru.speciality_names:
        result.skipped[UNKNOWN_SPECIALITY].add(identity.id)
        return None
    words = identity.full_name.split()
    if len(words) < 2:
        result.skipped[BAD_NAME].add(identity.id)
        return None
    offering = ru.offerings[row.offering_id]
    level = offering.education_level or EducationLevel.BACHELOR.value
    return ChangeDraft(
        kind="new_student",
        key=identity.id,
        ukma_data_id=identity.id,
        after={
            "ukma_data_id": identity.id,
            "email": (identity.email or "").lower(),
            "last_name": words[0],
            "first_name": words[1],
            "patronymic": " ".join(words[2:]),
            "speciality": identity.programme,
            "education_level": level,
            "program_start_academic_year_start": row.academic_year - row.study_year + 1,
        },
        display={"name": " ".join(words[:2])},
    )
