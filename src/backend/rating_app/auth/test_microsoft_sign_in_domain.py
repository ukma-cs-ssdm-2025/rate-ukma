import runpy
from http import HTTPStatus
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from django.contrib.auth import get_user
from django.urls import reverse

import pytest
import requests

from rateukma.settings import _base

HOME_URL = "/signed-in"
REFUSAL_URL = "/login/failed"


def _json_response(body: dict) -> requests.Response:
    response = requests.Response()
    response.status_code = HTTPStatus.OK
    response.headers["content-type"] = "application/json"
    response.json = lambda **_: body
    return response


@pytest.fixture
def microsoft_urls() -> list[str]:
    """The Microsoft URLs a sign-in used, in order: authorize, token, profile."""
    return []


@pytest.fixture
def sign_in(client, settings, microsoft_urls):
    """Sign in through the OAuth callback as the Microsoft account with this address."""
    settings.LOGIN_REDIRECT_URL = HOME_URL
    settings.LOGIN_ERROR_URL = REFUSAL_URL
    settings.ADMINS_ONLY_ACCESS = False

    def _sign_in(email: str):
        def microsoft(session, method, url, **kwargs):
            microsoft_urls.append(url)
            if url.endswith("/token"):
                return _json_response({"access_token": "token", "token_type": "Bearer"})
            return _json_response({"id": "microsoft-id", "mail": email})

        login = client.get(reverse("microsoft_login"))
        microsoft_urls.append(login.url)
        state = parse_qs(urlsplit(login.url).query)["state"][0]
        with patch("requests.Session.request", autospec=True, side_effect=microsoft):
            return client.get(reverse("microsoft_callback"), {"code": "oauth-code", "state": state})

    return _sign_in


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(
    "email",
    [
        pytest.param("student@ukma.edu.ua", id="allowed"),
        pytest.param("Student@UKMA.edu.UA", id="mixed-case"),
        pytest.param('"student@example.com"@ukma.edu.ua', id="two-at-signs"),
    ],
)
def test_microsoft_sign_in_accepts_account_when_domain_is_allowed(client, sign_in, email: str):
    response = sign_in(email)

    assert response.url == HOME_URL
    assert get_user(client).email == email.lower()


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(
    "email",
    [
        pytest.param("student@notukma.edu.ua", id="look-alike"),
        pytest.param("student@mail.ukma.edu.ua", id="subdomain"),
        pytest.param('"student@ukma.edu.ua"@example.com', id="two-at-signs"),
    ],
)
def test_microsoft_sign_in_refuses_account_when_domain_is_not_allowed(
    client, sign_in, django_user_model, email: str
):
    response = sign_in(email)

    assert response.url == REFUSAL_URL
    assert not get_user(client).is_authenticated
    assert not django_user_model.objects.exists()


@pytest.mark.django_db
@pytest.mark.integration
def test_microsoft_sign_in_uses_tenant_from_environment(
    sign_in, microsoft_urls, monkeypatch, settings
):
    monkeypatch.setenv("MICROSOFT_TENANT_ID", "university-tenant")
    fresh_settings = runpy.run_path(_base.__file__)
    settings.SOCIALACCOUNT_PROVIDERS = fresh_settings["SOCIALACCOUNT_PROVIDERS"]

    response = sign_in("student@ukma.edu.ua")

    assert response.url == HOME_URL
    authorize_url, token_url, *_ = microsoft_urls
    tenant_url = "https://login.microsoftonline.com/university-tenant/oauth2/v2.0"
    assert authorize_url.startswith(f"{tenant_url}/authorize?")
    assert token_url == f"{tenant_url}/token"
