from django.urls import reverse

import pytest
from allauth.account.models import EmailAddress

OWN_EMAIL = "own.address@ukma.edu.ua"
OTHER_EMAIL = "other.address@ukma.edu.ua"


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize("action", ["action_add", "action_primary"])
def test_account_email_keeps_address_when_user_posts_change(client, user_factory, action: str):
    # Arrange
    user = user_factory(email=OWN_EMAIL)
    client.force_login(user)

    # Act
    response = client.post(reverse("account_email"), {action: "", "email": OTHER_EMAIL})

    # Assert
    user.refresh_from_db()
    assert response.status_code == 404
    assert user.email == OWN_EMAIL
    assert not EmailAddress.objects.filter(email=OTHER_EMAIL).exists()


@pytest.mark.django_db
@pytest.mark.integration
def test_account_email_is_not_found_when_user_opens_it(client, user_factory):
    client.force_login(user_factory())

    response = client.get(reverse("account_email"))

    assert response.status_code == 404
