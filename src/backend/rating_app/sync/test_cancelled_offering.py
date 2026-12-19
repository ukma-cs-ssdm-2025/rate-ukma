from __future__ import annotations

from contextlib import contextmanager

from django.utils import timezone

import pytest

from rating_app.ioc_container.repositories import personal_plan_repository
from rating_app.models import (
    Enrollment,
    SyncApprovalOutcome,
    SyncChangeState,
    SyncPolicyMode,
    SyncRunStatus,
    SyncSource,
)
from rating_app.models.choices import EnrollmentStatus
from rating_app.sync import apply, decisions, policies
from rating_app.sync import revert as revert_service
from rating_app.sync.handlers import ChangeStaleError, handler_for
from rating_app.sync.kinds import KIND_BY_NAME, NEVER_AUTO_KINDS
from rating_app.sync.snapshot import load_rate_ukma_snapshot

ENROLLED = EnrollmentStatus.ENROLLED
FORCED = EnrollmentStatus.FORCED
DROPPED = EnrollmentStatus.DROPPED


@contextmanager
def _lock_free(_key: int):
    yield True


@pytest.fixture
def admin(user_factory, monkeypatch):
    monkeypatch.setattr(apply, "advisory_lock", _lock_free)
    monkeypatch.setattr(revert_service, "advisory_lock", _lock_free)
    return user_factory(is_superuser=True)


@pytest.fixture
def offering(course_offering_factory, course_offering_term_factory):
    row = course_offering_factory()
    course_offering_term_factory(offering=row)
    return row


@pytest.fixture
def enrollments(offering, enrollment_factory):
    return [
        enrollment_factory(offering=offering, status=ENROLLED),
        enrollment_factory(offering=offering, status=ENROLLED),
        enrollment_factory(offering=offering, status=FORCED),
        enrollment_factory(offering=offering, status=DROPPED),
    ]


@pytest.fixture
def cancelled(sync_run_factory, sync_change_factory, offering):
    run = sync_run_factory(
        source=SyncSource.CATALOG, status=SyncRunStatus.SUCCEEDED, finished_at=timezone.now()
    )
    registry = KIND_BY_NAME["cancelled_offering"]

    def build(attended: int):
        return sync_change_factory(
            run=run,
            source=registry.source,
            group=registry.group,
            kind="cancelled_offering",
            key=str(offering.pk),
            target_id=str(offering.pk),
            ukma_data_id="ud-offering",
            before={"attended": attended},
            after={
                "saz_code": offering.code,
                "title": "Курс",
                "status": "not_held",
                "attended": 0,
                "semester": {
                    "year": offering.semester.year,
                    "term": str(offering.semester.term),
                },
            },
            waiting_on=[],
        )

    return build


def _statuses(rows):
    return {row.pk: Enrollment.objects.get(pk=row.pk).status for row in rows}


def _apply(change, user):
    return decisions.approve([change.pk], user, dry_run=False, group="removed")


def test_cancelled_offering_is_not_never_auto():
    assert "cancelled_offering" not in NEVER_AUTO_KINDS


@pytest.mark.django_db
@pytest.mark.integration
def test_cancelled_offering_can_be_set_to_auto(admin):
    policy = policies.set_mode("cancelled_offering", SyncPolicyMode.AUTO, admin)

    assert policy is not None
    assert policy.mode == SyncPolicyMode.AUTO


@pytest.fixture
def auto_policy(admin):
    policies.set_mode("cancelled_offering", SyncPolicyMode.AUTO, admin)


@pytest.mark.django_db
@pytest.mark.integration
def test_auto_applies_a_not_held_change(auto_policy, enrollments, cancelled):
    change = cancelled(attended=3)

    approval = apply.apply_by_policy(change.run, lock_held=True)

    assert approval is not None
    assert approval.user is None
    assert approval.counts["enrollments_dropped"] == 3
    assert set(_statuses(enrollments).values()) == {DROPPED}
    change.refresh_from_db()
    assert change.state == SyncChangeState.APPLIED


@pytest.mark.django_db
@pytest.mark.integration
def test_auto_applies_a_change_whose_offering_is_in_a_plan(
    auto_policy, offering, enrollments, cancelled, planned_course_factory
):
    planned_course_factory(offering=offering)
    change = cancelled(attended=3)

    assert apply.apply_by_policy(change.run, lock_held=True) is not None

    change.refresh_from_db()
    assert change.state == SyncChangeState.APPLIED


@pytest.mark.django_db
@pytest.mark.integration
def test_auto_leaves_a_rated_offering_for_a_person(
    auto_policy, offering, enrollments, cancelled, rating_factory
):
    rating_factory(course_offering=offering)
    change = cancelled(attended=3)

    assert apply.apply_by_policy(change.run, lock_held=True) is None

    change.refresh_from_db()
    assert change.state == SyncChangeState.PROPOSED
    assert _statuses(enrollments)[enrollments[0].pk] == ENROLLED


