"""Enrollment changes through the apply and revert engines (ADR-0027)."""

from __future__ import annotations

import io
from typing import Any

from django.core.management import call_command
from django.utils import timezone

import pytest

from rating_app.models import (
    Enrollment,
    Student,
    SyncApprovalOutcome,
    SyncChange,
    SyncChangeState,
    SyncChangeStateReason,
    SyncPolicyMode,
    SyncSource,
)
from rating_app.models.choices import EnrollmentStatus
from rating_app.sync import decisions
from rating_app.sync.apply import apply_by_policy, approve, reject
from rating_app.sync.handlers import ChangeStaleError
from rating_app.sync.handlers.enrollments import (
    apply_dropped_enrollment,
    apply_link_student,
    apply_new_enrollment,
)
from rating_app.sync.kinds import KIND_BY_NAME, NEVER_AUTO_KINDS

APPLIED = SyncApprovalOutcome.APPLIED


@pytest.fixture(autouse=True)
def free_locks(free_sync_lock):
    """Every test here needs the lock free."""


@pytest.fixture
def run(sync_run_factory):
    return sync_run_factory(
        source=SyncSource.ENROLLMENTS, status="succeeded", finished_at=timezone.now()
    )


@pytest.fixture
def make_change(sync_change_factory, run):
    def make(kind: str, key: str, **kwargs: Any):
        registry = KIND_BY_NAME[kind]
        kwargs.setdefault("before", {})
        kwargs.setdefault("after", {})
        kwargs.setdefault("requires", [])
        return sync_change_factory(
            run=run,
            source=registry.source,
            group=registry.group,
            kind=kind,
            key=key,
            ukma_data_id=key,
            **kwargs,
        )

    return make


def _enrollment_after(offering, student: str, status: str) -> dict[str, Any]:
    return {
        "saz_code": offering.code,
        "student": student,
        "status": status,
        "offering_id": str(offering.pk),
        "display": {"name": f"{offering.code} Тестова дисципліна"},
    }


def test_only_linking_a_student_always_needs_a_person():
    kinds = {name for name, kind in KIND_BY_NAME.items() if kind.source == SyncSource.ENROLLMENTS}

    assert kinds & set(NEVER_AUTO_KINDS) == {"link_student"}


@pytest.mark.django_db
@pytest.mark.integration
def test_a_drop_proposed_before_the_auto_mark_waits_and_can_still_be_approved(
    make_change, run, user, enrollment_factory, sync_policy_factory
):
    sync_policy_factory(kind="dropped_enrollment", mode=SyncPolicyMode.AUTO)
    row = enrollment_factory(status=EnrollmentStatus.ENROLLED)
    drop = make_change(
        "dropped_enrollment",
        str(row.pk),
        target_id=str(row.pk),
        before={"status": "ENROLLED"},
        after={"saz_code": "900001", "student": "u1", "status": "DROPPED"},
    )

    assert apply_by_policy(run, lock_held=True) is None
    row.refresh_from_db()
    assert row.status == "ENROLLED"

    approve([drop.pk], user)

    row.refresh_from_db()
    assert row.status == "DROPPED"


@pytest.mark.django_db
@pytest.mark.integration
def test_a_new_enrollment_waits_while_its_policy_is_not_auto(
    make_change, run, student_factory, course_offering_factory
):
    offering = course_offering_factory()
    student_factory(ukma_data_id="u1")
    change = make_change(
        "new_enrollment",
        f"{offering.pk}:u1",
        after=_enrollment_after(offering, "u1", EnrollmentStatus.ENROLLED),
    )

    apply_by_policy(run, lock_held=True)

    change.refresh_from_db()
    assert change.state == SyncChangeState.PROPOSED
    assert not Enrollment.objects.exists()


