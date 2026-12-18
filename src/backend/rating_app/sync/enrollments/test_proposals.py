"""The enrollment proposals, pure over both sides (ADR-0027)."""

from __future__ import annotations

from typing import Any

from rating_app.application_schemas import ukma_data_api as ud
from rating_app.sync.enrollments.proposals import (
    AMBIGUOUS_STUDENT,
    MAY_BE_SITE_STUDENT,
    NO_EMAIL,
    SITE_STUDENT_WITHOUT_EMAIL,
    STUDENT_CLAIMED,
    UNKNOWN_SPECIALITY,
    latest_rows,
    propose_enrollment_changes,
)
from rating_app.sync.enrollments.snapshot import (
    EnrollmentSnapshot,
    RuEnrollmentOffering,
    RuEnrollmentRow,
    RuStudent,
)

OFFERING = RuEnrollmentOffering(
    id="ru-off", code="900001", title="Тестова дисципліна", education_level="BACHELOR"
)
OTHER = RuEnrollmentOffering(
    id="ru-off-2", code="900002", title="Інша дисципліна", education_level="BACHELOR"
)
SPECIALITY = "Тестова спеціальність"


def _row(
    student: str,
    *,
    offering: str = "ud-off",
    email: str | None = None,
    first: str | None = "тарас",
    name: str = "Тестенко Тарас Іванович",
    status: str = "enrolled",
    forced: bool = False,
    change_no: int = 1,
    row_id: str | None = None,
    removed: bool = False,
    programme: str = SPECIALITY,
) -> ud.Enrollment:
    return ud.Enrollment.model_validate(
        {
            "id": row_id or f"e-{offering}-{student}",
            "offeringId": offering,
            "sazCode": "900001",
            "academicYear": 2026,
            "programmeRecordId": f"spr-{student}",
            "student": {
                "id": student,
                "email": email if email is not None else f"{student}@example.test",
                "firstNameKey": first,
                "fullName": name,
                "programme": programme,
            },
            "kind": "elective",
            "status": status,
            "isStudentActive": True,
            "isForced": forced,
            "groupNo": None,
            "studyYear": 3,
            "changeNo": change_no,
            "removedAt": "2026-12-01T00:00:00Z" if removed else None,
        }
    )


def _student(
    sid: str,
    *,
    ud_id: str | None = None,
    email: str | None = None,
    first: str = "тарас",
) -> RuStudent:
    return RuStudent(
        id=sid,
        ukma_data_id=ud_id,
        email=f"{sid}@example.test" if email is None else email,
        first_name_key=first,
    )


def _ru(
    *,
    students: tuple[RuStudent, ...] = (),
    rows: dict[tuple[str, str], RuEnrollmentRow] | None = None,
) -> EnrollmentSnapshot:
    return EnrollmentSnapshot(
        offerings={"ud-off": OFFERING, "ud-off-2": OTHER},
        rows=rows or {},
        students={s.id: s for s in students},
        speciality_names=frozenset({SPECIALITY}),
    )


def _kinds(result) -> list[tuple[str, Any]]:
    return sorted((d.kind, d.key) for d in result.drafts)


def test_a_linked_student_already_enrolled_proposes_nothing():
    ru = _ru(
        students=(_student("s1", ud_id="u1"),),
        rows={("ru-off", "s1"): RuEnrollmentRow(id="en1", status="ENROLLED")},
    )

    result = propose_enrollment_changes([_row("u1")], ru)

    assert result.drafts == []


def test_an_unlinked_student_is_linked_by_email_and_first_name():
    ru = _ru(
        students=(_student("s1", email="u1@example.test"),),
        rows={("ru-off", "s1"): RuEnrollmentRow(id="en1", status="ENROLLED")},
    )

    result = propose_enrollment_changes([_row("u1")], ru)

    assert _kinds(result) == [("link_student", "u1")]
    link = result.drafts[0]
    assert link.target_id == "s1"
    assert link.after == {"ukma_data_id": "u1"}


