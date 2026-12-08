import base64
from datetime import UTC, datetime
from uuid import uuid4

import pytest

from rating_app.exception.feed_exceptions import InvalidCursorError
from rating_app.pagination.cursor import FeedCursor


class TestEncodeDecodeCursor:
    def test_token_is_url_safe_and_unpadded(self):
        token = FeedCursor(datetime(2026, 9, 1, tzinfo=UTC), uuid4()).encode()

        assert "=" not in token
        assert "+" not in token
        assert "/" not in token

    def test_naive_datetime_decodes_as_utc(self):
        token = FeedCursor(datetime(2026, 9, 1, 12, 0), uuid4()).encode()  # noqa: DTZ001

        assert FeedCursor.decode(token).occurred_at.tzinfo is not None


class TestDecodeCursorRejectsMalformed:
    @pytest.mark.parametrize(
        "token",
        [
            "",
            "not-base64!!",
            "!!!!",
        ],
        ids=["empty", "invalid_chars", "undecodable"],
    )
    def test_rejects_undecodable_token(self, token):
        with pytest.raises(InvalidCursorError):
            FeedCursor.decode(token)

    def test_rejects_bad_timestamp(self):
        with pytest.raises(InvalidCursorError):
            FeedCursor.decode(_token_for(f"not-a-date|{uuid4()}"))

    def test_rejects_bad_uuid(self):
        with pytest.raises(InvalidCursorError):
            FeedCursor.decode(_token_for("2026-09-01T12:00:00+00:00|not-a-uuid"))


def _token_for(payload: str) -> str:
    return base64.urlsafe_b64encode(payload.encode()).decode().rstrip("=")