@pytest.mark.django_db
@pytest.mark.integration
def test_a_new_student_and_their_enrollment_apply_together(
    make_change, user, speciality_factory, course_offering_factory
):
    speciality = speciality_factory(name="Тестова спеціальність")
    offering = course_offering_factory()
    student = make_change(
        "new_student",
        "u1",
        after={
            "ukma_data_id": "u1",
            "email": "u1@example.test",
            "last_name": "Тестенко",
            "first_name": "Тарас",
            "patronymic": "",
            "speciality": speciality.name,
            "education_level": "BACHELOR",
            "program_start_academic_year_start": 2024,
        },
    )
    enrollment = make_change(
        "new_enrollment",
        f"{offering.pk}:u1",
        after=_enrollment_after(offering, "u1", EnrollmentStatus.FORCED),
        requires=[{"kind": "new_student", "key": "u1"}],
    )

    approval = approve([enrollment.pk], user)

    assert approval.outcome == APPLIED
    created = Student.objects.get(ukma_data_id="u1")
    assert created.speciality_id == speciality.pk
    assert Enrollment.objects.get(student=created, offering=offering).status == "FORCED"
    student.refresh_from_db()
    assert student.state == SyncChangeState.APPLIED

    result = decisions.revert(approval.pk, user, dry_run=False)

    assert result.outcome == APPLIED
    assert Student.objects.filter(ukma_data_id="u1").exists()
    assert Enrollment.objects.get(student=created, offering=offering).status == "DROPPED"


@pytest.mark.django_db
@pytest.mark.integration
def test_link_then_change_and_drop_write_status_and_revert(
    make_change, user, student_factory, enrollment_factory
):
    student = student_factory(email="u1@example.test")
    kept = enrollment_factory(student=student, status=EnrollmentStatus.ENROLLED)
    gone = enrollment_factory(student=student, status=EnrollmentStatus.ENROLLED)
    link = make_change(
        "link_student",
        "u1",
        target_id=str(student.pk),
        before={"ukma_data_id": None},
        after={"ukma_data_id": "u1"},
    )
    change = make_change(
        "change_enrollment",
        str(kept.pk),
        target_id=str(kept.pk),
        before={"status": "ENROLLED"},
        after={"saz_code": "900001", "student": "u1", "status": "FORCED"},
    )
    drop = make_change(
        "dropped_enrollment",
        str(gone.pk),
        target_id=str(gone.pk),
        before={"status": "ENROLLED"},
        after={"saz_code": "900001", "student": "u1", "status": "DROPPED"},
    )

    approval = approve([link.pk, change.pk, drop.pk], user)

    assert approval.outcome == APPLIED
    student.refresh_from_db()
    kept.refresh_from_db()
    gone.refresh_from_db()
    assert student.ukma_data_id == "u1"
    assert (kept.status, gone.status) == ("FORCED", "DROPPED")

    result = decisions.revert(approval.pk, user, dry_run=False)

    assert result.outcome == APPLIED
    student.refresh_from_db()
    kept.refresh_from_db()
    gone.refresh_from_db()
    assert student.ukma_data_id is None
    assert (kept.status, gone.status) == ("ENROLLED", "ENROLLED")


@pytest.mark.django_db
@pytest.mark.integration
def test_a_drop_of_a_row_edited_since_the_run_goes_stale(make_change, user, enrollment_factory):
    row = enrollment_factory(status=EnrollmentStatus.FORCED)
    drop = make_change(
        "dropped_enrollment",
        str(row.pk),
        target_id=str(row.pk),
        before={"status": "ENROLLED"},
        after={"saz_code": "900001", "student": "u1", "status": "DROPPED"},
    )

    approve([drop.pk], user)

    drop.refresh_from_db()
    row.refresh_from_db()
    assert drop.state == SyncChangeState.SUPERSEDED
    assert drop.state_reason == SyncChangeStateReason.STALE
    assert row.status == "FORCED"


@pytest.mark.django_db
@pytest.mark.integration
def test_a_link_to_a_student_linked_since_goes_stale(make_change, user, student_factory):
    student = student_factory(ukma_data_id="u-other")
    link = make_change(
        "link_student",
        "u1",
        target_id=str(student.pk),
        before={"ukma_data_id": None},
        after={"ukma_data_id": "u1"},
    )

    approve([link.pk], user)

    link.refresh_from_db()
    student.refresh_from_db()
    assert link.state == SyncChangeState.SUPERSEDED
    assert student.ukma_data_id == "u-other"


# The handlers re-check under row locks what the apply's pre-pass already
# checked, for a row that changes between the two.


