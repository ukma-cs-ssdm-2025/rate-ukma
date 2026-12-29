from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse

import pytest

from rating_app.models import PromoBanner

PROMO_BANNER_URL = reverse("promo-banner-list")


@pytest.fixture
def banner_payload():
    return {
        "title": "KMA Events",
        "description": "Єдиний потік подій",
        "href": "https://kmaevents.com/",
        "cta_label": "Відкрити",
    }


@pytest.mark.django_db
@pytest.mark.integration
def test_returns_null_when_no_active_banner(api_client, banner_payload, promo_banner_factory):
    promo_banner_factory(is_active=False, **banner_payload)

    response = api_client.get(reverse("promo-banner-list"))

    assert response.status_code == 200
    assert response.json()["banner"] is None


@pytest.mark.django_db
@pytest.mark.integration
def test_activating_a_banner_deactivates_the_previous_one(
    api_client,
    banner_payload,
    promo_banner_factory,
):
    older = promo_banner_factory(is_active=True, **{**banner_payload, "title": "Older"})
    newer = promo_banner_factory(is_active=True, **{**banner_payload, "title": "Newer"})

    older.refresh_from_db()
    assert older.is_active is False
    assert PromoBanner.objects.filter(is_active=True).count() == 1

    response = api_client.get(reverse("promo-banner-list"))
    assert response.json()["banner"]["id"] == str(newer.id)


@pytest.mark.django_db
@pytest.mark.integration
def test_logo_url_is_absolute(api_client, banner_payload, settings, tmp_path, promo_banner_factory):
    # The SPA runs on a different origin in dev, so a root-relative "/media/..."
    # would resolve against the frontend and 404 instead of loading the image.
    settings.MEDIA_ROOT = tmp_path
    promo_banner_factory(
        is_active=True,
        logo=SimpleUploadedFile("logo.svg", b"<svg xmlns='http://www.w3.org/2000/svg'/>"),
        **banner_payload,
    )

    response = api_client.get(reverse("promo-banner-list"))

    logo_url = response.json()["banner"]["logo_url"]
    assert logo_url.startswith("http://")
    assert "/media/promo/" in logo_url
