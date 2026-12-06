from datetime import timedelta

from django.utils import timezone

import pytest

from rating_app.ioc_container.services import feed_service


@pytest.fixture
def service():
    return feed_service()


@pytest.fixture
def make_post(django_capture_on_commit_callbacks, feed_post_factory):
    def _create(**kwargs):
        with django_capture_on_commit_callbacks(execute=True):
            return feed_post_factory(**kwargs)

    return _create


def _ids(page):
    return [str(item.id) for item in page.items]


@pytest.mark.django_db
@pytest.mark.integration
def test_scheduled_post_appears_once_its_publication_time_passes(service, monkeypatch, make_post):
    now = timezone.now()
    post = make_post(published_at=now + timedelta(minutes=10))

    # Cached while the post is still in the future.
    assert str(post.id) not in _ids(service.get_feed_page(cursor=None, limit=10))

    monkeypatch.setattr(timezone, "now", lambda: now + timedelta(minutes=11))

    assert str(post.id) in _ids(service.get_feed_page(cursor=None, limit=10))


@pytest.mark.django_db
@pytest.mark.integration
def test_new_post_invalidates_the_cached_page(service, make_post):
    service.get_feed_page(cursor=None, limit=10)

    post = make_post(published_at=timezone.now() - timedelta(minutes=1))

    assert str(post.id) in _ids(service.get_feed_page(cursor=None, limit=10))


@pytest.mark.django_db
@pytest.mark.integration
def test_a_cache_hit_costs_no_database_query(service, django_assert_num_queries, rating_factory):
    rating_factory(comment="Корисний курс")
    service.get_feed_page(cursor=None, limit=10)

    with django_assert_num_queries(0):
        service.get_feed_page(cursor=None, limit=10)


@pytest.mark.django_db
@pytest.mark.integration
def test_a_page_costs_one_index_query_plus_one_per_kind(
    service, django_assert_num_queries, rating_factory, feed_post_factory
):
    for i in range(4):
        rating_factory(comment=f"Відгук {i}")
        feed_post_factory(published_at=timezone.now() - timedelta(hours=i + 1))

    # first page holds 4 reviews + 2 posts: keyset + pinned prefix + one fetch per kind
    with django_assert_num_queries(4):
        first = service.get_feed_page(cursor=None, limit=6)

    # second page holds the 2 remaining posts: keyset + posts only, no pinned prefix
    with django_assert_num_queries(2):
        second = service.get_feed_page(cursor=first.next_cursor, limit=6)

    assert len(first.items) == 6
    assert len(second.items) == 2