@pytest.mark.django_db
@pytest.mark.integration
def test_the_drop_handler_refuses_a_row_whose_status_changed(make_change, enrollment_factory):
    row = enrollment_factory(status=EnrollmentStatus.FORCED)
    drop = make_change(
        "dropped_enrollment",
        str(row.pk),
        target_id=str(row.pk),
        before={"status": "ENROLLED"},
        after={"saz_code": "900001", "student": "u1", "status": "DROPPED"},
    )

    with pytest.raises(ChangeStaleError):
        apply_dropped_enrollment(drop)

    row.refresh_from_db()
    assert row.status == "FORCED"


@pytest.mark.django_db
@pytest.mark.integration
def test_the_link_handler_refuses_an_id_another_student_holds(make_change, student_factory):
    student_factory(ukma_data_id="u1")
    target = student_factory()
    link = make_change(
        "link_student",
        "u1",
        target_id=str(target.pk),
        before={"ukma_data_id": None},
        after={"ukma_data_id": "u1"},
    )

    with pytest.raises(ChangeStaleError):
        apply_link_student(link)

    target.refresh_from_db()
    assert target.ukma_data_id is None


@pytest.mark.django_db
@pytest.mark.integration
def test_the_new_enrollment_handler_refuses_a_row_that_exists(
    make_change, student_factory, enrollment_factory
):
    student = student_factory(ukma_data_id="u1")
    row = enrollment_factory(student=student, status=EnrollmentStatus.DROPPED)
    change = make_change(
        "new_enrollment",
        f"{row.offering_id}:u1",
        after=_enrollment_after(row.offering, "u1", EnrollmentStatus.ENROLLED),
    )

    with pytest.raises(ChangeStaleError):
        apply_new_enrollment(change)

    row.refresh_from_db()
    assert row.status == "DROPPED"


@pytest.mark.django_db
@pytest.mark.integration
def test_the_console_approves_one_offering_whole(
    make_change, run, user_factory, course_offering_factory, enrollment_factory
):
    admin = user_factory(username="admin-test", is_superuser=True)
    first = course_offering_factory(code="900001")
    second = course_offering_factory(code="900002")
    drops = {}
    for offering in (first, second):
        rows = [enrollment_factory(offering=offering) for _ in range(2)]
        drops[offering.code] = [
            make_change(
                "dropped_enrollment",
                str(row.pk),
                target_id=str(row.pk),
                before={"status": "ENROLLED"},
                after={
                    **_enrollment_after(offering, "", EnrollmentStatus.DROPPED),
                    "display": {"name": f"{offering.code} Тестова дисципліна"},
                },
            )
            for row in rows
        ]

    call_command(
        "catalog_sync",
        "apply",
        "--source",
        "enrollments",
        "--q",
        "900001",
        "--yes",
        "--by",
        admin.username,
        stdout=io.StringIO(),
    )

    states = {
        code: {SyncChange.objects.get(pk=c.pk).state for c in changes}
        for code, changes in drops.items()
    }
    assert states == {"900001": {SyncChangeState.APPLIED}, "900002": {SyncChangeState.PROPOSED}}
    assert set(Enrollment.objects.filter(offering=first).values_list("status", flat=True)) == {
        "DROPPED"
    }


@pytest.mark.django_db
@pytest.mark.integration
def test_rejecting_one_list_keeps_the_student_change_another_list_needs(
    make_change, user, course_offering_factory
):
    first, second = course_offering_factory(), course_offering_factory()
    student = make_change("new_student", "u1", after={"ukma_data_id": "u1"})
    needs = [{"kind": "new_student", "key": "u1"}]
    rejected = make_change(
        "new_enrollment",
        f"{first.pk}:u1",
        after=_enrollment_after(first, "u1", EnrollmentStatus.ENROLLED),
        requires=needs,
    )
    kept = make_change(
        "new_enrollment",
        f"{second.pk}:u1",
        after=_enrollment_after(second, "u1", EnrollmentStatus.ENROLLED),
        requires=needs,
    )

    reject([rejected.pk], user)

    states = {c.pk: SyncChange.objects.get(pk=c.pk).state for c in (student, rejected, kept)}
    assert states == {
        student.pk: SyncChangeState.PROPOSED,
        rejected.pk: SyncChangeState.REJECTED,
        kept.pk: SyncChangeState.PROPOSED,
    }
