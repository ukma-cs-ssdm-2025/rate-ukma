"""Builders the catalog sync tests share: rows of both sides of a diff, and draft lookups.

A new snapshot field gets its default here, once.
"""

from collections.abc import Collection, Sequence

from rating_app.application_schemas import ukma_data_api as ud
from rating_app.sync.drafts import ChangeDraft
from rating_app.sync.snapshot import (
    RateUkmaSnapshot,
    RuCourse,
    RuDepartment,
    RuFaculty,
    RuOffering,
    RuTerm,
    UkmaDataSnapshot,
)


def ru_faculty(
    faculty_id: str = "ru-fac", *, name: str = "Факультет", ukma_data_id: str | None = "ud-fac"
) -> RuFaculty:
    return RuFaculty(id=faculty_id, name=name, ukma_data_id=ukma_data_id)


def ru_department(
    department_id: str = "ru-dept",
    *,
    name: str = "Кафедра",
    faculty_id: str = "ru-fac",
    ukma_data_id: str | None = "ud-dept",
) -> RuDepartment:
    return RuDepartment(
        id=department_id, name=name, faculty_id=faculty_id, ukma_data_id=ukma_data_id
    )


def ru_course(
    course_id: str = "ru-course",
    *,
    title: str = "Курс",
    department_id: str = "ru-dept",
    education_level: str = "BACHELOR",
    status: str = "ACTIVE",
    description: str = "",
    ukma_data_id: str | None = "ud-course",
    ratings: int = 0,
) -> RuCourse:
    return RuCourse(
        id=course_id,
        title=title,
        department_id=department_id,
        education_level=education_level,
        status=status,
        description=description,
        ukma_data_id=ukma_data_id,
        ratings=ratings,
    )


def ru_offering(
    offering_id: str = "ru-offering",
    *,
    code: str = "100001",
    course_id: str = "ru-course",
    year: int = 2025,
    term: str = "FALL",
    exam_type: str = "EXAM",
    ukma_data_id: str | None = None,
    terms: tuple[RuTerm, ...] = (),
    specialities: tuple[tuple[str, str], ...] = (),
    ratings: int = 0,
    planned: int = 0,
    attended: int = 0,
    attended_on_linked: int = 0,
) -> RuOffering:
    return RuOffering(
        id=offering_id,
        code=code,
        course_id=course_id,
        semester_year=year,
        semester_term=term,
        exam_type=exam_type,
        study_year=1,
        max_students=30,
        max_groups=1,
        group_size_min=5,
        group_size_max=30,
        ukma_data_id=ukma_data_id,
        terms=terms,
        specialities=specialities,
        instructor_links=(),
        ratings=ratings,
        planned=planned,
        attended=attended,
        attended_on_linked=attended_on_linked,
    )


def ru_snapshot(
    *,
    faculties: Sequence[RuFaculty] = (),
    departments: Sequence[RuDepartment] = (),
    courses: Sequence[RuCourse] = (),
    offerings: Sequence[RuOffering] = (),
    speciality_names: Collection[str] = (),
) -> RateUkmaSnapshot:
    return RateUkmaSnapshot(
        faculties={row.id: row for row in faculties},
        departments={row.id: row for row in departments},
        courses={row.id: row for row in courses},
        offerings={row.id: row for row in offerings},
        instructors={},
        speciality_names=frozenset(speciality_names),
    )


def ud_faculty(
    faculty_id: str = "ud-fac", *, name: str = "Факультет", removed_at: str | None = None
) -> ud.Faculty:
    return ud.Faculty.model_validate(
        {
            "id": faculty_id,
            "name": name,
            "sazFilterId": None,
            "changeNo": 1,
            "removedAt": removed_at,
        }
    )


def ud_department(
    department_id: str = "ud-dept",
    *,
    name: str = "Кафедра",
    faculty_id: str | None = "ud-fac",
    removed_at: str | None = None,
) -> ud.Department:
    return ud.Department.model_validate(
        {
            "id": department_id,
            "name": name,
            "sazFilterId": None,
            "facultyId": faculty_id,
            "changeNo": 1,
            "removedAt": removed_at,
        }
    )


def ud_term(academic_year: int = 2025, season: str = "FALL") -> ud.Term:
    return ud.Term.model_validate(
        {
            "id": f"term-{academic_year}-{season}",
            "code": f"{academic_year}-{season}",
            "academicYear": academic_year,
            "season": season,
            "changeNo": 1,
        }
    )


