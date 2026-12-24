import uuid
from decimal import Decimal
from unittest.mock import MagicMock

import pytest
from freezegun import freeze_time

from rating_app.application_schemas.personal_plan import (
    CourseAttendance,
    MandatoryCourse,
    OfferingTermLoad,
    PlanCoursePutParams,
    PlanCourseSource,
    PlannedCourseEntry,
    PlanOffering,
    TakenCourse,
)
from rating_app.application_schemas.student import Student
from rating_app.models.choices import CourseTypeKind, EducationLevel, PlanSlot, SemesterTerm
from rating_app.services.personal_plan_service import PersonalPlanService
from rating_app.services.semester_service import SemesterService

TODAY = "2024-10-15"
SPECIALITY_ID = uuid.uuid4()


def _make_student(
    program_start: int | None = None, education_level: EducationLevel | None = None
) -> Student:
    return Student(
        id=uuid.uuid4(),
        first_name="Тест",
        last_name="Студент",
        patronymic=None,
        education_level=education_level,
        speciality_id=SPECIALITY_ID,
        program_start_academic_year_start=program_start,
    )


def _make_offering(
    year: int,
    term: SemesterTerm,
    credits: str = "3.0",
    kinds: dict[uuid.UUID, CourseTypeKind] | None = None,
) -> PlanOffering:
    return PlanOffering(
        id=uuid.uuid4(),
        year=year,
        term=term,
        loads=(OfferingTermLoad(year=year, term=term, credits=Decimal(credits), weekly_hours=2),),
        kinds=kinds or {},
    )


def _make_course(
    *offerings: PlanOffering, education_level: EducationLevel | None = None
) -> PlanCourseSource:
    return PlanCourseSource(
        course_id=uuid.uuid4(),
        title="Курс",
        faculty_name="ФІ",
        offerings=offerings,
        education_level=education_level,
    )


def _make_pick(
    course: PlanCourseSource,
    academic_year_start: int = 2025,
    term: SemesterTerm = SemesterTerm.FALL,
    slot: PlanSlot = PlanSlot.MAIN,
) -> PlannedCourseEntry:
    return PlannedCourseEntry(
        course=course,
        offering=course.offerings[0],
        academic_year_start=academic_year_start,
        term=term,
        slot=slot,
    )


def _semester(plan, study_year: int, term: SemesterTerm):
    year = plan.plan_years[study_year - 1]
    return next(s for s in year.semesters if s.semester_term == term)


@pytest.fixture
def plan_repo():
    repo = MagicMock()
    repo.get_taken_courses.return_value = []
    repo.get_planned_courses.return_value = []
    repo.get_mandatory_courses.return_value = []
    repo.get_speciality_attendance.return_value = []
    repo.get_offerings_with_enrollments.side_effect = set
    repo.get_planned_course.return_value = None
    return repo


@pytest.fixture
def student_repo():
    return MagicMock()


@pytest.fixture
def service(plan_repo, student_repo):
    return PersonalPlanService(
        personal_plan_repository=plan_repo,
        student_repository=student_repo,
        semester_service=SemesterService(semester_repository=MagicMock()),
        cache_manager=MagicMock(),
    )


@pytest.fixture
def get_plan(service, student_repo):
    def run(student: Student):
        student_repo.get_by_id.return_value = student
        return service.get_plan(str(student.id))

    return run


@freeze_time(TODAY)
def test_get_plan_adds_years_when_taken_courses_run_past_the_fourth(get_plan, plan_repo):
    first = _make_offering(2019, SemesterTerm.FALL)
    last = _make_offering(2024, SemesterTerm.FALL)
    plan_repo.get_taken_courses.return_value = [
        TakenCourse(course=_make_course(first), offering=first),
        TakenCourse(course=_make_course(last), offering=last),
    ]

    plan = get_plan(_make_student())

    assert len(plan.plan_years) == 6
    assert _semester(plan, 6, SemesterTerm.SUMMER).is_graduation_summer is True
    assert _semester(plan, 4, SemesterTerm.SUMMER).is_graduation_summer is False


