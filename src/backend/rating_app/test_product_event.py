import pytest

from rating_app.models import ProductEvent


@pytest.mark.django_db
@pytest.mark.integration
def test_product_event_rows_go_when_user_is_deleted(product_event_factory):
    event = product_event_factory()

    event.user.delete()

    assert not ProductEvent.objects.exists()


@pytest.mark.django_db
@pytest.mark.integration
def test_product_event_keeps_row_without_course_when_course_is_deleted(
    product_event_factory, course_factory
):
    course = course_factory()
    event = product_event_factory(page="/courses/$courseId", course=course)

    course.delete()

    event.refresh_from_db()
    assert event.course is None