def test_a_student_the_site_lacks_is_created_and_enrolled_after_creation():
    result = propose_enrollment_changes([_row("u1")], _ru())

    assert _kinds(result) == [("new_enrollment", "ru-off:u1"), ("new_student", "u1")]
    student = next(d for d in result.drafts if d.kind == "new_student")
    assert student.after["last_name"] == "Тестенко"
    assert student.after["first_name"] == "Тарас"
    assert student.after["patronymic"] == "Іванович"
    assert student.after["program_start_academic_year_start"] == 2024
    enrollment = next(d for d in result.drafts if d.kind == "new_enrollment")
    assert enrollment.requires == [{"kind": "new_student", "key": "u1"}]
    assert enrollment.after["offering_id"] == "ru-off"
    assert enrollment.after["status"] == "ENROLLED"
    assert result.by_offering["900001"]["new_enrollment"] == 1


def test_a_forced_listing_changes_the_status_and_wins_over_a_second_record():
    ru = _ru(
        students=(_student("s1", ud_id="u1"),),
        rows={("ru-off", "s1"): RuEnrollmentRow(id="en1", status="ENROLLED")},
    )
    rows = [_row("u1", row_id="a", change_no=1), _row("u1", row_id="b", forced=True, change_no=2)]

    result = propose_enrollment_changes(rows, ru)

    assert _kinds(result) == [("change_enrollment", "en1")]
    assert result.drafts[0].before == {"status": "ENROLLED"}
    assert result.drafts[0].after["status"] == "FORCED"


def test_a_student_gone_from_a_read_list_is_dropped():
    ru = _ru(
        students=(_student("s1", ud_id="u1"), _student("s2", ud_id="u2")),
        rows={
            ("ru-off", "s1"): RuEnrollmentRow(id="en1", status="ENROLLED"),
            ("ru-off", "s2"): RuEnrollmentRow(id="en2", status="FORCED"),
        },
    )
    rows = [_row("u1"), _row("u2", status="unenrolled", change_no=2)]

    result = propose_enrollment_changes(rows, ru)

    assert _kinds(result) == [("dropped_enrollment", "en2")]
    drop = result.drafts[0]
    assert drop.before == {"status": "FORCED"}
    assert drop.after["status"] == "DROPPED"
    assert drop.display == {"name": "900001 Тестова дисципліна"}


def test_a_removed_row_drops_too():
    ru = _ru(
        students=(_student("s1", ud_id="u1"),),
        rows={("ru-off", "s1"): RuEnrollmentRow(id="en1", status="ENROLLED")},
    )

    result = propose_enrollment_changes([_row("u1", removed=True)], ru)

    assert _kinds(result) == [("dropped_enrollment", "en1")]


def test_an_offering_ukma_data_never_listed_keeps_its_enrollments():
    ru = _ru(
        students=(_student("s1", ud_id="u1"), _student("s2", ud_id="u2")),
        rows={
            ("ru-off", "s1"): RuEnrollmentRow(id="en1", status="ENROLLED"),
            ("ru-off-2", "s2"): RuEnrollmentRow(id="en2", status="ENROLLED"),
        },
    )

    result = propose_enrollment_changes([_row("u1")], ru)

    assert result.drafts == []


def test_a_dropped_row_already_dropped_is_left_alone():
    ru = _ru(
        students=(_student("s1", ud_id="u1"), _student("s2", ud_id="u2")),
        rows={
            ("ru-off", "s1"): RuEnrollmentRow(id="en1", status="ENROLLED"),
            ("ru-off", "s2"): RuEnrollmentRow(id="en2", status="DROPPED"),
        },
    )

    result = propose_enrollment_changes([_row("u1")], ru)

    assert result.drafts == []


def test_offerings_outside_the_site_scope_are_ignored():
    result = propose_enrollment_changes([_row("u1", offering="ud-elsewhere")], _ru())

    assert result.drafts == []
    assert not result.skipped


def test_two_site_students_with_one_identity_are_skipped_and_never_dropped():
    ru = _ru(
        students=(
            _student("s1", email="u1@example.test"),
            _student("s2", email="u1@example.test"),
        ),
        rows={("ru-off", "s1"): RuEnrollmentRow(id="en1", status="ENROLLED")},
    )

    result = propose_enrollment_changes([_row("u1")], ru)

    assert result.drafts == []
    assert result.skipped[AMBIGUOUS_STUDENT] == {"u1"}


