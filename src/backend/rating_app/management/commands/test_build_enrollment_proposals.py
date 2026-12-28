import datetime
from contextlib import contextmanager
from typing import Any
from unittest.mock import patch

from django.core.management import call_command
from django.utils import timezone

import pytest
from structlog.testing import capture_logs

from rating_app.application_schemas import ukma_data_api as ud
from rating_app.application_schemas.ukma_data_params import UkmaDataKey, UkmaDataStatus
from rating_app.models import (
    Enrollment,
    Student,
    SyncApproval,
    SyncApprovalAction,
    SyncApprovalOutcome,
    SyncChange,
    SyncChangeState,
    SyncPolicyMode,
    SyncRun,
    SyncRunStatus,
    SyncSource,
)
from rating_app.models.choices import EnrollmentStatus, SemesterTerm

COMMAND = "rating_app.management.commands.build_enrollment_proposals"
RUNNER = "rating_app.sync.enrollments.runner"
YEAR = 2026
DATA_UPDATED_AT = datetime.datetime(2026, 12, 18, 3, 0, tzinfo=datetime.UTC)
SPECIALITY = "Тестова спеціальність"


@contextmanager
def lock_free(_key: int):
    yield True


def _row(student: str, *, offering: str = "ud-off", change_no: int = 1) -> ud.Enrollment:
    return ud.Enrollment.model_validate(
        {
            "id": f"e-{offering}-{student}",
            "offeringId": offering,
            "sazCode": "900001",
            "academicYear": YEAR,
            "programmeRecordId": f"spr-{student}",
            "student": {
                "id": student,
                "email": f"{student}@example.test",
                "firstNameKey": "тарас",
                "fullName": "Тестенко Тарас",
                "programme": SPECIALITY,
            },
            "kind": "elective",
            "status": "enrolled",
            "isStudentActive": True,
            "isForced": False,
            "groupNo": None,
            "studyYear": 2,
            "changeNo": change_no,
            "removedAt": None,
        }
    )


def _offering(
    offering_id: str, *, status: str, removed_at: str | None, change_no: int = 1
) -> ud.Offering:
    return ud.Offering.model_validate(
        {
            "id": offering_id,
            "courseId": "ud-course",
            "sazCode": "900001",
            "academicYear": YEAR,
            "title": "Тестова дисципліна",
            "facultyId": None,
            "departmentId": None,
            "level": "bachelor",
            "format": "full-time",
            "credits": 3.0,
            "hours": 90,
            "studyYear": 1,
            "status": status,
            "isPractical": False,
            "annotation": None,
            "maxStudents": None,
            "maxGroups": None,
            "computedMaxStudents": None,
            "groupSizeMin": 5,
            "groupSizeMax": 30,
            "enrolledActive": None,
            "terms": [],
            "programmes": [],
            "changeNo": change_no,
            "removedAt": removed_at,
        }
    )


