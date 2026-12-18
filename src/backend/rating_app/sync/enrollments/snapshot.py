"""Rate UKMA's side of an enrollments run, read in a few queries."""

from __future__ import annotations

from dataclasses import dataclass

from django.db.models import Q

from rating_app.models import CourseOffering, Enrollment, Speciality, Student
from rating_app.models.choices import SemesterTerm
from rating_app.repositories.student_repository import normalize_first_name


@dataclass(frozen=True)
class RuEnrollmentOffering:
    id: str
    code: str
    title: str
    education_level: str


@dataclass(frozen=True)
class RuStudent:
    id: str
    ukma_data_id: str | None
    email: str
    first_name_key: str


@dataclass(frozen=True)
class RuEnrollmentRow:
    id: str
    status: str


@dataclass(frozen=True)
class EnrollmentSnapshot:
    # Linked offerings of the academic year and later, by UKMA Data id.
    offerings: dict[str, RuEnrollmentOffering]
    # (offering id, student id) -> the enrollment row, whatever its status.
    rows: dict[tuple[str, str], RuEnrollmentRow]
    students: dict[str, RuStudent]
    speciality_names: frozenset[str]

    def students_by_ukma_id(self) -> dict[str, RuStudent]:
        return {s.ukma_data_id: s for s in self.students.values() if s.ukma_data_id}

    def unlinked_by_identity(self) -> dict[tuple[str, str], list[RuStudent]]:
        """Students not yet linked, by lower-case email and first-name key (ADR-0013)."""
        found: dict[tuple[str, str], list[RuStudent]] = {}
        for student in self.students.values():
            if student.ukma_data_id is None and student.email:
                found.setdefault((student.email, student.first_name_key), []).append(student)
        return found


def load_enrollment_snapshot(academic_year: int) -> EnrollmentSnapshot:
    """Offerings of ``academic_year`` and later that UKMA Data links, their
    enrollments, and every student."""
    in_scope = Q(semester__year__gte=academic_year + 1) | Q(
        semester__year=academic_year, semester__term=SemesterTerm.FALL
    )
    offerings = {
        row.ukma_data_id: RuEnrollmentOffering(
            id=str(row.id),
            code=row.code,
            title=row.course.title,
            education_level=row.course.education_level or "",
        )
        for row in CourseOffering.objects.filter(in_scope, ukma_data_id__isnull=False)
        .select_related("course")
        .only("id", "code", "ukma_data_id", "course__title", "course__education_level")
        if row.ukma_data_id
    }
    offering_ids = [offering.id for offering in offerings.values()]
    rows = {
        (str(offering_id), str(student_id)): RuEnrollmentRow(id=str(row_id), status=status)
        for row_id, offering_id, student_id, status in Enrollment.objects.filter(
            offering_id__in=offering_ids
        ).values_list("id", "offering_id", "student_id", "status")
    }
    students = {
        str(row_id): RuStudent(
            id=str(row_id),
            ukma_data_id=ukma_data_id,
            email=(email or "").lower(),
            first_name_key=normalize_first_name(first_name or ""),
        )
        for row_id, ukma_data_id, email, first_name in Student.objects.values_list(
            "id", "ukma_data_id", "email", "first_name"
        )
    }
    return EnrollmentSnapshot(
        offerings=offerings,
        rows=rows,
        students=students,
        speciality_names=frozenset(Speciality.objects.values_list("name", flat=True)),
    )
