from django.contrib.contenttypes.models import ContentType

import pytest

from rating_app.ioc_container.services import (
    feed_update_service,
)
from rating_app.models import FeedEvent
from rating_app.models.choices import FeedEventType


def _event_for(source) -> FeedEvent:
    return FeedEvent.objects.get(
        content_type=ContentType.objects.get_for_model(source), object_id=source.pk
    )


@pytest.mark.django_db
@pytest.mark.integration
class TestRebuild:
    def test_indexes_rows_that_bypassed_the_service(self, rating_factory, feed_post_factory):
        """`Rating.objects.create` and bulk loads never reach the observers."""
        rating = rating_factory(comment="Не проіндексовано")
        post = feed_post_factory(pinned=True)
        FeedEvent.objects.all().delete()  # what a bypassing write leaves behind

        count = feed_update_service().rebuild()

        assert count == 2
        assert _event_for(rating).is_visible is True
        assert _event_for(post).pinned is True

    def test_includes_comments(self, comment_factory):
        comment = comment_factory()
        FeedEvent.objects.all().delete()

        feed_update_service().rebuild()

        assert _event_for(comment).event_type == FeedEventType.COMMENT_PUBLISHED

    def test_applies_the_same_visibility_rule_as_sync(self, rating_factory):
        rating_factory(comment="")
        FeedEvent.objects.all().delete()

        feed_update_service().rebuild()

        assert FeedEvent.objects.get().is_visible is False
