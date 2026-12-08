from datetime import timedelta

from django.urls import reverse
from django.utils import timezone

import pytest


@pytest.fixture
def feed_url():
    return reverse("feed-list")


def _at(**offset):
    return timezone.now() - timedelta(**offset)


def test_requires_authentication(api_client, feed_url):
    assert api_client.get(feed_url).status_code in (401, 403)


@pytest.mark.django_db
@pytest.mark.integration
class TestPinning:
    def test_pinned_posts_lead_the_first_page(self, token_client, feed_url, feed_post_factory):
        feed_post_factory(published_at=_at(hours=1))
        pinned = feed_post_factory(pinned=True, published_at=_at(days=30))

        items = token_client.get(feed_url).json()["items"]

        assert items[0]["id"] == str(pinned.id)
        assert items[0]["pinned"] is True


@pytest.mark.django_db
@pytest.mark.integration
class TestPagination:
    def test_walks_to_exhaustion_without_duplicates_or_gaps(
        self, token_client, feed_url, rating_factory, feed_post_factory
    ):
        expected = {str(rating_factory(comment=f"Відгук {i}").id) for i in range(4)}
        expected |= {str(feed_post_factory(published_at=_at(hours=i + 1)).id) for i in range(3)}

        seen = []
        cursor = None
        while True:
            params = {"limit": 2}
            if cursor:
                params["cursor"] = cursor
            body = token_client.get(feed_url, params).json()
            seen.extend(item["id"] for item in body["items"])
            cursor = body["next_cursor"]
            if cursor is None:
                break

        assert len(seen) == len(set(seen))
        assert set(seen) == expected

    def test_rejects_a_malformed_cursor(self, token_client, feed_url):
        assert token_client.get(feed_url, {"cursor": "not-a-cursor"}).status_code == 400

    def test_rejects_an_out_of_range_limit(self, token_client, feed_url):
        assert token_client.get(feed_url, {"limit": 0}).status_code == 400


@pytest.mark.django_db
@pytest.mark.integration
def test_comment_items_carry_the_review_and_course_they_belong_to(
    token_client,
    feed_url,
    course_factory,
    rating_factory,
    course_offering_factory,
    comment_factory,
):
    course = course_factory(title="Алгоритми")
    offering = course_offering_factory(course=course)
    rating = rating_factory(comment="Складно", course_offering=offering)
    comment = comment_factory(rating=rating, content="Погоджуюсь, але варто")

    items = token_client.get(feed_url).json()["items"]
    [item] = [i for i in items if i["kind"] == "comment"]

    assert item["id"] == str(comment.id)
    assert item["rating_id"] == str(rating.id)
    assert item["course_id"] == str(course.id)
    assert item["course_title"] == "Алгоритми"
    assert item["content"] == "Погоджуюсь, але варто"
    assert item["occurred_at"] is not None
