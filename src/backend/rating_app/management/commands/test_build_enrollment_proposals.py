import datetime
from contextlib import contextmanager
from typing import Any
from unittest.mock import patch

from django.core.management import call_command

import pytest
from structlog.testing import capture_logs

from rating_app.application_schemas import ukma_data_api as ud
from rating_app.application_schemas.ukma_data_params import UkmaDataKey, UkmaDataStatus
from rating_app.models import SyncChange, SyncChangeState, SyncRun, SyncRunStatus, SyncSource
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


class FakeUkmaData:
    def __init__(
        self,
        rows: tuple[ud.Enrollment, ...] = (),
        *,
        scopes: tuple[str, ...] = ("catalog:read", "students:read"),
        statuses: tuple[datetime.datetime, ...] = (DATA_UPDATED_AT,),
        late: tuple[ud.Enrollment, ...] = (),
    ) -> None:
        self.rows = rows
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
