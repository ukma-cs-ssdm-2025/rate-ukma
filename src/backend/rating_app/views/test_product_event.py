import datetime

from django.urls import reverse

import pytest
from freezegun import freeze_time

from rating_app.models import ProductEvent
from rating_app.models.choices import ProductEventName, RatingFormSource

RECORDED_AT = datetime.datetime(2026, 11, 3, 10, 0, tzinfo=datetime.UTC)
EVENT_FIELDS = ("user_id", "name", "page", "course_id", "source", "created_at")


@pytest.mark.django_db
@pytest.mark.integration
@freeze_time(RECORDED_AT)
def test_create_records_page_view_for_request_user_when_body_valid(token_client):
    response = token_client.post(
        reverse("product-event-create"),
        data={"name": ProductEventName.PAGE_VIEW, "page": "/my-ratings"},
        format="json",
    )

    assert response.status_code == 204
    assert list(ProductEvent.objects.values_list(*EVENT_FIELDS)) == [
        (token_client.user.id, ProductEventName.PAGE_VIEW, "/my-ratings", None, None, RECORDED_AT)
    ]


@pytest.mark.django_db
@pytest.mark.integration
@freeze_time(RECORDED_AT)
def test_create_records_rating_form_open_with_course_and_source_when_body_valid(
    token_client, course_factory
):
    course = course_factory()

    response = token_client.post(
        reverse("product-event-create"),
        data={
            "name": ProductEventName.RATING_FORM_OPENED,
            "page": "/courses/$courseId",
            "course": str(course.id),
            "source": RatingFormSource.COURSE_PAGE,
        },
        format="json",
    )

    assert response.status_code == 204
    assert list(ProductEvent.objects.values_list(*EVENT_FIELDS)) == [
        (
            token_client.user.id,
            ProductEventName.RATING_FORM_OPENED,
            "/courses/$courseId",
            course.id,
            RatingFormSource.COURSE_PAGE,
            RECORDED_AT,
        )
    ]


@pytest.mark.django_db
@pytest.mark.integration
def test_create_rejects_unauthenticated_when_no_credentials(api_client):
    response = api_client.post(
        reverse("product-event-create"),
        data={"name": ProductEventName.PAGE_VIEW, "page": "/"},
        format="json",
    )

    assert response.status_code == 403
    assert not ProductEvent.objects.exists()


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({"name": "review_saved", "page": "/"}, "name"),
        ({"name": ProductEventName.RATING_FORM_OPENED, "page": "/", "source": "feed"}, "source"),
        (
            {
                "name": ProductEventName.PAGE_VIEW,
                "page": "/courses/$courseId",
                "course": "00000000-0000-0000-0000-000000000000",
            },
            "course",
        ),
        (
            {"name": ProductEventName.PAGE_VIEW, "page": "/courses/$courseId", "course": "abc"},
            "course",
        ),
    ],
    ids=["unknown_name", "unknown_source", "missing_course", "malformed_course"],
)
def test_create_rejects_field_when_value_not_allowed(token_client, body, field):
    response = token_client.post(reverse("product-event-create"), data=body, format="json")

    assert response.status_code == 400
    assert field in response.json()["fields"]
    assert not ProductEvent.objects.exists()


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.parametrize(
    "name", [ProductEventName.RATING_FORM_OPENED, ProductEventName.RATING_EDIT_OPENED]
)
def test_create_rejects_rating_form_open_when_source_missing(token_client, name):
    response = token_client.post(
        reverse("product-event-create"),
        data={"name": name, "page": "/courses/$courseId"},
        format="json",
    )

    assert response.status_code == 400
    assert "source" in response.json()["fields"]
    assert not ProductEvent.objects.exists()
