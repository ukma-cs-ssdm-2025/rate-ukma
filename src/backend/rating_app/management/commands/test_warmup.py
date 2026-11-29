from django.contrib.auth.models import User
from django.core.management import call_command
from django.urls import reverse

import pytest

PREVIOUS_PASSWORD = "previous-password"


@pytest.mark.django_db
@pytest.mark.integration
def test_warmup_removes_password_when_account_has_one(
    settings, api_client, user_factory, speciality_factory
):
    # Arrange
    settings.ADMINS_ONLY_ACCESS = False
    speciality_factory()
    account = user_factory(username="test_profiler")
    account.set_password(PREVIOUS_PASSWORD)
    account.save()

    # Act
    call_command("warmup")

    # Assert
    assert not User.objects.get(pk=account.pk).has_usable_password()
    response = api_client.post(
        reverse("login"), {"username": account.username, "password": PREVIOUS_PASSWORD}
    )
    assert response.status_code == 401


@pytest.mark.django_db
@pytest.mark.integration
def test_warmup_requests_are_authorised_when_access_is_limited(
    settings, speciality_factory, capsys
):
    # Arrange
    settings.ADMINS_ONLY_ACCESS = True
    settings.ADMINS_ONLY_ALLOWED_EMAILS = []
    speciality_factory()

    # Act
    call_command("warmup")

    # Assert
    assert "status 403" not in capsys.readouterr().err
