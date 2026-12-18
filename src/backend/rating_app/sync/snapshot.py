"""In-memory snapshots of both catalogs that a catalog diff reads.

Rate UKMA's side is loaded from the database in a bounded number of queries;
UKMA Data's side is filled from its generated models by the client.
"""

from __future__ import annotations

import datetime
import uuid
from collections.abc import Iterable
from dataclasses import dataclass

from django.db.models import Case, Count, Exists, F, OuterRef, Prefetch, Q, When

from rating_app.application_schemas import ukma_data_api as ud
from rating_app.constants import ATTENDED_ENROLLMENT_STATUSES
from rating_app.models import (
    Course,
    CourseInstructor,
    CourseOffering,
    CourseOfferingSpeciality,
    CourseOfferingTerm,
    Department,
    Enrollment,
    Faculty,
    Speciality,
)
from rating_app.models.choices import SemesterTerm


@dataclass(frozen=True)
class RuFaculty:
    id: str
    name: str
    ukma_data_id: str | None


@dataclass(frozen=True)
class RuDepartment:
    id: str
    name: str
    faculty_id: str
    ukma_data_id: str | None


@dataclass(frozen=True)
class RuCourse:
    id: str
    title: str
    department_id: str
    education_level: str
    status: str
    description: str
    ukma_data_id: str | None
    ratings: int


@dataclass(frozen=True)
class RuTerm:
    year: int
    term: str
    credits: str
    weekly_hours: int
    lecture_count: int | None
    practice_count: int | None
    practice_type: str
    exam_type: str


@dataclass(frozen=True)
class RuInstructor:
    id: str
    email: str
    name: str


@dataclass(frozen=True)
class RuInstructorLink:
    id: str
    instructor_id: str
    role: str


@dataclass(frozen=True)
class RuOffering:
    id: str
    code: str
    course_id: str
    semester_year: int
    semester_term: str
    exam_type: str
    study_year: int | None
    max_students: int | None
    max_groups: int | None
    group_size_min: int | None
    group_size_max: int | None
    ukma_data_id: str | None
    terms: tuple[RuTerm, ...]
    specialities: tuple[tuple[str, str], ...]
    instructor_links: tuple[RuInstructorLink, ...]
    ratings: int
    planned: int
    attended: int = 0
    # Of `attended`, the students who also attend a linked offering of the same
    # course in the same academic year. Counted for unlinked offerings only.
    attended_on_linked: int = 0


@dataclass(frozen=True)
class RateUkmaSnapshot:
    faculties: dict[str, RuFaculty]
    departments: dict[str, RuDepartment]
    courses: dict[str, RuCourse]
    offerings: dict[str, RuOffering]
    instructors: dict[str, RuInstructor]
    speciality_names: frozenset[str]


@dataclass(frozen=True)
class UkmaDataSnapshot:
    faculties: dict[str, ud.Faculty]
    departments: dict[str, ud.Department]
    programmes: dict[str, ud.Programme]
    terms: dict[str, ud.Term]
    courses: dict[str, ud.Course]
    offerings: dict[str, ud.Offering]
    data_updated_at: datetime.datetime | None


def load_rate_ukma_snapshot(
    *,
    offering_ids: Iterable[uuid.UUID | str] | None = None,
    course_ids: Iterable[uuid.UUID | str] | None = None,
) -> RateUkmaSnapshot:
    """Read Rate UKMA's catalog side in a bounded number of queries.

    With no ids every row is loaded. ``offering_ids`` limits the offerings;
    ``course_ids`` limits the courses and their offerings. Either way the
    snapshot also holds the offerings' courses and the courses' departments and
    faculties, so a proposal's target can be read from it.
    """
    offering_filter = None if offering_ids is None else {str(value) for value in offering_ids}
    course_filter = None if course_ids is None else {str(value) for value in course_ids}

    offerings = (
        CourseOffering.objects.select_related("course", "semester")
        .annotate(
            rating_count=Count("ratings", distinct=True),
            planned_count=Count("planned_by", distinct=True),
        )
        .prefetch_related(
            Prefetch(
                "terms",
                queryset=CourseOfferingTerm.objects.select_related("semester"),
            ),
            Prefetch(
                "course_offering_specialities",
                queryset=CourseOfferingSpeciality.objects.select_related("speciality"),
            ),
            Prefetch(
                "instructor_assignments",
                queryset=CourseInstructor.objects.select_related("instructor").order_by(
                    "instructor_id", "role"
                ),
            ),
        )
        .order_by("code")
    )
    filtered = offering_filter is not None or course_filter is not None
    if filtered:
        offerings = offerings.filter(
            Q(id__in=offering_filter or set()) | Q(course_id__in=course_filter or set())
        )
    offering_rows = list(offerings)
    # A separate grouped count: a third join on the annotated query would
    # multiply its rows.
    attended_rows = Enrollment.objects.filter(status__in=ATTENDED_ENROLLMENT_STATUSES)
    if filtered:
        attended_rows = attended_rows.filter(offering_id__in=[row.id for row in offering_rows])
    attended = {
        str(offering_id): count
        for offering_id, count in attended_rows.values("offering_id")
        .annotate(count=Count("id"))
        .values_list("offering_id", "count")
    }
    attended_on_linked = _attended_on_linked(
        [row.id for row in offering_rows if row.ukma_data_id is None]
    )

    courses = Course.objects.select_related("department").annotate(
        rating_count=Count("offerings__ratings")
    )
    if filtered:
        loaded_course_ids = set(course_filter or ()) | {str(row.course_id) for row in offering_rows}
        courses = courses.filter(id__in=loaded_course_ids)
    course_rows = list(courses)

    departments = Department.objects.select_related("faculty")
    if filtered:
        departments = departments.filter(id__in={str(row.department_id) for row in course_rows})
    department_rows = list(departments)

    faculties = Faculty.objects.all()
    if filtered:
        faculties = faculties.filter(id__in={str(row.faculty_id) for row in department_rows})
    faculty_rows = list(faculties)

    speciality_names = frozenset(Speciality.objects.values_list("name", flat=True))

    instructors: dict[str, RuInstructor] = {}
    for row in offering_rows:
        for assignment in row.instructor_assignments.all():
            instructor = assignment.instructor
            instructors[str(instructor.id)] = RuInstructor(
                id=str(instructor.id),
                email=instructor.email,
                name=" ".join(
                    part
                    for part in (
                        instructor.last_name,
                        instructor.first_name,
                        instructor.patronymic,
                    )
                    if part
                ),
            )

    return RateUkmaSnapshot(
        faculties={
            str(row.id): RuFaculty(id=str(row.id), name=row.name, ukma_data_id=row.ukma_data_id)
            for row in faculty_rows
        },
        departments={
            str(row.id): RuDepartment(
                id=str(row.id),
                name=row.name,
                faculty_id=str(row.faculty_id),
                ukma_data_id=row.ukma_data_id,
            )
            for row in department_rows
        },
        courses={
            str(row.id): RuCourse(
                id=str(row.id),
                title=row.title,
                department_id=str(row.department_id),
                education_level=row.education_level,
                status=row.status,
                description=row.description,
                ukma_data_id=row.ukma_data_id,
                ratings=row.rating_count,  # pyright: ignore[reportAttributeAccessIssue]  # queryset annotation
            )
            for row in course_rows
        },
        offerings={
            str(row.id): _offering(
                row, attended.get(str(row.id), 0), attended_on_linked.get(str(row.id), 0)
            )
            for row in offering_rows
        },
        instructors=instructors,
        speciality_names=speciality_names,
    )


