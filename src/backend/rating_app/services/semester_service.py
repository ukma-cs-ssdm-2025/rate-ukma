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
    TERM_PRIORITY = {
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
        current_semester: Semester | SemesterInput | None = None,
        current_date: datetime | None = None,
    ) -> bool:
        if current_date is None:
            current_date = datetime.now()
        if current_semester is None:
            current_semester = self.get_current()

        term = SemesterTerm(current_semester.term)

        semester_year = current_semester.year
        midpoint_month = self.MIDTERM_MONTH[term]
        midpoint_date = date(year=semester_year, month=midpoint_month, day=1)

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
        sorted_semesters = self._sort_semesters(semesters)
        term_labels = self._extract_term_labels(sorted_semesters)
        academic_years = self._extract_academic_years(sorted_semesters)
        semester_terms = self._build_semester_terms(term_labels)
        semester_years = self._build_semester_years(academic_years)
        return SemesterFilterData(terms=semester_terms, years=semester_years)

    def _sort_semesters(self, semesters):
        semester_term_order = {value: index for index, value in enumerate(SemesterTerm.values)}
        return sorted(
            semesters,
            key=lambda semester: (
                getattr(semester, "year", 0) or 0,
                semester_term_order.get(semester.term, -1),
            ),
            reverse=True,
        )

    def _extract_term_labels(self, sorted_semesters) -> dict[str | SemesterTerm, str]:
        term_labels: dict[str | SemesterTerm, str] = {}

        for semester in sorted_semesters:
            term = getattr(semester, "term", None)
            if not term or term in term_labels:
                continue

            label = SemesterTerm(term).label if term in SemesterTerm.values else str(term).title()
            term_labels[term] = label

        return term_labels

    def _extract_academic_years(self, sorted_semesters) -> set[tuple[int, int]]:
        academic_years: set[tuple[int, int]] = set()

        for semester in sorted_semesters:
            year = getattr(semester, "year", None)
            term = getattr(semester, "term", None)
            if year is not None and term is not None:
                academic_year = self._get_academic_year_range(year, term)
                if academic_year:
                    academic_years.add(academic_year)

        return academic_years

    def _get_academic_year_range(self, year: int, term: str) -> tuple[int, int] | None:
        if term not in SemesterTerm.values:
            return None
        start = self.get_academic_year_start(year, SemesterTerm(term))
        return (start, start + 1)

    def _build_semester_terms(
        self, term_labels: dict[str | SemesterTerm, str]
    ) -> list[SemesterFilterOption]:
        return [
            SemesterFilterOption(value=str(term), label=term_labels[term])
            for term in sorted(term_labels.keys(), key=self._get_term_priority)
        ]

    def _get_term_priority(self, value: str | SemesterTerm) -> int:
        if isinstance(value, SemesterTerm):
            return self.TERM_PRIORITY.get(value, len(self.TERM_PRIORITY))
        elif value in SemesterTerm.values:
            return self.TERM_PRIORITY.get(SemesterTerm(value), len(self.TERM_PRIORITY))
        else:
            return len(self.TERM_PRIORITY)

    def _build_semester_years(
        self, academic_years: set[tuple[int, int]]
    ) -> list[SemesterFilterOption]:
        """Build academic year filter options from academic year ranges.

        Format: "start_year–end_year" (e.g., "2024–2025")
        """
        return [
            SemesterFilterOption(value=f"{start_year}–{end_year}", label=f"{start_year}–{end_year}")
            for start_year, end_year in sorted(academic_years, reverse=True)
        ]
