from __future__ import annotations

import io
from datetime import timedelta

from django.core.management import call_command
from django.utils import timezone

import pytest

from rating_app.models import SyncRun, SyncRunStatus, SyncSource


@pytest.fixture
def run_catalog_sync():
    def run(*args: str) -> str:
        out = io.StringIO()
        call_command("catalog_sync", *args, stdout=out)
        return out.getvalue()

    return run


@pytest.fixture
def admin(user_factory):
    return user_factory(username="admin-test", is_superuser=True)


@pytest.fixture
def make_catalog_run(sync_run_factory):
    def make(*, age_hours: int = 1):
        run = sync_run_factory(
            source=SyncSource.CATALOG,
            status=SyncRunStatus.SUCCEEDED,
            finished_at=timezone.now() - timedelta(hours=age_hours),
        )
        # `started_at` is auto_now_add, so the factory cannot set it.
        SyncRun.objects.filter(pk=run.pk).update(
            started_at=timezone.now() - timedelta(hours=age_hours, minutes=4)
        )
        run.refresh_from_db()
        return run

    return make