@pytest.mark.django_db
@pytest.mark.integration
def test_apply_drops_the_attended_enrollments_and_the_plan_stops_showing_them(
    admin, offering, enrollments, cancelled
):
    student = enrollments[0].student
    plans = personal_plan_repository()
    assert [str(taken.offering.id) for taken in plans.get_taken_courses(student.id)] == [
        str(offering.id)
    ]
    change = cancelled(attended=3)

    result = _apply(change, admin)

    assert result.outcome == SyncApprovalOutcome.APPLIED
    assert result.counts["enrollments_dropped"] == 3
    assert set(_statuses(enrollments).values()) == {DROPPED}
    change.refresh_from_db()
    assert change.state == SyncChangeState.APPLIED
    assert sorted((row["id"], row["status"]) for row in change.after["dropped"]) == sorted(
        (str(row.pk), row.status) for row in enrollments[:3]
    )
    assert plans.get_taken_courses(student.id) == []


@pytest.mark.django_db
@pytest.mark.integration
def test_revert_gives_each_enrollment_its_old_status_back(admin, enrollments, cancelled):
    before = _statuses(enrollments)
    result = _apply(cancelled(attended=3), admin)
    assert result.approval_id is not None

    dry = decisions.revert(result.approval_id, admin, dry_run=True)
    assert dry.blockers == []
    reverted = decisions.revert(result.approval_id, admin, dry_run=False)

    assert reverted.outcome == SyncApprovalOutcome.APPLIED
    assert reverted.counts["reverted"] == 1
    assert _statuses(enrollments) == before


@pytest.mark.django_db
@pytest.mark.integration
def test_revert_is_blocked_when_a_student_enrolled_again_after_the_apply(
    admin, offering, enrollments, enrollment_factory, cancelled
):
    result = _apply(cancelled(attended=3), admin)
    assert result.approval_id is not None
    enrollment_factory(offering=offering, status=ENROLLED)

    dry = decisions.revert(result.approval_id, admin, dry_run=True)

    assert [blocker.reason for blocker in dry.blockers] == ["changed"]


@pytest.mark.django_db
@pytest.mark.integration
def test_revert_fails_whole_when_a_dropped_enrollment_was_deleted(admin, enrollments, cancelled):
    change = cancelled(attended=3)
    result = _apply(change, admin)
    assert result.approval_id is not None
    enrollments[0].delete()

    reverted = decisions.revert(result.approval_id, admin, dry_run=False)

    assert reverted.outcome == SyncApprovalOutcome.FAILED
    assert set(_statuses(enrollments[1:3]).values()) == {DROPPED}
    change.refresh_from_db()
    assert change.state == SyncChangeState.APPLIED


@pytest.mark.django_db
@pytest.mark.integration
def test_an_enrollment_added_since_the_run_makes_the_change_stale(
    admin, offering, enrollments, enrollment_factory, cancelled
):
    change = cancelled(attended=3)
    enrollment_factory(offering=offering, status=ENROLLED)

    _apply(change, admin)

    change.refresh_from_db()
    assert change.state == SyncChangeState.SUPERSEDED
    assert ENROLLED in set(_statuses(enrollments).values())


@pytest.mark.django_db
@pytest.mark.integration
def test_the_handler_refuses_a_count_that_changed_under_its_locks(
    offering, enrollments, enrollment_factory, cancelled
):
    change = cancelled(attended=3)
    enrollment_factory(offering=offering, status=FORCED)

    registered = handler_for("cancelled_offering")
    assert registered is not None
    with pytest.raises(ChangeStaleError):
        registered.apply(change)

    assert DROPPED not in set(_statuses(enrollments[:3]).values())


@pytest.mark.django_db
@pytest.mark.integration
def test_the_snapshot_counts_attended_enrollments_per_offering(
    offering, enrollments, course_offering_factory
):
    empty = course_offering_factory()

    whole = load_rate_ukma_snapshot()
    narrow = load_rate_ukma_snapshot(offering_ids=[offering.pk])

    assert whole.offerings[str(offering.pk)].attended == 3
    assert whole.offerings[str(empty.pk)].attended == 0
    assert narrow.offerings[str(offering.pk)].attended == 3


