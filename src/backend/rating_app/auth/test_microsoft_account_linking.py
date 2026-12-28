from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
import requests

from rating_app.auth.microsoft_account_adapters import MicrosoftSocialAccountAdapter
from rating_app.models import Student


def _make_social_login(email: str | None) -> MagicMock:
    login = MagicMock()
    login.user = SimpleNamespace(email=email)
    login.connect = MagicMock()
    return login


@pytest.fixture
def adapter() -> MicrosoftSocialAccountAdapter:
    return MicrosoftSocialAccountAdapter()


@pytest.fixture
def http_request() -> MagicMock:
    return MagicMock()


@pytest.mark.django_db
@pytest.mark.integration
@patch("requests.Session.request", side_effect=requests.ConnectionError)
def test_oauth_existing_user_reconnects_to_account(
    photo_download: MagicMock,
    adapter: MicrosoftSocialAccountAdapter,
    http_request: MagicMock,
    user_factory,
    student_factory,
):
    email = "returning@ukma.edu.ua"
    user = user_factory(email=email)
    student_factory(email=email, user=user)
    sociallogin = _make_social_login(email)

    with patch(
        "rating_app.auth.microsoft_account_adapters.DefaultSocialAccountAdapter.pre_social_login",
        autospec=True,
        return_value="ok",
    ) as mock_super:
        result = adapter.pre_social_login(http_request, sociallogin)

    photo_download.assert_called_once()
    sociallogin.connect.assert_called_once_with(http_request, user)
    assert result == "ok"
    mock_super.assert_called_once_with(adapter, http_request, sociallogin)


@pytest.mark.django_db
@pytest.mark.integration
def test_oauth_save_user_respects_commit_flag(
    adapter: MicrosoftSocialAccountAdapter,
    http_request: MagicMock,
    user_factory,
    student_factory,
):
    email = "commit-flag@ukma.edu.ua"
    student = student_factory(email=email, user=None)
    sociallogin = _make_social_login(email)

    with patch(
        "rating_app.auth.microsoft_account_adapters.DefaultSocialAccountAdapter.save_user",
        autospec=False,
        side_effect=lambda request, social_login, **kwargs: user_factory(
            email=social_login.user.email
        ),
    ):
        user = adapter.save_user(http_request, sociallogin, commit=False)

    student.refresh_from_db()
    assert user.email == email
    assert student.user is None


@pytest.mark.django_db
@pytest.mark.integration
def test_oauth_links_newest_student_when_email_is_reused(
    adapter: MicrosoftSocialAccountAdapter,
    http_request: MagicMock,
    user_factory,
    student_factory,
):
    email = "duplicate@ukma.edu.ua"
    student_factory(email=email, user=None, program_start_academic_year_start=2020)
    newest = student_factory(email=email, user=None, program_start_academic_year_start=2026)
    sociallogin = _make_social_login(email)

    with patch(
        "rating_app.auth.microsoft_account_adapters.DefaultSocialAccountAdapter.save_user",
        autospec=True,
        side_effect=lambda self, request, social_login, **kwargs: user_factory(
            email=social_login.user.email
        ),
    ):
        user = adapter.save_user(http_request, sociallogin)

    assert user.email == email
    assert Student.objects.get(user=user).id == newest.id


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(
    ("account_first_name", "account_last_name", "linked_first_name"),
    [
        ("Остап", "Коваль", "Остап"),
        ("Коваль", "Остап", "Остап"),
        ("Олеся", "Коваль", None),
    ],
)
def test_oauth_links_student_whose_first_name_the_account_carries(
    adapter: MicrosoftSocialAccountAdapter,
    http_request: MagicMock,
    user_factory,
    student_factory,
    account_first_name: str,
    account_last_name: str,
    linked_first_name: str | None,
):
    email = "o.koval@ukma.edu.ua"
    student_factory(
        email=email, user=None, first_name="Остап", program_start_academic_year_start=2019
    )
    student_factory(
        email=email, user=None, first_name="Оксана", program_start_academic_year_start=2026
    )
    sociallogin = _make_social_login(email)

    with patch(
        "rating_app.auth.microsoft_account_adapters.DefaultSocialAccountAdapter.save_user",
        autospec=True,
        side_effect=lambda self, request, social_login, **kwargs: user_factory(
            email=social_login.user.email,
            first_name=account_first_name,
            last_name=account_last_name,
        ),
    ):
        user = adapter.save_user(http_request, sociallogin)

    linked = Student.objects.filter(user=user).first()
    assert (linked.first_name if linked else None) == linked_first_name