def ud_course(
    course_id: str = "ud-course",
    *,
    title: str = "Курс",
    department_id: str | None = "ud-dept",
    level: str = "bachelor",
    merge_source: str | None = None,
    merged_into: str | None = None,
    removed_at: str | None = None,
) -> ud.Course:
    return ud.Course.model_validate(
        {
            "id": course_id,
            "title": title,
            "departmentId": department_id,
            "level": level,
            "mergedInto": merged_into,
            "mergeSource": merge_source,
            "changeNo": 1,
            "removedAt": removed_at,
        }
    )


def ud_programme(programme_id: str, *, name: str, removed_at: str | None = None) -> ud.Programme:
    return ud.Programme.model_validate(
        {
            "id": programme_id,
            "name": name,
            "level": "bachelor",
            "sazFilterId": None,
            "changeNo": 1,
            "removedAt": removed_at,
        }
    )


def ud_offering_term(
    term_id: str = "term-2025-FALL",
    *,
    credits: float = 3.0,
    seminar_hours: int | None = 10,
    practice_hours: int | None = None,
    control: str | None = "exam",
) -> ud.OfferingTerm:
    return ud.OfferingTerm.model_validate(
        {
            "termId": term_id,
            "semesters": [1],
            "credits": credits,
            "hoursPerWeek": 2,
            "lectureHours": 10,
            "seminarHours": seminar_hours,
            "practiceHours": practice_hours,
            "control": control,
        }
    )


def ud_offering(
    offering_id: str = "ud-offering",
    *,
    course_id: str | None = "ud-course",
    saz_code: str = "100001",
    title: str = "Курс",
    department_id: str | None = "ud-dept",
    academic_year: int = 2025,
    status: str = "held",
    annotation: str | None = None,
    max_students: int | None = 30,
    terms: Sequence[ud.OfferingTerm] | None = None,
    programmes: Sequence[ud.OfferingProgramme | dict[str, str]] | None = None,
    removed_at: str | None = None,
) -> ud.Offering:
    return ud.Offering.model_validate(
        {
            "id": offering_id,
            "courseId": course_id,
            "sazCode": saz_code,
            "academicYear": academic_year,
            "title": title,
            "facultyId": "ud-fac",
            "departmentId": department_id,
            "level": "bachelor",
            "format": "full-time",
            "credits": 3.0,
            "hours": 90,
            "studyYear": 1,
            "status": status,
            "isPractical": False,
            "annotation": annotation,
            "maxStudents": max_students,
            "maxGroups": 1,
            "computedMaxStudents": max_students,
            "groupSizeMin": 5,
            "groupSizeMax": 30,
            "enrolledActive": None,
            "terms": [ud_offering_term()] if terms is None else list(terms),
            "programmes": list(programmes or []),
            "changeNo": 1,
            "removedAt": removed_at,
        }
    )


def ud_snapshot(
    *,
    faculties: Sequence[ud.Faculty] = (),
    departments: Sequence[ud.Department] = (),
    programmes: Sequence[ud.Programme] = (),
    terms: Sequence[ud.Term] = (),
    courses: Sequence[ud.Course] = (),
    offerings: Sequence[ud.Offering] = (),
) -> UkmaDataSnapshot:
    return UkmaDataSnapshot(
        faculties={row.id: row for row in faculties},
        departments={row.id: row for row in departments},
        programmes={row.id: row for row in programmes},
        terms={row.id: row for row in terms},
        courses={row.id: row for row in courses},
        offerings={row.id: row for row in offerings},
        data_updated_at=None,
    )


def by_kind(drafts: Sequence[ChangeDraft], kind: str) -> list[ChangeDraft]:
    return [draft for draft in drafts if draft.kind == kind]


def only(drafts: Sequence[ChangeDraft], kind: str) -> ChangeDraft:
    matches = by_kind(drafts, kind)
    assert len(matches) == 1, matches
    return matches[0]


class CountingOfferings(dict[str, RuOffering]):
    """Counts whole-catalog scans; the builders must read the index instead."""

    def __init__(self, rows: dict[str, RuOffering]) -> None:
        super().__init__(rows)
        self.values_calls = 0

    def values(self):
        self.values_calls += 1
        return super().values()