class FakeUkmaData:
    def __init__(
        self,
        rows: tuple[ud.Enrollment, ...] = (),
        *,
        scopes: tuple[str, ...] = ("catalog:read", "students:read"),
        statuses: tuple[datetime.datetime, ...] = (DATA_UPDATED_AT,),
        late: tuple[ud.Enrollment, ...] = (),
        offering_status: str = "held",
        offering_removed_at: str | None = None,
        cancelled_after_read: bool = False,
    ) -> None:
        self.rows = rows
        self.offering_status = offering_status
        self.offering_removed_at = offering_removed_at
        # САЗ's cancellation lands right after the offerings were read.
        self.cancelled_after_read = cancelled_after_read
        self.offerings_change_no = 1
        # Rows a list batch commits after the read reached the end of their year.
        self.late = late
        self.scopes = scopes
        self.statuses = statuses
        self.status_calls = 0
        self.years: list[int] = []

    def get_key(self) -> UkmaDataKey:
        return UkmaDataKey(id="key-1", scopes=list(self.scopes), expires_at="2030-01-01T00:00:00Z")

    def get_status(self) -> UkmaDataStatus:
        index = min(self.status_calls, len(self.statuses) - 1)
        self.status_calls += 1
        return UkmaDataStatus(
            key_id="key-1",
            scopes=list(self.scopes),
            key_expires_at=datetime.datetime(2030, 1, 1, tzinfo=datetime.UTC),
            data_updated_at=self.statuses[index],
        )

    def list_offerings(self, params) -> ud.OfferingPage:
        items = [
            _offering(
                offering_id,
                status=self.offering_status,
                removed_at=self.offering_removed_at,
                change_no=self.offerings_change_no,
            )
            for offering_id in sorted({row.offering_id for row in self.rows})
            if self.offerings_change_no > (params.after or 0)
        ]
        if self.cancelled_after_read:
            self.cancelled_after_read = False
            self.offering_status = "not_held"
            self.offerings_change_no += 1
        return ud.OfferingPage(items=items, cursor=1, has_more=False, data_updated_at=None)

    def list_enrollments(self, params, *, year: int) -> ud.EnrollmentPage:
        self.years.append(year)
        after = params.after or 0
        rows = [r for r in self.rows if r.academic_year == year and r.change_no > after]
        window = sorted(rows, key=lambda r: r.change_no)[:1]
        if len(rows) <= len(window):
            landed = tuple(r for r in self.late if r.academic_year == year)
            self.rows += landed
            self.late = tuple(r for r in self.late if r not in landed)
        return ud.EnrollmentPage(
            items=window,
            cursor=window[-1].change_no if window else after,
            has_more=len(rows) > len(window),
            data_updated_at=None,
        )


def run_command(fake: FakeUkmaData, *, switch: bool = True) -> list[dict[str, Any]]:
    with (
        patch(f"{COMMAND}.waffle.switch_is_active", return_value=switch),
        patch(f"{COMMAND}.advisory_lock", lock_free),
        patch(f"{COMMAND}.UkmaDataService", return_value=fake),
        patch(f"{RUNNER}.current_academic_year_start", return_value=YEAR),
        capture_logs() as logs,
    ):
        call_command("build_enrollment_proposals")
    return logs


@pytest.fixture
def offering(course_offering_factory, semester_factory, speciality_factory):
    speciality_factory(name=SPECIALITY)
    return course_offering_factory(
        code="900001",
        ukma_data_id="ud-off",
        semester=semester_factory(year=YEAR, term=SemesterTerm.FALL),
    )


@pytest.mark.django_db
@pytest.mark.integration
def test_skips_without_the_switch_or_the_scope():
    assert run_command(FakeUkmaData(), switch=False)[0]["reason"] == "switch_off"
    logs = run_command(FakeUkmaData(scopes=("catalog:read",)))

    assert logs[-1]["reason"] == "missing_scope"
    assert SyncRun.objects.count() == 0


@pytest.mark.django_db
@pytest.mark.integration
def test_records_a_run_that_only_proposes(offering, student_factory, enrollment_factory):
    kept = student_factory(ukma_data_id="u1")
    enrollment_factory(student=kept, offering=offering)
    for index in range(5):
        enrollment_factory(
            student=student_factory(ukma_data_id=f"u-stay-{index}"), offering=offering
        )
    rows = (_row("u1"), _row("u2", change_no=2)) + tuple(
        _row(f"u-stay-{index}", change_no=10 + index) for index in range(4)
    )
    fake = FakeUkmaData(rows)

    run_command(fake)

    run = SyncRun.objects.get()
    assert run.source == SyncSource.ENROLLMENTS
    assert run.status == SyncRunStatus.SUCCEEDED
    assert set(fake.years) == {YEAR, YEAR + 1}
    assert run.counts["dropped_enrollment"] == 1
    assert run.counts["new_student"] == 1
    assert run.counts["new_enrollment"] == 1
    assert run.counts["offerings"] == 1
    assert set(SyncChange.objects.values_list("state", flat=True)) == {SyncChangeState.PROPOSED}
    drop = SyncChange.objects.get(kind="dropped_enrollment")
    assert drop.after["display"] == {"name": f"900001 {offering.course.title}"}
    assert drop.after["status"] == EnrollmentStatus.DROPPED


