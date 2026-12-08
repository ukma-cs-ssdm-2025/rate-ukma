from datetime import UTC, datetime
from unittest.mock import MagicMock

import pytest

from rating_app.services.notification_service import (
    DEFAULT_NOTIFICATION_PAGE_SIZE,
    NotificationService,
)


class TestNotificationService:
    @pytest.fixture
    def notification_repository(self):
        return MagicMock()

    @pytest.fixture
    def cursor_repository(self):
        return MagicMock()

    @pytest.fixture
    def service(self, notification_repository, cursor_repository):
        return NotificationService(
            notification_repository=notification_repository,
            cursor_repository=cursor_repository,
        )

    def test_get_notifications_uses_cursor_value(
        self, service, notification_repository, cursor_repository
    ):
        user_id = 1
        cursor_time = datetime(2024, 1, 1, tzinfo=UTC)
        cursor_repository.get_cursor_value.return_value = cursor_time
        notification_repository.get_grouped_for_user.return_value = []

        service.get_notifications_for_user(user_id)

        cursor_repository.get_cursor_value.assert_called_once_with(user_id)
        notification_repository.get_grouped_for_user.assert_called_once_with(
            user_id=user_id,
            cursor_value=cursor_time,
            limit=DEFAULT_NOTIFICATION_PAGE_SIZE,
            offset=0,
        )
