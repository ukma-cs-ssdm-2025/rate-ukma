import uuid
from collections import defaultdict

from django.db import transaction

import structlog

from rateukma.caching.cache_manager import ICacheManager
from rateukma.caching.decorators import rcached
from rateukma.caching.patterns import PLANS_NAMESPACE, student_plan_namespace
from rating_app.application_schemas.personal_plan import (
    CourseAttendance,
    MandatoryCourse,
    OfferingTermLoad,
    PersonalPlan,
    PlanCourse,
    PlanCoursePutParams,
    PlanCourseSource,
    PlannedCourseEntry,
    PlanOffering,
    PlanSemester,
    PlanTimeline,
    PlanYear,
    SemesterCourses,
    TakenCourse,
)
from rating_app.application_schemas.student import Student
from rating_app.exception.course_exceptions import CourseNotFoundError
from rating_app.exception.personal_plan_exceptions import (
    CourseAlreadyTakenError,
    CourseIsMandatoryError,
    CourseNotOfferedError,
    PlannedCourseNotFoundError,
    PlanSemesterUnavailableError,
)
from rating_app.models.choices import (
    CourseTypeKind,
    EducationLevel,
    PlanSlot,
    PlanYearStatus,
    SemesterTerm,
)
from rating_app.repositories import PersonalPlanRepository, StudentRepository
from rating_app.services.semester_service import SemesterService

logger = structlog.get_logger(__name__)

SemesterKey = tuple[int, SemesterTerm]

# САЗ lists some courses as compulsory for a whole speciality when only part of it takes
# them, such as Ukrainian for foreign students. On live in December 2026 such courses had
# 0-10% of the speciality's cohort enrolled, the next course up 23%, and most over 90%.
# 15% sits in that gap, so a course below it stays off the plan's future semesters.
MIN_COMPULSORY_UPTAKE = 0.15
# A smaller cohort is not yet history (a new programme), so its courses all stay.
MIN_UPTAKE_COHORT = 10


