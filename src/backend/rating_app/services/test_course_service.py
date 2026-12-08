from unittest.mock import MagicMock

import pytest

from rating_app.services.course_service import CourseService


@pytest.fixture
def course_repo():
    return MagicMock()


@pytest.fixture
def instructor_service():
    return MagicMock()


@pytest.fixture
def faculty_service():
    return MagicMock()


@pytest.fixture
def department_service():
    return MagicMock()


@pytest.fixture
def speciality_service():
    return MagicMock()


@pytest.fixture
def semester_service():
    return MagicMock()


@pytest.fixture
def service(
    course_repo,
    instructor_service,
    faculty_service,
    department_service,
    speciality_service,
    semester_service,
):
    return CourseService(
        course_repository=course_repo,
        instructor_service=instructor_service,
        faculty_service=faculty_service,
        department_service=department_service,
        speciality_service=speciality_service,
        semester_service=semester_service,
    )


def test_get_filter_options_includes_all_course_type_choices(service, semester_service):
    # Arrange
    semester_service.get_filter_options.return_value = {"terms": [], "years": []}

    # Act
    result = service.get_filter_options()

    # Assert
    course_type_values = [ct["value"] for ct in result.course_types]
    assert "COMPULSORY" in course_type_values
    assert "ELECTIVE" in course_type_values
    assert "PROF_ORIENTED" in course_type_values