@pytest.mark.django_db
@pytest.mark.integration
def test_the_snapshot_counts_students_of_an_unlinked_offering_who_attend_a_linked_one(
    course_factory, course_offering_factory, semester_factory, student_factory, enrollment_factory
):
    course = course_factory()
    fall = semester_factory(year=2026, term="FALL")
    spring = semester_factory(year=2027, term="SPRING")
    linked = course_offering_factory(course=course, semester=fall, ukma_data_id="ud-linked")
    unlinked = course_offering_factory(course=course, semester=spring)
    other_year = course_offering_factory(course=course, semester=semester_factory(year=2025))
    other_course = course_offering_factory(semester=fall, ukma_data_id="ud-other")
    on_both, also_on_both, unlinked_only, dropped_linked, other_course_only = (
        student_factory() for _ in range(5)
    )
    for student in (on_both, also_on_both):
        enrollment_factory(student=student, offering=linked, status=ENROLLED)
        enrollment_factory(student=student, offering=unlinked, status=FORCED)
    enrollment_factory(student=unlinked_only, offering=unlinked, status=ENROLLED)
    enrollment_factory(student=dropped_linked, offering=linked, status=DROPPED)
    enrollment_factory(student=dropped_linked, offering=unlinked, status=ENROLLED)
    enrollment_factory(student=other_course_only, offering=other_course, status=ENROLLED)
    enrollment_factory(student=other_course_only, offering=unlinked, status=ENROLLED)
    enrollment_factory(student=on_both, offering=other_year, status=ENROLLED)

    offerings = load_rate_ukma_snapshot().offerings
    narrow = load_rate_ukma_snapshot(offering_ids=[unlinked.pk]).offerings

    assert offerings[str(unlinked.pk)].attended == 5
    assert offerings[str(unlinked.pk)].attended_on_linked == 2
    assert narrow[str(unlinked.pk)].attended_on_linked == 2
    assert offerings[str(other_year.pk)].attended_on_linked == 0
    assert offerings[str(linked.pk)].attended_on_linked == 0


@pytest.fixture
def replaced(
    offering,
    course_offering_factory,
    course_factory,
    student_factory,
    enrollment_factory,
    cancelled,
):
    """The fixture's unlinked card, replaced by a linked card of its course that
    its one student also attends."""
    linked = course_offering_factory(
        course=offering.course, semester=offering.semester, ukma_data_id="ud-linked"
    )
    student = student_factory()
    on_old = enrollment_factory(student=student, offering=offering, status=ENROLLED)
    enrollment_factory(student=student, offering=linked, status=ENROLLED)
    change = cancelled(attended=1)
    change.after = {**change.after, "status": "replaced"}
    change.save(update_fields=["after"])
    return change, linked, on_old


@pytest.mark.django_db
@pytest.mark.integration
def test_a_replaced_card_drops_while_its_students_attend_the_linked_card(replaced):
    change, _, on_old = replaced
    registered = handler_for("cancelled_offering")
    assert registered is not None

    registered.apply(change)

    assert Enrollment.objects.get(pk=on_old.pk).status == DROPPED


@pytest.mark.django_db
@pytest.mark.integration
def test_a_replaced_card_goes_stale_once_its_linked_card_moved_course(replaced, course_factory):
    change, linked, on_old = replaced
    linked.course = course_factory()
    linked.save(update_fields=["course"])
    registered = handler_for("cancelled_offering")
    assert registered is not None

    with pytest.raises(ChangeStaleError):
        registered.apply(change)

    assert Enrollment.objects.get(pk=on_old.pk).status == ENROLLED


@pytest.mark.django_db
@pytest.mark.integration
def test_auto_applies_a_replaced_change(auto_policy, replaced):
    change, _, on_old = replaced

    assert apply.apply_by_policy(change.run, lock_held=True) is not None

    assert Enrollment.objects.get(pk=on_old.pk).status == DROPPED
    change.refresh_from_db()
    assert change.state == SyncChangeState.APPLIED


@pytest.mark.django_db
@pytest.mark.integration
def test_auto_skips_a_replaced_change_whose_student_left_the_linked_card(
    auto_policy, replaced, course_factory
):
    change, linked, on_old = replaced
    linked.course = course_factory()
    linked.save(update_fields=["course"])

    apply.apply_by_policy(change.run, lock_held=True)

    assert Enrollment.objects.get(pk=on_old.pk).status == ENROLLED
    change.refresh_from_db()
    assert change.state != SyncChangeState.APPLIED


@pytest.mark.django_db
@pytest.mark.integration
def test_auto_applies_cancellations_in_their_own_approval(
    admin, auto_policy, offering, enrollments, cancelled, sync_change_factory
):
    change = cancelled(attended=3)
    policies.set_mode("removed_offering", SyncPolicyMode.AUTO, admin)
    removed = KIND_BY_NAME["removed_offering"]
    other = sync_change_factory(
        run=change.run,
        source=removed.source,
        group=removed.group,
        kind="removed_offering",
        key="other-offering",
        waiting_on=[],
    )

    approval = apply.apply_by_policy(change.run, lock_held=True)

    assert approval is not None
    change.refresh_from_db()
    other.refresh_from_db()
    assert change.state == other.state == SyncChangeState.APPLIED
    assert change.approval_id == approval.pk
    assert other.approval_id != approval.pk