class PersonalPlanService:
    STUDY_YEARS = 4
    PLAN_TERMS = (SemesterTerm.FALL, SemesterTerm.SPRING, SemesterTerm.SUMMER)

    def __init__(
        self,
        personal_plan_repository: PersonalPlanRepository,
        student_repository: StudentRepository,
        semester_service: SemesterService,
        cache_manager: ICacheManager,
    ) -> None:
        self.personal_plan_repository = personal_plan_repository
        self.student_repository = student_repository
        self.semester_service = semester_service
        self.cache_manager = cache_manager

    @rcached(
        ttl=3600,
        versioned_by=lambda self, student_id: [
            student_plan_namespace(student_id),
            PLANS_NAMESPACE,
        ],
    )
    def get_plan(self, student_id: str) -> PersonalPlan:
        return self._build_plan(self.student_repository.get_by_id(id=student_id))

    def _build_plan(self, student: Student) -> PersonalPlan:
        taken = self.personal_plan_repository.get_taken_courses(student.id)
        planned = self.personal_plan_repository.get_planned_courses(student.id)

        timeline = self._build_timeline(student, taken)
        mandatory = self._mandatory_courses(student, timeline, taken)

        # A pick that became taken or mandatory stays out of the plan, whatever its semester.
        fixed_ids = {item.course.course_id for item in [*taken, *mandatory]}
        picks = [entry for entry in planned if entry.course.course_id not in fixed_ids]

        fixed_by_key = self._group_fixed(student, timeline, taken, mandatory)
        planned_by_key = self._group_planned(student, timeline, picks)

        return PersonalPlan(
            enrollment_year_start=timeline.enrollment_year_start,
            current_year_start=timeline.current_year_start,
            plan_years=[
                self._build_year(timeline, study_year, fixed_by_key, planned_by_key)
                for study_year in range(1, timeline.year_count + 1)
            ],
        )

    def place_course(self, student: Student, params: PlanCoursePutParams) -> PersonalPlan:
        course = self.personal_plan_repository.get_course_source(params.course_id)
        if course is None:
            raise CourseNotFoundError()
        taken = self.personal_plan_repository.get_taken_courses(student.id)
        timeline = self._build_timeline(student, taken)

        planned = self.personal_plan_repository.get_planned_course(student.id, params.course_id)
        if planned is not None and not self._moves_course(timeline, planned, params):
            # Only a move picks again: a slot change must not alter credits or type.
            offering = planned.offering
        else:
            offering = self._pick_offering(course.offerings, student.speciality_id)
        if offering is None:
            raise CourseNotOfferedError()

        self._ensure_not_fixed(student, timeline, taken, params.course_id)

        semesters = self._course_semesters(offering, params.study_year, params.semester_term)
        if not all(self._can_plan(timeline, year, term) for (year, term), _ in semesters):
            raise PlanSemesterUnavailableError()

        # A plan holds a course once, and the pick may now be another offering of it.
        # A failed save must not lose the old pick, so both writes go together.
        with transaction.atomic():
            self.personal_plan_repository.remove_other_offerings(
                student.id, params.course_id, offering.id
            )
            self.personal_plan_repository.place(
                student.id,
                params,
                offering.id,
                self._academic_year_start(timeline, params.study_year),
            )

        self.cache_manager.bump_version(student_plan_namespace(str(student.id)))
        logger.info(
            "planned_course_placed",
            student_id=str(student.id),
            course_id=str(params.course_id),
            offering_id=str(offering.id),
            study_year=params.study_year,
            term=params.semester_term,
            slot=params.slot,
        )
        return self._build_plan(student)

    def remove_course(self, student: Student, course_id: uuid.UUID) -> None:
        taken = self.personal_plan_repository.get_taken_courses(student.id)
        timeline = self._build_timeline(student, taken)
        self._ensure_not_fixed(student, timeline, taken, course_id)

        if not self.personal_plan_repository.remove(student.id, course_id):
            raise PlannedCourseNotFoundError()
        self.cache_manager.bump_version(student_plan_namespace(str(student.id)))
        logger.info("planned_course_removed", student_id=str(student.id), course_id=str(course_id))

    def _ensure_not_fixed(
        self,
        student: Student,
        timeline: PlanTimeline,
        taken: list[TakenCourse],
        course_id: uuid.UUID,
    ) -> None:
        if any(item.course.course_id == course_id for item in taken):
            raise CourseAlreadyTakenError()
        mandatory = self._mandatory_courses(student, timeline, taken)
        if any(item.course.course_id == course_id for item in mandatory):
            raise CourseIsMandatoryError()

    @rcached(ttl=86400, versioned_by=PLANS_NAMESPACE)
    def get_rarely_taken_compulsory(
        self, speciality_id: uuid.UUID, education_level: EducationLevel | None
    ) -> list[uuid.UUID]:
        """
        Compulsory courses of the speciality that almost none of its earlier cohorts took.
        A cohort is the speciality's students in the course's study year in a past
        academic year it was compulsory; a student's first study year is the first
        one they attended anything in (for a master's student, anything but a
        bachelor's course). A cohort member counts as having taken the course
        whenever they took it, so taking it a year late is not read as skipping it.
        """
        cohorts, took = self._cohorts(
            self.personal_plan_repository.get_speciality_attendance(speciality_id, education_level)
        )
        rare = []
        for course_id, keys in self._past_compulsory_years(speciality_id, education_level).items():
            cohort = set().union(*(cohorts.get(key, set()) for key in keys))
            if len(cohort) < MIN_UPTAKE_COHORT:
                continue
            if len(cohort & took[course_id]) < MIN_COMPULSORY_UPTAKE * len(cohort):
                rare.append(course_id)
        return rare

    def _cohorts(
        self, attendance: list[CourseAttendance]
    ) -> tuple[dict[tuple[int, int], set[uuid.UUID]], dict[uuid.UUID, set[uuid.UUID]]]:
        """Students by (academic year, their study year in it), and by course they took."""
        first_year: dict[uuid.UUID, int] = {}
        for row in attendance:
            first_year[row.student_id] = min(
                row.academic_year_start, first_year.get(row.student_id, row.academic_year_start)
            )
        cohorts: dict[tuple[int, int], set[uuid.UUID]] = defaultdict(set)
        took: dict[uuid.UUID, set[uuid.UUID]] = defaultdict(set)
        for row in attendance:
            study_year = row.academic_year_start - first_year[row.student_id] + 1
            cohorts[(row.academic_year_start, study_year)].add(row.student_id)
            took[row.course_id].add(row.student_id)
        return cohorts, took

    def _past_compulsory_years(
        self, speciality_id: uuid.UUID, education_level: EducationLevel | None
    ) -> dict[uuid.UUID, set[tuple[int, int]]]:
        """
        Each course's (academic year, study year) pairs in which it was compulsory in the past.
        An offering nobody enrolled in did not run, often a new curriculum's later
        year before any cohort reached it, so it says nothing about the course.
        """
        current_start = self.semester_service.get_current_academic_year_start()
        past = [
            item
            for item in self.personal_plan_repository.get_mandatory_courses(
                speciality_id, education_level
            )
            if self._offering_year_start(item.offering) < current_start
        ]
        ran = self.personal_plan_repository.get_offerings_with_enrollments(
            [item.offering.id for item in past]
        )
        years: dict[uuid.UUID, set[tuple[int, int]]] = defaultdict(set)
        for item in past:
            if item.offering.id in ran:
                years[item.course.course_id].add(
                    (self._offering_year_start(item.offering), item.study_year)
                )
        return years

    def _mandatory_courses(
        self, student: Student, timeline: PlanTimeline, taken: list[TakenCourse]
    ) -> list[MandatoryCourse]:
        """
        The programme's mandatory courses the student has not taken and still can.
        The curriculum changes every year, so each study year uses its own list.
        A semester that is over shows only what the student took, and a course almost
        nobody of the speciality took is not added (see MIN_COMPULSORY_UPTAKE).
        """
        by_study_year: dict[int, list[MandatoryCourse]] = defaultdict(list)
        for item in self.personal_plan_repository.get_mandatory_courses(
            student.speciality_id, student.education_level
        ):
            by_study_year[item.study_year].append(item)

        taken_ids = {item.course.course_id for item in taken}
        not_taken = [
            item
            for study_year, items in by_study_year.items()
            for item in self._study_year_curriculum(timeline, study_year, items)
            if item.course.course_id not in taken_ids
        ]

        by_course: dict[uuid.UUID, MandatoryCourse] = {}
        for item in not_taken:
            course_id = item.course.course_id
            by_course[course_id] = self._newer_mandatory(by_course.get(course_id), item)

        rare = set(self.get_rarely_taken_compulsory(student.speciality_id, student.education_level))
        return [
            item
            for course_id, item in by_course.items()
            if course_id not in rare and not self._runs_in_a_past_semester(timeline, item)
        ]

    def _runs_in_a_past_semester(self, timeline: PlanTimeline, item: MandatoryCourse) -> bool:
        semesters = self._course_semesters(item.offering, item.study_year, item.offering.term)
        return any(self._is_over(timeline, year, term) for (year, term), _ in semesters)

    def _is_over(self, timeline: PlanTimeline, study_year: int, term: SemesterTerm) -> bool:
        status = self._year_status(timeline, study_year)
        if status != PlanYearStatus.CURRENT:
            return status == PlanYearStatus.DONE
        current_term = self.semester_service.get_current_term()
        return self.PLAN_TERMS.index(term) < self.PLAN_TERMS.index(current_term)

    def _study_year_curriculum(
        self, timeline: PlanTimeline, study_year: int, items: list[MandatoryCourse]
    ) -> list[MandatoryCourse]:
        """
        The study year's courses from the list of the year the student reaches it.
        Future years have no data yet, so they use the latest list available.
        The list is chosen for the whole study year, not per term.
        Otherwise a term that newer lists leave empty would bring back an old list's course.
        """
        cohort_start = self._academic_year_start(timeline, study_year)
        starts = {self._offering_year_start(item.offering) for item in items}
        year_start = max((s for s in starts if s <= cohort_start), default=min(starts))
        return [item for item in items if self._offering_year_start(item.offering) == year_start]

    def _newer_mandatory(
        self, current: MandatoryCourse | None, candidate: MandatoryCourse
    ) -> MandatoryCourse:
        if current is None:
            return candidate
        newest = self._newest_offering([current.offering, candidate.offering])
        return current if newest is current.offering else candidate

    def _offering_year_start(self, offering: PlanOffering) -> int:
        return self.semester_service.get_academic_year_start(offering.year, offering.term)

    def _build_timeline(self, student: Student, taken: list[TakenCourse]) -> PlanTimeline:
        current_start = self.semester_service.get_current_academic_year_start()
        starts = [self._load_year_start(load) for t in taken for load in t.offering.loads]
        # САЗ history comes first: the stored programme start is often years off. A
        # student with neither is a first-year.
        fallback_start = student.program_start_academic_year_start or current_start
        enrollment_start = self._programme_start(student, taken, current_start)
        if enrollment_start is None:
            enrollment_start = min(starts, default=fallback_start)
        last_taken_year = max((start - enrollment_start + 1 for start in starts), default=0)
        return PlanTimeline(
            enrollment_year_start=enrollment_start,
            current_year_start=current_start,
            year_count=max(self.STUDY_YEARS, last_taken_year),
        )

    def _programme_start(
        self, student: Student, taken: list[TakenCourse], current_start: int
    ) -> int | None:
        """
        A master's student's record can also hold their bachelor's enrollments, and
        their stored programme start is then the bachelor's one. Their programme
        starts at their first master's course; with none yet, the year after their
        last bachelor's course. None for anyone else: their first course starts it.
        """
        if student.education_level != EducationLevel.MASTER:
            return None
        bachelor = [t for t in taken if t.course.education_level == EducationLevel.BACHELOR]
        master = [t for t in taken if t.course.education_level != EducationLevel.BACHELOR]
        if master:
            return min(self._load_year_start(load) for t in master for load in t.offering.loads)
        if bachelor:
            last = max(self._load_year_start(load) for t in bachelor for load in t.offering.loads)
            return min(last + 1, current_start)
        return None

    def _load_year_start(self, load: OfferingTermLoad) -> int:
        return self.semester_service.get_academic_year_start(load.year, load.term)

    def _year_status(self, timeline: PlanTimeline, study_year: int) -> PlanYearStatus:
        return self.semester_service.get_academic_year_status(
            self._academic_year_start(timeline, study_year)
        )

    def _academic_year_start(self, timeline: PlanTimeline, study_year: int) -> int:
        return timeline.enrollment_year_start + study_year - 1

    def _study_year(self, timeline: PlanTimeline, academic_year_start: int) -> int:
        return academic_year_start - timeline.enrollment_year_start + 1

    def _is_graduation_summer(
        self, timeline: PlanTimeline, study_year: int, term: SemesterTerm
    ) -> bool:
        return term == SemesterTerm.SUMMER and study_year == timeline.year_count

    def _can_plan(self, timeline: PlanTimeline, study_year: int, term: SemesterTerm) -> bool:
        return (
            1 <= study_year <= timeline.year_count
            and self._year_status(timeline, study_year) != PlanYearStatus.DONE
            and not self._is_graduation_summer(timeline, study_year, term)
        )

    def _group_fixed(
        self,
        student: Student,
        timeline: PlanTimeline,
        taken: list[TakenCourse],
        mandatory: list[MandatoryCourse],
    ) -> dict[SemesterKey, list[PlanCourse]]:
        by_key: dict[SemesterKey, list[PlanCourse]] = defaultdict(list)
        for item in taken:
            for load in item.offering.loads:
                study_year = self.semester_service.get_study_year(
                    timeline.enrollment_year_start, load.year, load.term
                )
                by_key[(study_year, load.term)].append(
                    self._build_course(student, item.course, item.offering, load, is_mandatory=True)
                )
        for item in mandatory:
            semesters = self._course_semesters(item.offering, item.study_year, item.offering.term)
            for key, load in semesters:
                by_key[key].append(
                    self._build_course(student, item.course, item.offering, load, is_mandatory=True)
                )
        return by_key

    def _group_planned(
        self, student: Student, timeline: PlanTimeline, planned: list[PlannedCourseEntry]
    ) -> dict[SemesterKey, SemesterCourses]:
        by_key: dict[SemesterKey, SemesterCourses] = defaultdict(
            lambda: SemesterCourses(main=[], backup=[])
        )
        for entry in planned:
            study_year = self._study_year(timeline, entry.academic_year_start)
            semesters = self._course_semesters(entry.offering, study_year, entry.term)
            for key, load in semesters:
                course = self._build_course(
                    student, entry.course, entry.offering, load, is_mandatory=False
                )
                semester = by_key[key]
                (semester.main if entry.slot == PlanSlot.MAIN else semester.backup).append(course)
        return by_key

    def _moves_course(
        self, timeline: PlanTimeline, planned: PlannedCourseEntry, params: PlanCoursePutParams
    ) -> bool:
        # By semesters, not `term`: a multi-semester course ignores the term sent.
        offering = planned.offering
        study_year = self._study_year(timeline, planned.academic_year_start)
        current = self._course_semesters(offering, study_year, planned.term)
        requested = self._course_semesters(offering, params.study_year, params.semester_term)
        return [key for key, _ in current] != [key for key, _ in requested]

    def _course_semesters(
        self, offering: PlanOffering, study_year: int, term: SemesterTerm
    ) -> list[tuple[SemesterKey, OfferingTermLoad]]:
        """
        Where a planned course lands. A course that runs over several semesters goes
        to all of them from the chosen study year, whichever term was picked.
        """
        if len(offering.loads) == 1:
            return [((study_year, term), offering.loads[0])]
        first_start = min(self._load_year_start(load) for load in offering.loads)
        return [
            ((study_year + self._load_year_start(load) - first_start, load.term), load)
            for load in offering.loads
        ]

    def _build_year(
        self,
        timeline: PlanTimeline,
        study_year: int,
        fixed_by_key: dict[SemesterKey, list[PlanCourse]],
        planned_by_key: dict[SemesterKey, SemesterCourses],
    ) -> PlanYear:
        status = self._year_status(timeline, study_year)
        semesters = []
        for term in self.PLAN_TERMS:
            key = (study_year, term)
            courses = self._semester_courses(
                status,
                fixed_by_key.get(key, []),
                planned_by_key.get(key, SemesterCourses(main=[], backup=[])),
            )
            semesters.append(
                PlanSemester(
                    semester_term=term,
                    is_graduation_summer=self._is_graduation_summer(timeline, study_year, term),
                    main=courses.main,
                    backup=courses.backup,
                )
            )
        return PlanYear(
            study_year=study_year,
            academic_year_start=self._academic_year_start(timeline, study_year),
            year_status=status,
            semesters=semesters,
        )

    def _semester_courses(
        self, status: PlanYearStatus, fixed: list[PlanCourse], picks: SemesterCourses
    ) -> SemesterCourses:
        if status == PlanYearStatus.DONE:
            return SemesterCourses(main=fixed, backup=[])
        return SemesterCourses(main=fixed + picks.main, backup=picks.backup)

    def _build_course(
        self,
        student: Student,
        course: PlanCourseSource,
        offering: PlanOffering,
        load: OfferingTermLoad,
        is_mandatory: bool,
    ) -> PlanCourse:
        return PlanCourse(
            course_id=course.course_id,
            title=course.title,
            type_kind=self._course_kind(offering, student.speciality_id),
            faculty_name=course.faculty_name,
            credits=load.credits,
            weekly_hours=load.weekly_hours,
            is_mandatory=is_mandatory,
        )

    def _pick_offering(
        self, offerings: tuple[PlanOffering, ...], speciality_id: uuid.UUID
    ) -> PlanOffering | None:
        """The newest offering that is professional for the speciality, else the newest one."""
        professional = [
            offering
            for offering in offerings
            if offering.kinds.get(speciality_id) == CourseTypeKind.PROF_ORIENTED
        ]
        return self._newest_offering(professional) or self._newest_offering(list(offerings))

    def _newest_offering(self, offerings: list[PlanOffering]) -> PlanOffering | None:
        return max(
            offerings,
            key=lambda offering: (offering.year, SemesterService.TERM_PRIORITY[offering.term]),
            default=None,
        )

    def _course_kind(self, offering: PlanOffering, speciality_id: uuid.UUID) -> CourseTypeKind:
        """
        How the course counts for the student's own speciality. A course their
        speciality does not list is one they took from elsewhere: free choice.
        """
        return offering.kinds.get(speciality_id, CourseTypeKind.ELECTIVE)