def test_two_ukma_data_students_claiming_one_site_student_link_neither():
    ru = _ru(
        students=(_student("s1", email="same@example.test"),),
        rows={("ru-off", "s1"): RuEnrollmentRow(id="en1", status="ENROLLED")},
    )
    rows = [
        _row("u1", email="same@example.test"),
        _row("u2", email="same@example.test", change_no=2),
    ]

    result = propose_enrollment_changes(rows, ru)

    assert [d.kind for d in result.drafts if d.kind == "link_student"] == []
    assert result.skipped[STUDENT_CLAIMED] == {"u1", "u2"}
    assert "dropped_enrollment" not in {d.kind for d in result.drafts}


def test_students_without_email_or_known_speciality_are_skipped():
    rows = [
        _row("u1", first=None),
        _row("u2", programme="Невідома програма", change_no=2),
    ]

    result = propose_enrollment_changes(rows, _ru())

    assert result.drafts == []
    assert result.skipped[NO_EMAIL] == {"u1"}
    assert result.skipped[UNKNOWN_SPECIALITY] == {"u2"}


def test_counts_name_every_kind_skip_and_offering():
    ru = _ru(students=(_student("s9", ud_id="u9"),))
    rows = [_row("u1"), _row("u2", first=None, change_no=2)]

    counts = propose_enrollment_changes(rows, ru).counts()

    assert counts == {
        "new_enrollment": 1,
        "new_student": 1,
        "skipped": {NO_EMAIL: 1},
        "offerings": 1,
    }


def test_latest_rows_keeps_the_newest_copy_of_each_row():
    old = _row("u1", row_id="a", change_no=1)
    new = _row("u1", row_id="a", status="unenrolled", change_no=5)

    assert latest_rows([new, old]) == {"a": new}


def test_a_shared_email_with_another_first_name_is_not_the_same_student():
    # ADR-0013: email and first name together, never email alone.
    ru = _ru(
        students=(_student("s1", email="u1@example.test", first="олена"),),
        rows={("ru-off", "s1"): RuEnrollmentRow(id="en1", status="ENROLLED")},
    )

    result = propose_enrollment_changes([_row("u1")], ru)

    assert "link_student" not in {d.kind for d in result.drafts}
    assert ("new_student", "u1") in _kinds(result)


def test_a_site_student_without_email_is_neither_dropped_nor_created_again():
    ru = _ru(
        students=(_student("s1", email=""),),
        rows={("ru-off", "s1"): RuEnrollmentRow(id="en1", status="ENROLLED")},
    )

    result = propose_enrollment_changes([_row("u1")], ru)

    assert result.drafts == []
    assert result.skipped[SITE_STUDENT_WITHOUT_EMAIL] == {"s1"}
    assert result.skipped[MAY_BE_SITE_STUDENT] == {"u1"}


def test_compared_counts_attended_rows_of_the_offerings_read_only():
    ru = _ru(
        students=(_student("s1", ud_id="u1"), _student("s2", ud_id="u2")),
        rows={
            ("ru-off", "s1"): RuEnrollmentRow(id="en1", status="ENROLLED"),
            ("ru-off", "s3"): RuEnrollmentRow(id="en3", status="DROPPED"),
            ("ru-off-2", "s2"): RuEnrollmentRow(id="en2", status="ENROLLED"),
        },
    )

    result = propose_enrollment_changes([_row("u1")], ru)

    assert result.compared == 1


def test_a_linked_student_absent_from_the_list_is_dropped_despite_a_twin():
    # Two linked site students share an email and first name; only one is listed.
    ru = _ru(
        students=(
            _student("s1", ud_id="u1", email="twin@example.test"),
            _student("s2", ud_id="u2", email="twin@example.test"),
        ),
        rows={
            ("ru-off", "s1"): RuEnrollmentRow(id="en1", status="ENROLLED"),
            ("ru-off", "s2"): RuEnrollmentRow(id="en2", status="ENROLLED"),
        },
    )

    result = propose_enrollment_changes([_row("u1", email="twin@example.test")], ru)

    assert _kinds(result) == [("dropped_enrollment", "en2")]