@freeze_time(TODAY)
def test_get_plan_shows_only_taken_courses_in_past_years(get_plan, plan_repo):
    stale = _make_course(_make_offering(2023, SemesterTerm.FALL))
    plan_repo.get_planned_courses.return_value = [_make_pick(stale, academic_year_start=2023)]

    plan = get_plan(_make_student(program_start=2023))

    assert _semester(plan, 1, SemesterTerm.FALL).main == []


def _make_mandatory(
    course: PlanCourseSource, offering: PlanOffering, study_year: int = 3
) -> MandatoryCourse:
    return MandatoryCourse(course=course, offering=offering, study_year=study_year)


def _compulsory_offering(year: int, credits: str = "3.0") -> PlanOffering:
    return _make_offering(
        year,
        SemesterTerm.FALL,
        credits=credits,
        kinds={SPECIALITY_ID: CourseTypeKind.COMPULSORY},
    )


@freeze_time(TODAY)
def test_get_plan_shows_taken_mandatory_course_once(get_plan, plan_repo):
    taken_offering = _make_offering(2024, SemesterTerm.FALL)
    course = _make_course()
    plan_repo.get_taken_courses.return_value = [TakenCourse(course=course, offering=taken_offering)]
    plan_repo.get_mandatory_courses.return_value = [
        _make_mandatory(course, _compulsory_offering(2024))
    ]

    plan = get_plan(_make_student())

    assert _semester(plan, 3, SemesterTerm.FALL).main == []
    assert [c.course_id for c in _semester(plan, 1, SemesterTerm.FALL).main] == [course.course_id]


@freeze_time(TODAY)
def test_get_plan_uses_latest_curriculum_for_years_the_cohort_has_not_reached(get_plan, plan_repo):
    current = _make_course()
    dropped = _make_course()
    plan_repo.get_mandatory_courses.return_value = [
        _make_mandatory(dropped, _compulsory_offering(2022)),
        _make_mandatory(current, _compulsory_offering(2024)),
    ]

    plan = get_plan(_make_student(program_start=2023))

    assert [c.course_id for c in _semester(plan, 3, SemesterTerm.FALL).main] == [current.course_id]


@freeze_time(TODAY)
def test_get_plan_uses_cohort_curriculum_for_years_already_reached(get_plan, plan_repo):
    cohort = _make_course()
    newer = _make_course()
    plan_repo.get_mandatory_courses.return_value = [
        _make_mandatory(newer, _compulsory_offering(2025), study_year=2),
        _make_mandatory(cohort, _compulsory_offering(2024), study_year=2),
    ]

    plan = get_plan(_make_student(program_start=2023))

    assert [c.course_id for c in _semester(plan, 2, SemesterTerm.FALL).main] == [cohort.course_id]


@freeze_time(TODAY)
def test_get_plan_skips_old_curriculum_course_in_a_term_newer_curricula_left_empty(
    get_plan, plan_repo
):
    current = _make_course()
    dropped = _make_course()
    plan_repo.get_mandatory_courses.return_value = [
        _make_mandatory(current, _compulsory_offering(2024)),
        _make_mandatory(dropped, _make_offering(2019, SemesterTerm.SUMMER)),
    ]

    plan = get_plan(_make_student(program_start=2023))

    assert [c.course_id for c in _semester(plan, 3, SemesterTerm.FALL).main] == [current.course_id]
    assert _semester(plan, 3, SemesterTerm.SUMMER).main == []


@freeze_time(TODAY)
def test_get_plan_lists_course_once_when_mandatory_in_two_offerings(get_plan, plan_repo):
    course = _make_course()
    plan_repo.get_mandatory_courses.return_value = [
        _make_mandatory(course, _compulsory_offering(2024, credits="2.0")),
        _make_mandatory(course, _make_offering(2025, SemesterTerm.SPRING, credits="5.0")),
    ]

    plan = get_plan(_make_student(program_start=2023))

    planned = [c for year in plan.plan_years for semester in year.semesters for c in semester.main]
    assert [c.credits for c in planned] == [Decimal("5.0")]


