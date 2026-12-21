from unittest.mock import MagicMock, patch

from django.conf import settings
from django.urls import reverse
from rest_framework import status

import pytest

from rating_app.models.choices import EducationLevel


def test_microsoft_login_passes_redirect_as_next_param(api_client):
    # Arrange
    url = reverse("microsoft-login")
    redirect_path = "/courses/123"

    # Act
    response = api_client.get(url, {"redirect": redirect_path})

    # Assert
    assert response.status_code == status.HTTP_302_FOUND
    assert response.url == "/accounts/microsoft/login/?next=%2Fcourses%2F123"


def test_microsoft_login_without_redirect_omits_next_param(api_client):
    # Arrange
    url = reverse("microsoft-login")

    # Act
    response = api_client.get(url)

    # Assert
    assert response.status_code == status.HTTP_302_FOUND
    assert response.url == "/accounts/microsoft/login/"


@patch("rating_app.views.auth.django_logout")
def test_logout_successful(mock_logout, api_client):
    # Arrange
    url = reverse("logout")
    api_client.force_authenticate(user=MagicMock())

    # Act
    response = api_client.post(url)

    # Assert
    assert response.status_code == status.HTTP_200_OK
    assert response.data["detail"] == "Successfully logged out"
    mock_logout.assert_called_once()


def test_session_returns_unauthorized_for_anonymous(api_client):
    response = api_client.get("/api/v1/auth/session/")

    assert response.status_code == status.HTTP_401_UNAUTHORIZED


@pytest.mark.django_db
@pytest.mark.integration
def test_session_returns_is_student_true_for_student_user(
    api_client, user_factory, student_factory
):
    # Arrange
    user = user_factory(email="student@ukma.edu.ua")
    student = student_factory(user=user)
    api_client.force_authenticate(user=user)

    # Act
    response = api_client.get("/api/v1/auth/session/")

    # Assert
    assert response.status_code == status.HTTP_200_OK
    data = response.json()
    assert data["is_authenticated"] is True
    assert data["is_student"] is True
    assert data["user"]["email"] == user.email
    assert data["speciality"] == {
        "id": str(student.speciality_id),
        "name": student.speciality.name,
    }


@pytest.mark.django_db
@pytest.mark.integration
def test_session_returns_is_student_false_for_non_student_user(api_client, user_factory):
    # Arrange
    user = user_factory(email="instructor@ukma.edu.ua")
    api_client.force_authenticate(user=user)

    # Act
    response = api_client.get("/api/v1/auth/session/")

    # Assert
    assert response.status_code == status.HTTP_200_OK
    data = response.json()
    assert data["is_authenticated"] is True
    assert data["is_student"] is False
    assert data["is_superuser"] is False
    assert data["speciality"] is None
    assert data["user"]["email"] == user.email
    assert data["personal_plan_available"] is True


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(
    ("education_level", "available"),
    [(EducationLevel.BACHELOR, True), (EducationLevel.MASTER, False), ("", True)],
)
def test_session_tells_whether_the_personal_plan_is_available(
    api_client, user_factory, student_factory, education_level, available
):
    user = user_factory()
    student_factory(user=user, education_level=education_level)
    api_client.force_authenticate(user=user)

    response = api_client.get("/api/v1/auth/session/")

    assert response.status_code == status.HTTP_200_OK
    assert response.json()["personal_plan_available"] is available


@pytest.mark.django_db
@pytest.mark.integration
def test_session_returns_is_superuser_true_for_superuser(api_client, user_factory):
    # Arrange
    user = user_factory(email="staff@example.invalid", is_superuser=True)
    api_client.force_authenticate(user=user)

    # Act
    response = api_client.get("/api/v1/auth/session/")

    # Assert
    assert response.status_code == status.HTTP_200_OK
    assert response.json()["is_superuser"] is True


def test_csrf_returns_token_and_sets_cookie_when_anonymous(api_client):
    # Arrange
    url = reverse("csrf-token")

    # Act
    response = api_client.get(url)

    # Assert
    assert response.status_code == status.HTTP_200_OK
    assert response.json()["csrf_token"]
    assert settings.CSRF_COOKIE_NAME in response.cookies
    assert response.cookies[settings.CSRF_COOKIE_NAME].value
