from __future__ import annotations

from contextlib import contextmanager

from django.utils import timezone

import pytest

from rating_app.models import (
    CourseOfferingSpeciality,
    Speciality,
    SyncApprovalOutcome,
    SyncChangeState,
    SyncPolicyMode,
    SyncRunStatus,
    SyncSource,
)
from rating_app.sync import apply, decisions, policies
from rating_app.sync import revert as revert_service
from rating_app.sync.kinds import KIND_BY_NAME, NEVER_AUTO_KINDS
from rating_app.sync.policies import NeverAutoKindError

CS = "Комп'ютерні науки"
SE = "Інженерія програмного забезпечення"


@contextmanager
def _lock_free(_key: int):
    yield True


@pytest.fixture
def admin(user_factory, monkeypatch):
    monkeypatch.setattr(apply, "advisory_lock", _lock_free)
    monkeypatch.setattr(revert_service, "advisory_lock", _lock_free)
    return user_factory(is_superuser=True)


@pytest.fixture
def offering(course_offering_factory, speciality_factory):
    """A card САЗ lists for КН only, with a second compulsory row an old scrape wrote."""
    row = course_offering_factory()
    for name in (CS, SE):
        CourseOfferingSpeciality.objects.create(
            offering=row, speciality=speciality_factory(name=name), type_kind="COMPULSORY"
        )
    return row


@pytest.fixture
def removal(sync_run_factory, sync_change_factory, offering):
    run = sync_run_factory(
        source=SyncSource.CATALOG, status=SyncRunStatus.SUCCEEDED, finished_at=timezone.now()
    )
    registry = KIND_BY_NAME["change_specialities"]
    return sync_change_factory(
        run=run,
        source=registry.source,
        group=registry.group,
        kind="change_specialities",
        key=str(offering.pk),
        target_id=str(offering.pk),
        ukma_data_id="ud-offering",
        before={
            "specialities_removed": [
                {"name": SE, "kind": "COMPULSORY"},
                {"name": CS, "kind": "COMPULSORY"},
            ]
        },
        after={
            "saz_code": offering.code,
            "semester": {"year": offering.semester.year, "term": str(offering.semester.term)},
            "specialities_removed": [{"name": SE, "kind": "COMPULSORY"}],
        },
        waiting_on=[],
    )


def _names(offering) -> set[str]:
    return set(
        CourseOfferingSpeciality.objects.filter(offering=offering).values_list(
            "speciality__name", flat=True
        )
    )


def _apply(change, user):
    return decisions.approve([change.pk], user, dry_run=False, group="change")


def test_removing_a_speciality_always_needs_a_person():
    assert "change_specialities" in NEVER_AUTO_KINDS


@pytest.mark.django_db
@pytest.mark.integration
def test_removing_a_speciality_cannot_be_set_to_auto(admin):
    with pytest.raises(NeverAutoKindError):
        policies.set_mode("change_specialities", SyncPolicyMode.AUTO, admin)


@pytest.mark.django_db
@pytest.mark.integration
def test_apply_removes_only_the_unlisted_speciality_and_revert_brings_it_back(
    admin, offering, removal
):
    result = _apply(removal, admin)

    assert result.outcome == SyncApprovalOutcome.APPLIED
    assert _names(offering) == {CS}
    assert result.approval_id is not None

    assert decisions.revert(result.approval_id, admin, dry_run=True).blockers == []
    reverted = decisions.revert(result.approval_id, admin, dry_run=False)

    assert reverted.outcome == SyncApprovalOutcome.APPLIED
    assert _names(offering) == {CS, SE}
    restored = CourseOfferingSpeciality.objects.get(offering=offering, speciality__name=SE)
    assert restored.type_kind == "COMPULSORY"


@pytest.mark.django_db
@pytest.mark.integration
def test_revert_is_blocked_once_a_kept_speciality_was_removed(admin, offering, removal):
    result = _apply(removal, admin)
    assert result.approval_id is not None
    CourseOfferingSpeciality.objects.filter(offering=offering, speciality__name=CS).delete()

    dry = decisions.revert(result.approval_id, admin, dry_run=True)

    assert [blocker.reason for blocker in dry.blockers] == ["changed"]


@pytest.mark.django_db
@pytest.mark.integration
def test_a_speciality_added_since_the_run_keeps_the_removal_fresh(
    admin, offering, removal, speciality_factory
):
    CourseOfferingSpeciality.objects.create(
        offering=offering, speciality=speciality_factory(name="Нова"), type_kind="ELECTIVE"
    )

    _apply(removal, admin)

    removal.refresh_from_db()
    assert removal.state == SyncChangeState.APPLIED
    assert _names(offering) == {CS, "Нова"}


@pytest.mark.django_db
@pytest.mark.integration
def test_a_speciality_removed_since_the_run_makes_the_change_stale(admin, offering, removal):
    CourseOfferingSpeciality.objects.filter(offering=offering, speciality__name=CS).delete()

    _apply(removal, admin)

    removal.refresh_from_db()
    assert removal.state == SyncChangeState.SUPERSEDED
    assert _names(offering) == {SE}


@pytest.mark.django_db
@pytest.mark.integration
def test_revert_fails_whole_when_the_removed_speciality_was_renamed(admin, offering, removal):
    result = _apply(removal, admin)
    assert result.approval_id is not None
    Speciality.objects.filter(name=SE).update(name="Інша назва")

    reverted = decisions.revert(result.approval_id, admin, dry_run=False)

    assert reverted.outcome == SyncApprovalOutcome.FAILED
    removal.refresh_from_db()
    assert removal.state == SyncChangeState.APPLIED
    assert _names(offering) == {CS}


@pytest.mark.django_db
@pytest.mark.integration
def test_revert_is_blocked_once_the_removed_speciality_came_back_under_another_kind(
    admin, offering, removal
):
    result = _apply(removal, admin)
    assert result.approval_id is not None
    CourseOfferingSpeciality.objects.create(
        offering=offering, speciality=Speciality.objects.get(name=SE), type_kind="ELECTIVE"
    )

    dry = decisions.revert(result.approval_id, admin, dry_run=True)

    assert [blocker.reason for blocker in dry.blockers] == ["changed"]
