from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from freezegun import freeze_time

from rating_app.application_schemas.semester import SemesterInput
from rating_app.models.choices import SemesterTerm
from rating_app.services.semester_service import SemesterService


@pytest.fixture
def semester_repo():
    return MagicMock()


@pytest.fixture
def service(semester_repo):
    return SemesterService(semester_repository=semester_repo)


def test_get_semesters_returns_all_semesters_from_repository(service, semester_repo):
    expected_semesters = [MagicMock(), MagicMock()]
    semester_repo.get_all.return_value = expected_semesters

    result = service.get_semesters()

    assert result == expected_semesters
    semester_repo.get_all.assert_called_once()


def test_get_filter_options_orders_terms_by_priority_spring_summer_fall(service, semester_repo):
    semester_repo.get_all.return_value = [
        SimpleNamespace(year=2024, term=SemesterTerm.FALL),
        SimpleNamespace(year=2024, term=SemesterTerm.SUMMER),
        SimpleNamespace(year=2024, term=SemesterTerm.SPRING),
    ]

    result = service.get_filter_options()

    assert result["terms"] == [
        {"value": "SPRING", "label": "Spring"},
        {"value": "SUMMER", "label": "Summer"},
        {"value": "FALL", "label": "Fall"},
    ]


def test_get_filter_options_includes_all_unique_academic_years(service, semester_repo):
    semester_repo.get_all.return_value = [
        SimpleNamespace(year=2024, term=SemesterTerm.FALL),
        SimpleNamespace(year=2024, term=SemesterTerm.SPRING),
        SimpleNamespace(year=2023, term=SemesterTerm.FALL),
    ]

    result = service.get_filter_options()

    # Fall 2024 -> 2024-2025, Spring 2024 -> 2023-2024, Fall 2023 -> 2023-2024
    year_values = [y["value"] for y in result["years"]]
    assert year_values == ["2024–2025", "2023–2024"]


@pytest.mark.parametrize(
    ("year", "term", "expected"),
    [
        (2024, "SPRING", True),
        (2024, "SUMMER", False),
        (2024, "FALL", False),
        (2023, "UNKNOWN", True),
        (2024, "UNKNOWN", False),
    ],
)
def test_is_past_semester_compares_terms_read_as_plain_strings(service, year, term, expected):
    current = SemesterInput(year=2024, term=SemesterTerm.SUMMER)

    assert service.is_past_semester(SemesterInput(year=year, term=term), current) is expected


@pytest.mark.parametrize(
    ("today", "expected"),
    [("2024-08-31", 2023), ("2024-09-01", 2024)],
)
def test_get_current_academic_year_start_rolls_over_in_september(service, today, expected):
    with freeze_time(today):
        assert service.get_current_academic_year_start() == expected