@freeze_time(TODAY)
def test_get_plan_leaves_out_mandatory_course_of_a_semester_that_is_over(get_plan, plan_repo):
    missed = _make_course()
    plan_repo.get_mandatory_courses.return_value = [
        _make_mandatory(missed, _compulsory_offering(2023), study_year=1)
    ]

    plan = get_plan(_make_student(program_start=2023))

    assert _semester(plan, 1, SemesterTerm.FALL).main == []


@freeze_time(TODAY)
def test_get_plan_keeps_taken_mandatory_course_of_a_semester_that_is_over(get_plan, plan_repo):
    offering = _compulsory_offering(2023)
    course = _make_course(offering)
    plan_repo.get_taken_courses.return_value = [TakenCourse(course=course, offering=offering)]
    plan_repo.get_mandatory_courses.return_value = [_make_mandatory(course, offering, study_year=1)]

    plan = get_plan(_make_student(program_start=2023))

    assert [c.course_id for c in _semester(plan, 1, SemesterTerm.FALL).main] == [course.course_id]


@freeze_time(TODAY)
def test_get_plan_keeps_mandatory_course_of_the_current_semester(get_plan, plan_repo):
    course = _make_course()
    plan_repo.get_mandatory_courses.return_value = [
        _make_mandatory(course, _compulsory_offering(2024), study_year=2)
    ]

    plan = get_plan(_make_student(program_start=2023))

    assert [c.course_id for c in _semester(plan, 2, SemesterTerm.FALL).main] == [course.course_id]


@freeze_time("2025-03-15")
def test_get_plan_leaves_out_fall_mandatory_course_once_spring_starts(get_plan, plan_repo):
    fall = _make_course()
    spring = _make_course()
    plan_repo.get_mandatory_courses.return_value = [
        _make_mandatory(fall, _compulsory_offering(2024), study_year=1),
        _make_mandatory(spring, _make_offering(2025, SemesterTerm.SPRING), study_year=1),
    ]

    plan = get_plan(_make_student(program_start=2024))

    assert _semester(plan, 1, SemesterTerm.FALL).main == []
    assert [c.course_id for c in _semester(plan, 1, SemesterTerm.SPRING).main] == [spring.course_id]


def _taken(year: int, education_level: EducationLevel) -> TakenCourse:
    offering = _make_offering(year, SemesterTerm.FALL)
    return TakenCourse(
        course=_make_course(offering, education_level=education_level), offering=offering
    )


@freeze_time(TODAY)
def test_get_plan_starts_master_plan_at_first_master_course_after_bachelor_history(
    get_plan, plan_repo
):
    thesis = _make_course(education_level=EducationLevel.MASTER)
    plan_repo.get_taken_courses.return_value = [
        *(_taken(year, EducationLevel.BACHELOR) for year in range(2020, 2024)),
        _taken(2024, EducationLevel.MASTER),
    ]
    plan_repo.get_mandatory_courses.return_value = [
        _make_mandatory(thesis, _compulsory_offering(2024), study_year=2)
    ]

    plan = get_plan(_make_student(program_start=2020, education_level=EducationLevel.MASTER))

    assert plan.enrollment_year_start == 2024
    assert [c.course_id for c in _semester(plan, 2, SemesterTerm.FALL).main] == [thesis.course_id]


@pytest.mark.parametrize(
    ("taken", "start"),
    [
        pytest.param(
            [(2023, EducationLevel.MASTER), (2024, EducationLevel.MASTER)],
            2023,
            id="only master's courses",
        ),
        pytest.param(
            [(2021, EducationLevel.BACHELOR), (2023, EducationLevel.BACHELOR)],
            2024,
            id="only bachelor's courses, master's not started yet",
        ),
        pytest.param(
            [(2023, EducationLevel.MASTER), (2024, EducationLevel.BACHELOR)],
            2023,
            id="bachelor's elective during the master's",
        ),
    ],
)
@freeze_time(TODAY)
def test_get_plan_starts_master_plan_at_master_programme(get_plan, plan_repo, taken, start):
    plan_repo.get_taken_courses.return_value = [_taken(year, level) for year, level in taken]

    plan = get_plan(_make_student(program_start=2019, education_level=EducationLevel.MASTER))

    assert plan.enrollment_year_start == start


