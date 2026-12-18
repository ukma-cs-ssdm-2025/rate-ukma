"""Handlers for the enrollments source (ADR-0027).

Each one re-reads its row under a lock and turns the change stale when the row
is no longer what the run saw, so nothing is written over a change made since.
No row is deleted: a dropped enrollment becomes ``DROPPED``.
"""

from __future__ import annotations

from rating_app.models import CourseOffering, Enrollment, Speciality, Student
from rating_app.models.sync import SyncChange
from rating_app.sync.handlers import (
    ChangeNotReadyError,
    ChangeStaleError,
    HandlerReport,
    MissingRowError,
    register,
)
from rating_app.sync.json_values import as_dict


def _student_linked(ukma_data_id: str) -> bool:
    return Student.objects.filter(ukma_data_id=ukma_data_id).exists()


def _enrollment_exists(key: str) -> bool:
    offering_id, _, student = key.partition(":")
    return Enrollment.objects.filter(
        offering_id=offering_id, student__ukma_data_id=student
    ).exists()


@register("link_student", exists=_student_linked)
def apply_link_student(change: SyncChange) -> HandlerReport:
    ukma_data_id = str(as_dict(change.after)["ukma_data_id"])
    student = Student.objects.select_for_update().filter(pk=change.target_id).first()
    if student is None:
        raise MissingRowError(change, "student_missing")
    if student.ukma_data_id is not None or _student_linked(ukma_data_id):
        raise ChangeStaleError(change.pk)
    student.ukma_data_id = ukma_data_id
    student.save(update_fields=["ukma_data_id"])
    return {"students_linked": 1}


@register("new_student", exists=_student_linked)
def apply_new_student(change: SyncChange) -> HandlerReport:
    after = as_dict(change.after)
    speciality = Speciality.objects.filter(name=after["speciality"]).first()
    if speciality is None:
        raise MissingRowError(change, "speciality_missing")
    Student.objects.create(
        ukma_data_id=after["ukma_data_id"],
        email=after["email"],
        last_name=after["last_name"],
        first_name=after["first_name"],
        patronymic=after["patronymic"],
        speciality=speciality,
        education_level=after["education_level"],
        program_start_academic_year_start=after["program_start_academic_year_start"],
    )
    return {"students_created": 1}


@register("new_enrollment", exists=_enrollment_exists)
def apply_new_enrollment(change: SyncChange) -> HandlerReport:
    after = as_dict(change.after)
    student = Student.objects.filter(ukma_data_id=after["student"]).first()
    if student is None:
        raise ChangeNotReadyError()
    if not CourseOffering.objects.filter(pk=after["offering_id"]).exists():
        raise MissingRowError(change, "offering_missing")
    enrollment, created = Enrollment.objects.get_or_create(
        student=student, offering_id=after["offering_id"], defaults={"status": after["status"]}
    )
    if not created:
        raise ChangeStaleError(change.pk)
    # The row the change made, so a revert finds it.
    change.target_id = str(enrollment.pk)
    change.save(update_fields=["target_id"])
    return {"enrollments_added": 1}


def _set_status(change: SyncChange, counter: str) -> HandlerReport:
    enrollment = Enrollment.objects.select_for_update().filter(pk=change.target_id).first()
    if enrollment is None:
        raise MissingRowError(change, "enrollment_missing")
    if enrollment.status != as_dict(change.before).get("status"):
        raise ChangeStaleError(change.pk)
    enrollment.status = str(as_dict(change.after)["status"])
    enrollment.save(update_fields=["status"])
    return {counter: 1}


@register("change_enrollment")
def apply_change_enrollment(change: SyncChange) -> HandlerReport:
    return _set_status(change, "enrollments_changed")


@register("dropped_enrollment")
def apply_dropped_enrollment(change: SyncChange) -> HandlerReport:
    return _set_status(change, "enrollments_dropped")
