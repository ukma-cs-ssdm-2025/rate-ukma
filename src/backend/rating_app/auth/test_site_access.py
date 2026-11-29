from unittest.mock import MagicMock, patch

from django.contrib.auth.models import User

import pytest
from allauth.core.exceptions import ImmediateHttpResponse

from rating_app.auth.microsoft_account_adapters import (
    MicrosoftAccountAdapter,
    MicrosoftSocialAccountAdapter,
)
from rating_app.auth.site_access import has_site_access

SESSION_URL = "/api/v1/auth/session/"
LOGIN_URL = "/api/v1/auth/login/"
E2E_EMAIL = "e2e@ukma.edu.ua"
PASSWORD = "site-access-password"


@pytest.fixture
def admins_only(settings):
    settings.ADMINS_ONLY_ACCESS = True
    settings.ADMINS_ONLY_ALLOWED_EMAILS = [E2E_EMAIL]
    settings.LOGIN_ERROR_URL = "/login/failed"


def _social_login(user: User) -> MagicMock:
    sociallogin = MagicMock()
    sociallogin.user = user
    return sociallogin


def _pre_social_login(sociallogin: MagicMock) -> None:
    with patch(
        "rating_app.auth.microsoft_account_adapters.DefaultSocialAccountAdapter.pre_social_login",
        autospec=True,
    ):
        MicrosoftSocialAccountAdapter().pre_social_login(MagicMock(), sociallogin)


@pytest.mark.parametrize(
    ("user", "expected"),
    [
        (User(email="student@ukma.edu.ua"), False),
        (User(email=""), False),
        (User(email="staff@ukma.edu.ua", is_staff=True), True),
        (User(email="root@ukma.edu.ua", is_superuser=True), True),
        (User(email=E2E_EMAIL.upper()), True),
    ],
)
def test_has_site_access_when_limited_to_admins(admins_only, user: User, expected: bool):
    assert has_site_access(user) is expected


def test_has_site_access_for_anyone_when_not_limited(settings):
    settings.ADMINS_ONLY_ACCESS = False

    assert has_site_access(User(email="student@ukma.edu.ua"))


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize("registered", [True, False])
def test_microsoft_sign_in_rejects_non_admin(admins_only, user_factory, registered: bool):
    # Arrange
    email = "student@ukma.edu.ua"
    user = user_factory(email=email) if registered else User(email=email)
    sociallogin = _social_login(user)

    # Act
    with pytest.raises(ImmediateHttpResponse) as exc:
        _pre_social_login(sociallogin)

    # Assert
    assert exc.value.response.url == "/login/failed?reason=admins_only"
    sociallogin.connect.assert_not_called()


@pytest.mark.django_db
@pytest.mark.integration
def test_microsoft_sign_in_accepts_admin(admins_only, user_factory):
    # Arrange
    admin = user_factory(email="staff@ukma.edu.ua", is_staff=True)
    sociallogin = _social_login(admin)

    # Act
    _pre_social_login(sociallogin)

    # Assert
    sociallogin.connect.assert_called_once()


@pytest.mark.django_db
@pytest.mark.integration
def test_microsoft_sign_in_accepts_new_allowed_email(admins_only):
    # Arrange
    sociallogin = _social_login(User(email=E2E_EMAIL))

    # Act & Assert
    _pre_social_login(sociallogin)


def test_only_password_signup_closes_when_limited_to_admins(admins_only):
    request = MagicMock()

    assert not MicrosoftAccountAdapter().is_open_for_signup(request)
    assert MicrosoftSocialAccountAdapter().is_open_for_signup(request, MagicMock())


@pytest.mark.django_db
@pytest.mark.integration
def test_existing_session_of_non_admin_ends(api_client, user_factory, settings):
    # Arrange
    settings.ADMINS_ONLY_ACCESS = False
    api_client.force_login(user_factory())
    assert api_client.get(SESSION_URL).status_code == 200
    settings.ADMINS_ONLY_ACCESS = True

    # Act
    response = api_client.get(SESSION_URL)

    # Assert
    assert response.status_code == 401
    assert "_auth_user_id" not in api_client.session


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(("is_staff", "expected_status"), [(False, 401), (True, 200)])
def test_password_login_when_limited_to_admins(
    admins_only, api_client, user_factory, is_staff: bool, expected_status: int
):
    # Arrange
    user = user_factory(is_staff=is_staff)
    user.set_password(PASSWORD)
    user.save()

    # Act
    response = api_client.post(LOGIN_URL, {"username": user.username, "password": PASSWORD})

    # Assert
    assert response.status_code == expected_status