@pytest.mark.django_db
@pytest.mark.integration
def test_refuses_a_run_that_would_empty_a_list(offering, student_factory, enrollment_factory):
    for index in range(3):
        enrollment_factory(student=student_factory(ukma_data_id=f"u{index}"), offering=offering)

    logs = run_command(FakeUkmaData((_row("u0"),)))

    run = SyncRun.objects.get()
    assert (run.status, run.error) == (SyncRunStatus.FAILED, "mass_drop")
    assert not SyncChange.objects.exists()
    assert any(log["event"] == "enrollment_proposals_mass_drop" for log in logs)


@pytest.mark.django_db
@pytest.mark.integration
def test_fails_when_ukma_data_changed_during_the_read(offering):
    later = DATA_UPDATED_AT + datetime.timedelta(hours=1)

    run_command(FakeUkmaData((_row("u1"),), statuses=(DATA_UPDATED_AT, later)))

    run = SyncRun.objects.get()
    assert (run.status, run.error) == (SyncRunStatus.FAILED, "data_changed")


@pytest.mark.django_db
@pytest.mark.integration
def test_the_mass_drop_guard_counts_only_the_offerings_read(
    offering, course_offering_factory, semester_factory, student_factory, enrollment_factory
):
    # A second offering UKMA Data did not list holds many rows; they must not
    # dilute the share dropped from the one it read.
    unread = course_offering_factory(
        code="900002",
        ukma_data_id="ud-off-2",
        semester=semester_factory(year=YEAR, term=SemesterTerm.FALL),
    )
    for index in range(20):
        enrollment_factory(student=student_factory(ukma_data_id=f"x{index}"), offering=unread)
    for index in range(3):
        enrollment_factory(student=student_factory(ukma_data_id=f"u{index}"), offering=offering)

    run_command(FakeUkmaData((_row("u0"),)))

    run = SyncRun.objects.get()
    assert (run.status, run.error) == (SyncRunStatus.FAILED, "mass_drop")