@freeze_time(TODAY)
def test_get_plan_starts_bachelor_plan_at_first_course_of_any_level(get_plan, plan_repo):
    plan_repo.get_taken_courses.return_value = [
        _taken(2022, EducationLevel.BACHELOR),
        _taken(2024, EducationLevel.MASTER),
    ]

    plan = get_plan(_make_student(program_start=2023, education_level=EducationLevel.BACHELOR))

    assert plan.enrollment_year_start == 2022


def _earlier_cohort(course: PlanCourseSource, size: int, took: int) -> list[CourseAttendance]:
    """A cohort that started in 2022, of which `took` students took the course in 2023."""
    first_year = uuid.uuid4()
    other = uuid.uuid4()
    rows = []
    for index in range(size):
        student_id = uuid.uuid4()
        second_year = course.course_id if index < took else other
        rows += [
            CourseAttendance(student_id=student_id, course_id=first_year, academic_year_start=2022),
            CourseAttendance(
                student_id=student_id, course_id=second_year, academic_year_start=2023
            ),
        ]
    return rows


@pytest.mark.parametrize(
    ("cohort_size", "took", "in_plan"),
    [
        pytest.param(20, 18, True, id="most of the speciality took it"),
        pytest.param(20, 0, False, id="nobody of the speciality took it"),
        pytest.param(20, 2, False, id="a tenth of the speciality took it"),
        pytest.param(0, 0, True, id="new programme with no history"),
        pytest.param(5, 0, True, id="history too small to judge"),
    ],
)
@freeze_time(TODAY)
def test_get_plan_adds_future_mandatory_course_by_how_many_earlier_cohorts_took(
    get_plan, plan_repo, cohort_size, took, in_plan
):
    course = _make_course()
    plan_repo.get_mandatory_courses.return_value = [
        _make_mandatory(course, _compulsory_offering(2023), study_year=2)
    ]
    plan_repo.get_speciality_attendance.return_value = _earlier_cohort(course, cohort_size, took)

    plan = get_plan(_make_student(program_start=2024))

    planned = [c.course_id for c in _semester(plan, 2, SemesterTerm.FALL).main]
    assert planned == ([course.course_id] if in_plan else [])


@freeze_time(TODAY)
def test_get_plan_ignores_compulsory_offering_that_never_ran(get_plan, plan_repo):
    course = _make_course()
    plan_repo.get_mandatory_courses.return_value = [
        _make_mandatory(course, _compulsory_offering(2023), study_year=2)
    ]
    plan_repo.get_speciality_attendance.return_value = _earlier_cohort(course, 20, 0)
    plan_repo.get_offerings_with_enrollments.side_effect = None
    plan_repo.get_offerings_with_enrollments.return_value = set()

    plan = get_plan(_make_student(program_start=2024))

    assert [c.course_id for c in _semester(plan, 2, SemesterTerm.FALL).main] == [course.course_id]


def _place(service, plan_repo, course: PlanCourseSource) -> uuid.UUID:
    """Places the course and returns the offering id the service stored."""
    plan_repo.get_course_source.return_value = course
    params = PlanCoursePutParams(
        course_id=course.course_id,
        study_year=3,
        semester_term=SemesterTerm.FALL,
        slot=PlanSlot.MAIN,
    )

    service.place_course(_make_student(program_start=2023), params)

    return plan_repo.place.call_args.args[2]


@pytest.mark.django_db
@pytest.mark.integration
@freeze_time(TODAY)
def test_place_course_prefers_professional_offering_over_newer_one(service, plan_repo):
    professional = _make_offering(
        2023, SemesterTerm.FALL, kinds={SPECIALITY_ID: CourseTypeKind.PROF_ORIENTED}
    )
    course = _make_course(professional, _make_offering(2025, SemesterTerm.FALL))

    assert _place(service, plan_repo, course) == professional.id
