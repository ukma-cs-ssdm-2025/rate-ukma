from django.db import DatabaseError
from django.urls import reverse
from rest_framework import status

import pytest

from rating_app.models import SignIn


def _sign_in(api_client, user):
    return api_client.post(
        reverse("login"), {"username": user.username, "password": "test-password"}
    )


@pytest.mark.django_db
@pytest.mark.integration
def test_sign_in_succeeds_when_recording_fails(api_client, user_factory, monkeypatch):
    user = user_factory()

    def _fail(**kwargs):
        raise DatabaseError("simulated write failure")

    monkeypatch.setattr(SignIn.objects, "create", _fail)

    response = _sign_in(api_client, user)

    assert response.status_code == status.HTTP_200_OK
    assert api_client.session["_auth_user_id"] == str(user.pk)
    assert not SignIn.objects.exists()


@pytest.mark.django_db
@pytest.mark.integration
def test_sign_in_links_an_account_that_missed_its_student_at_signup(
    api_client, user_factory, student_factory
):
    user = user_factory(email="o.shevchenko@ukma.edu.ua", first_name="Олена")
    student = student_factory(email="O.Shevchenko@ukma.edu.ua", first_name="Олена")

    response = _sign_in(api_client, user)

    assert response.status_code == status.HTTP_200_OK
    student.refresh_from_db()
    assert student.user_id == user.pk


@pytest.mark.django_db
@pytest.mark.integration
def test_sign_in_leaves_a_student_whose_first_name_the_account_lacks(
    api_client, user_factory, student_factory
):
    user = user_factory(email="o.shevchenko@ukma.edu.ua", first_name="Олена")
    student = student_factory(email="o.shevchenko@ukma.edu.ua", first_name="Ірина")

    _sign_in(api_client, user)

    student.refresh_from_db()
    assert student.user_id is None