@pytest.mark.django_db
@pytest.mark.integration
def test_fails_when_a_list_batch_lands_after_the_read(offering):
    run_command(FakeUkmaData((_row("u1"),), late=(_row("u2", change_no=9),)))

    run = SyncRun.objects.get()
    assert (run.status, run.error) == (SyncRunStatus.FAILED, "data_changed")


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.usefixtures("free_sync_lock")
def test_auto_policies_apply_new_students_and_enrollments_and_leave_the_rest_waiting(
    offering,
    course_offering_factory,
    semester_factory,
    student_factory,
    enrollment_factory,
    sync_policy_factory,
    run_catalog_sync,
    admin,
):
    for kind in ("new_student", "new_enrollment"):
        sync_policy_factory(kind=kind, mode=SyncPolicyMode.AUTO)
    second = course_offering_factory(
        code="900002",
        ukma_data_id="ud-off-2",
        semester=semester_factory(year=YEAR, term=SemesterTerm.FALL),
    )
    known = student_factory(ukma_data_id="u-known")
    unlinked = student_factory(email="u-link@example.test", first_name="Тарас")
    attending = {
        name: enrollment_factory(student=student_factory(ukma_data_id=name), offering=offering)
        for name in ("u-gone", "u-forced", "u-stay-1", "u-stay-2", "u-stay-3")
    }
    forced = _row("u-forced", change_no=1).model_copy(update={"is_forced": True})
    rows = (
        forced,
        _row("u-stay-1", change_no=2),
        _row("u-stay-2", change_no=3),
        _row("u-stay-3", change_no=4),
        _row("u-new", change_no=5),
        _row("u-known", change_no=6),
        # Two courses of one student whose link nobody approved yet.
        _row("u-link", change_no=7),
        _row("u-link", offering="ud-off-2", change_no=8),
    )

    run_command(FakeUkmaData(rows, statuses=(timezone.now(),)))

    states = {(c.kind, c.key): c.state for c in SyncChange.objects.all()}
    assert states == {
        ("new_student", "u-new"): SyncChangeState.APPLIED,
        ("new_enrollment", f"{offering.pk}:u-new"): SyncChangeState.APPLIED,
        ("new_enrollment", f"{offering.pk}:u-known"): SyncChangeState.APPLIED,
        ("link_student", "u-link"): SyncChangeState.PROPOSED,
        ("new_enrollment", f"{offering.pk}:u-link"): SyncChangeState.PROPOSED,
        ("new_enrollment", f"{second.pk}:u-link"): SyncChangeState.PROPOSED,
        ("change_enrollment", str(attending["u-forced"].pk)): SyncChangeState.PROPOSED,
        ("dropped_enrollment", str(attending["u-gone"].pk)): SyncChangeState.PROPOSED,
    }
    created = Student.objects.get(ukma_data_id="u-new")
    added = Enrollment.objects.filter(student__in=[created, known])
    assert set(added.values_list("student_id", "offering_id", "status")) == {
        (created.pk, offering.pk, EnrollmentStatus.ENROLLED),
        (known.pk, offering.pk, EnrollmentStatus.ENROLLED),
    }
    assert not Enrollment.objects.filter(student=unlinked).exists()
    for row in attending.values():
        row.refresh_from_db()
        assert row.status == EnrollmentStatus.ENROLLED

    approval = SyncApproval.objects.get()
    assert approval.user is None
    assert (approval.action, approval.outcome) == (
        SyncApprovalAction.APPLY,
        SyncApprovalOutcome.APPLIED,
    )
    assert approval.counts["applied"] == 3

    by = ("--by", admin.username, "--yes")
    run_catalog_sync("policy", "new_enrollment", "needs_approval", *by)
    run_catalog_sync("revert", str(approval.pk), *by)

    assert set(added.values_list("status", flat=True)) == {EnrollmentStatus.DROPPED}
    assert Student.objects.filter(pk=created.pk).exists()


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(
    "cancelled",
    [{"offering_status": "not_held"}, {"offering_removed_at": "2026-12-01T00:00:00Z"}],
    ids=["not_held", "removed"],
)
def test_a_cancelled_course_gets_no_additions_until_it_is_held_again(
    cancelled, offering, student_factory, enrollment_factory, sync_policy_factory
):
    for kind in ("new_student", "new_enrollment"):
        sync_policy_factory(kind=kind, mode=SyncPolicyMode.AUTO)
    dropped = enrollment_factory(
        student=student_factory(ukma_data_id="u-dropped"),
        offering=offering,
        status=EnrollmentStatus.DROPPED,
    )
    rows = (_row("u-dropped"), _row("u-new", change_no=2))
    now = (timezone.now(),)

    run_command(FakeUkmaData(rows, statuses=now, **cancelled))

    run = SyncRun.objects.get()
    assert run.status == SyncRunStatus.SUCCEEDED
    assert run.counts["skipped"] == {"not_held_offering": 1}
    assert not SyncChange.objects.exists()
    assert not Student.objects.filter(ukma_data_id="u-new").exists()

    run_command(FakeUkmaData(rows, statuses=now))

    assert Enrollment.objects.get(student__ukma_data_id="u-new").status == EnrollmentStatus.ENROLLED
    back = SyncChange.objects.get(kind="change_enrollment")
    assert (back.target_id, back.state) == (str(dropped.pk), SyncChangeState.PROPOSED)
    assert back.after["status"] == EnrollmentStatus.ENROLLED


@pytest.mark.django_db
@pytest.mark.integration
def test_fails_when_a_course_is_cancelled_after_the_offerings_were_read(offering):
    run_command(FakeUkmaData((_row("u1"),), cancelled_after_read=True))

    run = SyncRun.objects.get()
    assert (run.status, run.error) == (SyncRunStatus.FAILED, "data_changed")


@pytest.mark.django_db
@pytest.mark.integration
def test_a_failed_auto_apply_is_logged_and_recorded_by_type_and_the_run_still_succeeds(offering):
    secret = "student.person@example.test"

    with patch(f"{COMMAND}.apply_by_policy", side_effect=RuntimeError(secret)):
        logs = run_command(FakeUkmaData((_row("s1"),)))

    run = SyncRun.objects.get()
    approval = SyncApproval.objects.get()
    assert run.status == SyncRunStatus.SUCCEEDED
    assert (approval.run, approval.user, approval.outcome, approval.error) == (
        run,
        None,
        SyncApprovalOutcome.FAILED,
        "apply_failed:RuntimeError",
    )
    assert "enrollment_proposals_auto_apply_failed" in [log["event"] for log in logs]
    assert secret not in repr(logs)
