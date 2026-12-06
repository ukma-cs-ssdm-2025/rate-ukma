from __future__ import annotations

from dataclasses import replace

import pytest

from rating_app.application_schemas import ukma_data_api as ud
from rating_app.sync import constants
from rating_app.sync.matching import (
    course_majority,
    match_departments,
    offering_skip_reason,
    resolve_course,
)
from rating_app.sync.snapshot import (
    RateUkmaSnapshot,
    RuCourse,
    RuDepartment,
    RuFaculty,
    RuOffering,
    UkmaDataSnapshot,
)


def _term(*, academic_year: int = 2025, season: str = "FALL") -> ud.Term:
    return ud.Term.model_validate(
        {
            "id": f"term-{academic_year}-{season}",
            "code": f"{academic_year}-{season}",
            "academicYear": academic_year,
            "season": season,
            "changeNo": 1,
        }
    )


def _offering_term(*, credits: float = 3.0, control: str | None = "exam") -> ud.OfferingTerm:
    return ud.OfferingTerm.model_validate(
        {
            "termId": "term-2025-FALL",
            "semesters": [1],
            "credits": credits,
            "hoursPerWeek": 2,
            "lectureHours": 1,
            "seminarHours": 1,
            "practiceHours": 1,
            "control": control,
        }
    )


def _ud_course(
    course_id: str,
    *,
    merged_into: str | None = None,
    removed_at: str | None = None,
) -> ud.Course:
    return ud.Course.model_validate(
        {
            "id": course_id,
            "title": f"Course {course_id}",
            "departmentId": "ud-dept",
            "level": "bachelor",
            "mergedInto": merged_into,
            "mergeSource": None,
            "changeNo": 1,
            "removedAt": removed_at,
        }
    )


def _ud_offering(
    offering_id: str,
    *,
    course_id: str | None = "ud-course",
    saz_code: str = "123456",
    title: str = "Offering",
    department_id: str | None = "ud-dept",
    terms: list[ud.OfferingTerm] | None = None,
    removed_at: str | None = None,
) -> ud.Offering:
    return ud.Offering.model_validate(
        {
            "id": offering_id,
            "courseId": course_id,
            "sazCode": saz_code,
            "academicYear": 2025,
            "title": title,
            "facultyId": "ud-fac",
            "departmentId": department_id,
            "level": "bachelor",
            "format": "full-time",
            "credits": 3.0,
            "hours": 90,
            "studyYear": 1,
            "status": "held",
            "isPractical": False,
            "annotation": None,
            "maxStudents": 30,
            "maxGroups": 1,
            "computedMaxStudents": 30,
            "groupSizeMin": 5,
            "groupSizeMax": 30,
            "enrolledActive": None,
            "terms": [_offering_term()] if terms is None else terms,
            "programmes": [],
            "changeNo": 1,
            "removedAt": removed_at,
        }
    )


