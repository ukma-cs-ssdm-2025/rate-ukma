from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.contrib.auth.models import User
from django.urls import reverse
from django.utils.functional import SimpleLazyObject

import pytest
from allauth.core.exceptions import ImmediateHttpResponse

from rating_app.auth.microsoft_account_adapters import (
    MicrosoftAccountAdapter,
    MicrosoftSocialAccountAdapter,
)
from rating_app.auth.site_access import SiteAccessMiddleware, has_site_access

E2E_EMAIL = "e2e@ukma.edu.ua"
PASSWORD = "site-access-password"
REFUSAL_URL = "/login/failed?reason=admins_only"


@pytest.fixture
def admins_only(settings):
    settings.ADMINS_ONLY_ACCESS = True
    settings.ADMINS_ONLY_ALLOWED_EMAILS = [E2E_EMAIL]
    settings.LOGIN_ERROR_URL = "/login/failed"


@pytest.fixture
def make_password_user(user_factory):
    def _make(**kwargs):
        user = user_factory(**kwargs)
        user.set_password(PASSWORD)
        user.save()
        return user

    return _make


def _social_login(user) -> MagicMock:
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
    ("attributes", "expected"),
    [
        ({"email": "student@ukma.edu.ua"}, False),
        ({"email": ""}, False),
        ({"email": "staff@ukma.edu.ua", "is_staff": True}, True),
        ({"email": "root@ukma.edu.ua", "is_superuser": True}, True),
        ({"email": E2E_EMAIL.upper()}, True),
    ],
)
def test_has_site_access_follows_role_and_allowlist_when_limited(
    admins_only, user_factory, attributes: dict, expected: bool
):
    user = user_factory.build(**attributes)

    assert has_site_access(user) is expected


def test_has_site_access_allows_anyone_when_not_limited(settings, user_factory):
    settings.ADMINS_ONLY_ACCESS = False

    assert has_site_access(user_factory.build())


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize("registered", [True, False])
def test_pre_social_login_refuses_when_user_is_not_admin(
    admins_only, user_factory, registered: bool
):
    # Arrange
    make_user = user_factory if registered else user_factory.build
    sociallogin = _social_login(make_user(email="student@ukma.edu.ua"))

    # Act
    with pytest.raises(ImmediateHttpResponse) as exc:
        _pre_social_login(sociallogin)

    # Assert
    assert exc.value.response.url == REFUSAL_URL
    sociallogin.connect.assert_not_called()


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize("stored_email", ["staff@ukma.edu.ua", "Staff.Name@ukma.edu.ua"])
def test_pre_social_login_connects_admin_when_stored_email_differs_in_case(
    admins_only, user_factory, stored_email: str
):
    # Arrange
    admin = user_factory(email=stored_email, is_staff=True)
    sociallogin = _social_login(user_factory.build(email=stored_email.lower()))

    # Act
    _pre_social_login(sociallogin)

    # Assert
    assert sociallogin.connect.call_args.args[1] == admin


@pytest.mark.django_db
@pytest.mark.integration
def test_pre_social_login_prefers_exact_email_when_case_duplicates_exist(admins_only, user_factory):
    # Arrange
    user_factory(email="Admin@ukma.edu.ua")
    exact = user_factory(email="admin@ukma.edu.ua", is_staff=True)
    sociallogin = _social_login(user_factory.build(email="admin@ukma.edu.ua"))

    # Act
    _pre_social_login(sociallogin)

    # Assert
    assert sociallogin.connect.call_args.args[1] == exact


@pytest.mark.django_db
@pytest.mark.integration
def test_pre_social_login_accepts_new_account_when_email_is_allowed(admins_only, user_factory):
    sociallogin = _social_login(user_factory.build(email=E2E_EMAIL))

    _pre_social_login(sociallogin)

    sociallogin.connect.assert_not_called()


@pytest.mark.parametrize("limited", [True, False])
def test_is_open_for_signup_closes_password_signup(settings, limited: bool):
    settings.ADMINS_ONLY_ACCESS = limited

    assert not MicrosoftAccountAdapter().is_open_for_signup(MagicMock())


def test_is_open_for_signup_allows_microsoft_signup_when_not_limited(settings, user_factory):
    settings.ADMINS_ONLY_ACCESS = False
    sociallogin = _social_login(user_factory.build())

    assert MicrosoftSocialAccountAdapter().is_open_for_signup(MagicMock(), sociallogin)


@pytest.mark.django_db
@pytest.mark.integration
def test_account_signup_creates_no_account(client, student_factory):
    # Arrange
    student = student_factory(email="student@ukma.edu.ua", user=None)

    # Act
    client.post(
        reverse("account_signup"),
        {
            "email": student.email,
            "username": "password-signup",
            "password1": PASSWORD,
            "password2": PASSWORD,
        },
    )

    # Assert
    student.refresh_from_db()
    assert student.user is None
    assert not User.objects.exists()
    assert "_auth_user_id" not in client.session


@pytest.mark.parametrize(("email", "expected"), [(E2E_EMAIL, True), ("a@ukma.edu.ua", False)])
def test_is_open_for_signup_rechecks_pending_microsoft_signup_when_limited(
    admins_only, user_factory, email: str, expected: bool
):
    sociallogin = _social_login(user_factory.build(email=email))

    assert MicrosoftSocialAccountAdapter().is_open_for_signup(MagicMock(), sociallogin) is expected


@pytest.mark.django_db
@pytest.mark.integration
def test_middleware_ends_session_when_user_loses_access(api_client, user_factory, settings):
    # Arrange
    settings.ADMINS_ONLY_ACCESS = False
    api_client.force_login(user_factory())
    assert api_client.get(reverse("session")).status_code == 200
    settings.ADMINS_ONLY_ACCESS = True

    # Act
    response = api_client.get(reverse("session"))

    # Assert
    assert response.status_code == 401
    assert "_auth_user_id" not in api_client.session


def test_middleware_leaves_user_unloaded_when_not_limited(settings):
    # Arrange
    settings.ADMINS_ONLY_ACCESS = False
    load_user = MagicMock()
    request = SimpleNamespace(user=SimpleLazyObject(load_user))

    # Act
    SiteAccessMiddleware(MagicMock())(request)

    # Assert
    load_user.assert_not_called()


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(("is_staff", "expected_status"), [(False, 401), (True, 200)])
def test_login_admits_only_admins_when_limited(
    admins_only, api_client, make_password_user, is_staff: bool, expected_status: int
):
    user = make_password_user(is_staff=is_staff)

    response = api_client.post(reverse("login"), {"username": user.username, "password": PASSWORD})

    assert response.status_code == expected_status


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize("is_staff", [False, True])
def test_account_login_signs_in_only_admins_when_limited(
    admins_only, client, make_password_user, is_staff: bool
):
    # Arrange
    user = make_password_user(is_staff=is_staff)

    # Act
    response = client.post(reverse("account_login"), {"login": user.username, "password": PASSWORD})

    # Assert
    assert response.status_code == 302
    assert (response.url == REFUSAL_URL) is not is_staff
    assert ("_auth_user_id" in client.session) is is_staff
