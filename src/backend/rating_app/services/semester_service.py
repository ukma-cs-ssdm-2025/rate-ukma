from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

from rating_app.application_schemas.semester import Semester, SemesterInput
from rating_app.exception.semester_exception import SemesterDoesNotExistError, SemesterNotFoundError
from rating_app.models.choices import PlanYearStatus, SemesterTerm
from rating_app.repositories import SemesterRepository


@dataclass
class SemesterFilterOption:
    value: str
    label: str


@dataclass
class SemesterFilterData:
    terms: list[SemesterFilterOption]
    years: list[SemesterFilterOption]

    def to_dict(self) -> dict[str, list[dict[str, Any]]]:
        return {
            "terms": [{"value": t.value, "label": t.label} for t in self.terms],
            "years": [{"value": y.value, "label": y.label} for y in self.years],
        }


class SemesterService:
    TERM_PRIORITY: dict[str, int] = {
        SemesterTerm.SPRING: 0,
        SemesterTerm.SUMMER: 1,
        SemesterTerm.FALL: 2,
    }

    MIDTERM_MONTH = {
        SemesterTerm.SPRING: 3,  # March
        SemesterTerm.SUMMER: 6,  # June
        SemesterTerm.FALL: 11,  # November
    }

    ACADEMIC_YEAR_START_MONTH = 9  # September

    def __init__(self, semester_repository: SemesterRepository):
        self.semester_repository = semester_repository

    def get_by_id(self, semester_id: str) -> Semester:
        return self.semester_repository.get_by_id(semester_id)

    def get_semesters(self) -> list[Semester]:
        return self.semester_repository.get_all()

    def get_filter_options(self) -> dict[str, Any]:
        return self._build_filter_options().to_dict()

    def get_current(self) -> Semester:
        now = datetime.now()
        term = self.get_current_term()
        year = now.year

        try:
            return self.semester_repository.get_by_year_and_term(year=year, term=term)
        except SemesterNotFoundError as exc:
            raise SemesterDoesNotExistError(
                f"Current semester ({now.year} {now.strftime('%B')})"
            ) from exc

    def get_current_term(self) -> SemesterTerm:
        month = datetime.now().month
        if month >= self.ACADEMIC_YEAR_START_MONTH:
            return SemesterTerm.FALL
        if month < 5:
            return SemesterTerm.SPRING
        return SemesterTerm.SUMMER

    def get_academic_year_start(self, year: int, term: SemesterTerm) -> int:
        return year if term == SemesterTerm.FALL else year - 1

    def get_current_academic_year_start(self) -> int:
        now = datetime.now()
        return now.year if now.month >= self.ACADEMIC_YEAR_START_MONTH else now.year - 1

    def get_academic_year_status(self, academic_year_start: int) -> PlanYearStatus:
        current_start = self.get_current_academic_year_start()
        if academic_year_start < current_start:
            return PlanYearStatus.DONE
        if academic_year_start == current_start:
            return PlanYearStatus.CURRENT
        return PlanYearStatus.PLANNED

    def get_study_year(self, enrollment_year_start: int, year: int, term: SemesterTerm) -> int:
        """Study year (1-based) of a calendar semester, counted from enrolment."""
        return self.get_academic_year_start(year, term) - enrollment_year_start + 1

    def is_midpoint(
        self,
        semester: Semester | SemesterInput,
        current_date: datetime | None = None,
    ) -> bool:
        if current_date is None:
            current_date = datetime.now()

        midpoint_month = self.MIDTERM_MONTH[SemesterTerm(semester.term)]
        midpoint_date = date(year=semester.year, month=midpoint_month, day=1)

        today = current_date.date()
        return today >= midpoint_date

    def is_past_semester(
        self,
        semester_to_check: Semester | SemesterInput,
        current_semester: Semester | SemesterInput | None = None,
    ) -> bool:
        if not current_semester:
            current_semester = self.get_current()

        check_priority = self._get_term_priority(semester_to_check.term)
        current_priority = self._get_term_priority(current_semester.term)

        return (semester_to_check.year, check_priority) < (
            current_semester.year,
            current_priority,
        )

    def _build_filter_options(self) -> SemesterFilterData:
        semesters = self.semester_repository.get_all()
        terms = {SemesterTerm(semester.term) for semester in semesters}
        academic_year_starts = {
            self.get_academic_year_start(semester.year, SemesterTerm(semester.term))
            for semester in semesters
        }
        return SemesterFilterData(
            terms=[
                SemesterFilterOption(value=term.value, label=term.label)
                for term in sorted(terms, key=self._get_term_priority)
            ],
            years=self._build_semester_years(academic_year_starts),
        )

    def _get_term_priority(self, term: str) -> int:
        # The column accepts any string, and student stats read it without the mapper.
        return self.TERM_PRIORITY.get(term, len(self.TERM_PRIORITY))

    def _build_semester_years(self, academic_year_starts: set[int]) -> list[SemesterFilterOption]:
        """Build academic year filter options, newest first.

        Format: "start_year–end_year" (e.g., "2024–2025")
        """
        return [
            SemesterFilterOption(value=f"{start}–{start + 1}", label=f"{start}–{start + 1}")
            for start in sorted(academic_year_starts, reverse=True)
        ]