def _academic_year(offering_path: str) -> Case:
    year = F(f"{offering_path}semester__year")
    return Case(
        When(**{f"{offering_path}semester__term": SemesterTerm.FALL}, then=year),
        default=year - 1,
    )


def _attended_on_linked(offering_ids: list[uuid.UUID]) -> dict[str, int]:
    """Per unlinked offering, its attended enrollments whose student also
    attends a linked offering of the same course in the same academic year."""
    if not offering_ids:
        return {}
    linked = (
        Enrollment.objects.filter(
            student_id=OuterRef("student_id"),
            status__in=ATTENDED_ENROLLMENT_STATUSES,
            offering__course_id=OuterRef("offering__course_id"),
            offering__ukma_data_id__isnull=False,
        )
        .annotate(academic_year=_academic_year("offering__"))
        .filter(academic_year=OuterRef("academic_year"))
    )
    return {
        str(offering_id): count
        for offering_id, count in Enrollment.objects.filter(
            offering_id__in=offering_ids, status__in=ATTENDED_ENROLLMENT_STATUSES
        )
        .annotate(academic_year=_academic_year("offering__"))
        .filter(Exists(linked))
        .values("offering_id")
        .annotate(count=Count("id"))
        .values_list("offering_id", "count")
    }


def _offering(row: CourseOffering, attended: int, attended_on_linked: int) -> RuOffering:
    terms = tuple(
        sorted(
            (
                RuTerm(
                    year=term.semester.year,
                    term=term.semester.term,
                    credits=f"{term.credits:.1f}",
                    weekly_hours=term.weekly_hours,
                    lecture_count=term.lecture_count,
                    practice_count=term.practice_count,
                    practice_type=term.practice_type,
                    exam_type=term.exam_type,
                )
                for term in row.terms.all()
            ),
            key=lambda term: (term.year, term.term),
        )
    )
    specialities = tuple(
        sorted(
            (
                (link.speciality.name, link.type_kind)
                for link in row.course_offering_specialities.all()
            ),
            key=lambda link: (link[0], link[1]),
        )
    )
    instructor_links = tuple(
        sorted(
            (
                RuInstructorLink(
                    id=str(link.id),
                    instructor_id=str(link.instructor_id),
                    role=link.role,
                )
                for link in row.instructor_assignments.all()
            ),
            key=lambda link: (link.instructor_id, link.role),
        )
    )
    return RuOffering(
        id=str(row.id),
        code=row.code,
        course_id=str(row.course_id),
        semester_year=row.semester.year,
        semester_term=row.semester.term,
        exam_type=row.exam_type,
        study_year=row.study_year,
        max_students=row.max_students,
        max_groups=row.max_groups,
        group_size_min=row.group_size_min,
        group_size_max=row.group_size_max,
        ukma_data_id=row.ukma_data_id,
        terms=terms,
        specialities=specialities,
        instructor_links=instructor_links,
        ratings=row.rating_count,  # pyright: ignore[reportAttributeAccessIssue]  # queryset annotation
        planned=row.planned_count,  # pyright: ignore[reportAttributeAccessIssue]  # queryset annotation
        attended=attended,
        attended_on_linked=attended_on_linked,
    )
