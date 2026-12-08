from datetime import timedelta

from django.utils import timezone

import pytest

from rating_app.ioc_container.repositories import feed_event_repository


@pytest.fixture
def repo():
    return feed_event_repository()


def _at(**offset):
    return timezone.now() - timedelta(**offset)


@pytest.mark.django_db
@pytest.mark.integration
class TestGetPage:
    def test_excludes_pinned_invisible_and_future_entries(
        self, repo, feed_post_factory, rating_factory
    ):
        visible = feed_post_factory(published_at=_at(hours=1))
        feed_post_factory(pinned=True, published_at=_at(hours=2))
        feed_post_factory(is_active=False, published_at=_at(hours=3))
        feed_post_factory(published_at=timezone.now() + timedelta(days=1))
        rating_factory(comment="")

        assert [row.object_id for row in repo.get_page(cursor=None, limit=10)] == [visible.id]

    def test_returns_one_row_beyond_limit_as_lookahead(self, repo, feed_post_factory):
        for hours in range(5):
            feed_post_factory(published_at=_at(hours=hours + 1))

        assert len(repo.get_page(cursor=None, limit=2)) == 3


@pytest.mark.django_db
@pytest.mark.integration
class TestGetNextFutureOccurrence:
    def test_earliest_visible_future_entry(self, repo, feed_post_factory):
        feed_post_factory(published_at=timezone.now() + timedelta(days=2))
        soonest = feed_post_factory(published_at=timezone.now() + timedelta(days=1))
        feed_post_factory(is_active=False, published_at=timezone.now() + timedelta(hours=1))

        assert repo.get_next_future_occurrence() == soonest.published_at

    def test_none_when_nothing_is_scheduled(self, repo, feed_post_factory):
        feed_post_factory(published_at=_at(hours=1))

        assert repo.get_next_future_occurrence() is None
