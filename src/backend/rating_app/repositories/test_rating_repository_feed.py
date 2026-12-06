import pytest

from rating_app.repositories.to_domain_mappers import FeedReviewMapper


@pytest.fixture
def repo():
    from rating_app.ioc_container.repositories import rating_repository

    return rating_repository()


def test_ioc_injects_the_feed_mapper(repo):
    assert isinstance(repo.feed_mapper, FeedReviewMapper)
