from unittest.mock import MagicMock

import pytest

from rating_app.services.course_offering_service import CourseOfferingService


@pytest.fixture
def offering_repo():
    return MagicMock()


@pytest.fixture
def service(offering_repo):
    return CourseOfferingService(course_offering_repository=offering_repo)


def test_list_course_offerings_returns_all_offerings_from_repository(service, offering_repo):
    expected_offerings = [MagicMock(), MagicMock()]
    offering_repo.get_all.return_value = expected_offerings

    result = service.list_course_offerings()

    assert result == expected_offerings
    offering_repo.get_all.assert_called_once()