def _ud_department(
    department_id: str,
    *,
    name: str,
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


def _ud_faculty(faculty_id: str, *, name: str) -> ud.Faculty:
    return ud.Faculty.model_validate(
        {
            "id": faculty_id,
            "name": name,
            "sazFilterId": None,
            "changeNo": 1,
            "removedAt": None,
        }
    )


def _ru_course(course_id: str, *, department_id: str = "ru-dept") -> RuCourse:
    return RuCourse(
        id=course_id,
        title=f"Course {course_id}",
        department_id=department_id,
        education_level="BACHELOR",
        status="ACTIVE",
        description="",
        ukma_data_id=None,
        ratings=0,
    )


def _ru_offering(
    offering_id: str,
    *,
    code: str = "123456",
    course_id: str = "ru-course",
    ukma_data_id: str | None = None,
) -> RuOffering:
    return RuOffering(
        id=offering_id,
        code=code,
        course_id=course_id,
        semester_year=2025,
        semester_term="FALL",
        exam_type="EXAM",
        study_year=1,
        max_students=30,
        max_groups=1,
        group_size_min=5,
        group_size_max=30,
        ukma_data_id=ukma_data_id,
        terms=(),
        specialities=(),
        instructor_links=(),
        ratings=0,
        planned=0,
    )


def _ru_department(
    department_id: str,
    *,
    name: str,
    ukma_data_id: str | None = None,
) -> RuDepartment:
    return RuDepartment(
        id=department_id,
        name=name,
        faculty_id="ru-fac",
        ukma_data_id=ukma_data_id,
    )


def _ru_faculty(
    faculty_id: str,
    *,
    name: str,
    ukma_data_id: str | None = None,
) -> RuFaculty:
    return RuFaculty(id=faculty_id, name=name, ukma_data_id=ukma_data_id)


def _ud_snapshot(
    *,
    faculties: list[ud.Faculty] | None = None,
    departments: list[ud.Department] | None = None,
    courses: list[ud.Course] | None = None,
    offerings: list[ud.Offering] | None = None,
) -> UkmaDataSnapshot:
    return UkmaDataSnapshot(
        faculties={row.id: row for row in faculties or []},
        departments={row.id: row for row in departments or []},
        programmes={},
        terms={},
        courses={row.id: row for row in courses or []},
        offerings={row.id: row for row in offerings or []},
        data_updated_at=None,
    )


def _ru_snapshot(
    *,
    faculties: list[RuFaculty] | None = None,
    departments: list[RuDepartment] | None = None,
    courses: list[RuCourse] | None = None,
    offerings: list[RuOffering] | None = None,
) -> RateUkmaSnapshot:
    return RateUkmaSnapshot(
        faculties={row.id: row for row in faculties or []},
        departments={row.id: row for row in departments or []},
        courses={row.id: row for row in courses or []},
        offerings={row.id: row for row in offerings or []},
        instructors={},
        speciality_names=frozenset(),
    )


def test_resolve_course_returns_none_for_a_missing_course():
    ud_snapshot = _ud_snapshot(courses=[_ud_course("ud-kept")])

    assert resolve_course(ud_snapshot, "ud-missing") is None


def test_resolve_course_returns_none_for_a_cycle():
    ud_snapshot = _ud_snapshot(
        courses=[
            _ud_course("ud-a", merged_into="ud-b"),
            _ud_course("ud-b", merged_into="ud-a"),
        ]
    )

    assert resolve_course(ud_snapshot, "ud-a") is None


def test_course_majority_keeps_a_stored_link_that_was_merged_away_on_a_tie():
    ud_snapshot = _ud_snapshot(
        courses=[_ud_course("ud-old", merged_into="ud-z"), _ud_course("ud-z"), _ud_course("ud-a")],
        offerings=[
            _ud_offering("ud-1", course_id="ud-z"),
            _ud_offering("ud-2", course_id="ud-a"),
        ],
    )
    ru = _ru_snapshot(
        courses=[replace(_ru_course("ru-course"), ukma_data_id="ud-old")],
        offerings=[
            _ru_offering("ru-1", course_id="ru-course"),
            _ru_offering("ru-2", course_id="ru-course"),
        ],
    )

    assert course_majority(ud_snapshot, ru, {"ud-1": "ru-1", "ud-2": "ru-2"}) == {
        "ru-course": "ud-z"
    }


def test_match_departments_skips_a_name_two_rate_ukma_rows_share():
    ud_snapshot = _ud_snapshot(departments=[_ud_department("ud-dept", name="Кафедра даних")])
    ru = _ru_snapshot(
        departments=[
            _ru_department("ru-1", name="Кафедра даних"),
            _ru_department("ru-2", name="Кафедра даних"),
        ]
    )

    assert match_departments(ud_snapshot, ru) == {}


def test_match_departments_skips_a_name_two_ukma_data_rows_share():
    ud_snapshot = _ud_snapshot(
        departments=[
            _ud_department("ud-1", name="Кафедра даних"),
            _ud_department("ud-2", name="Кафедра даних"),
        ]
    )
    ru = _ru_snapshot(departments=[_ru_department("ru-dept", name="Кафедра даних")])

    assert match_departments(ud_snapshot, ru) == {}


@pytest.mark.parametrize(
    ("offering", "reason"),
    [
        pytest.param(_ud_offering("ud-o", terms=[]), constants.NO_TERM, id="no_term"),
        pytest.param(
            _ud_offering("ud-o", terms=[_offering_term(credits=0.0)]),
            constants.ZERO_CREDITS,
            id="zero_credits",
        ),
        pytest.param(
            _ud_offering("ud-o", terms=[_offering_term(credits=-1.0)]),
            constants.ZERO_CREDITS,
            id="negative_credits",
        ),
        pytest.param(
            _ud_offering("ud-o", terms=[_offering_term(credits=3.25)]),
            constants.CREDITS_OUT_OF_RANGE,
            id="two_decimal_credits",
        ),
        pytest.param(
            _ud_offering("ud-o", terms=[_offering_term(credits=100.0)]),
            constants.CREDITS_OUT_OF_RANGE,
            id="too_many_credits",
        ),
        pytest.param(
            _ud_offering("ud-o", title="x" * 256),
            constants.TITLE_TOO_LONG,
            id="title_too_long",
        ),
        pytest.param(
            _ud_offering("ud-o", saz_code="12345"),
            constants.BAD_SAZ_CODE,
            id="bad_saz_code",
        ),
        pytest.param(
            _ud_offering("ud-o", department_id=None),
            constants.NO_DEPARTMENT,
            id="no_department",
        ),
        pytest.param(
            _ud_offering("ud-o", terms=[], saz_code="12345"),
            constants.NO_TERM,
            id="no_term_before_bad_saz_code",
        ),
        pytest.param(_ud_offering("ud-o"), None, id="storable"),
        pytest.param(
            _ud_offering("ud-o", terms=[_offering_term(credits=99.9)]),
            None,
            id="max_credits_is_storable",
        ),
    ],
)
def test_offering_skip_reason_reports_the_first_unstoreable_value(offering, reason):
    assert offering_skip_reason(offering) == reason
