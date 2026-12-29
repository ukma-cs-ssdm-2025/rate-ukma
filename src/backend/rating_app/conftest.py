from contextlib import contextmanager

from django.utils import timezone

import pytest

from rating_app.models import SyncChangeGroup, SyncRunStatus, SyncSource
from rating_app.sync import apply, revert

OLD_TITLE = "Тестова дисципліна А"
NEW_TITLE = "Тестова дисципліна Б"  # the test modules repeat both titles


@contextmanager
def _lock_free(_key: int):
    yield True


@pytest.fixture
def free_sync_lock(monkeypatch):
    """The tests run on SQLite, which has no advisory locks."""
    monkeypatch.setattr(apply, "advisory_lock", _lock_free)
    monkeypatch.setattr(revert, "advisory_lock", _lock_free)


@pytest.fixture
def superuser_client(token_client):
    token_client.user.is_superuser = True
    token_client.user.save()
    return token_client


@pytest.fixture
def catalog_run(sync_run_factory):
    return sync_run_factory(
        source=SyncSource.CATALOG,
        status=SyncRunStatus.SUCCEEDED,
        finished_at=timezone.now(),
    )


@pytest.fixture
def make_title_change(sync_change_factory, course_factory):
    """A `change_course` that renames one course, as the nightly read records it."""

    def make(run, *, ratings: int = 0):
        course = course_factory(title=OLD_TITLE)
        change = sync_change_factory(
            run=run,
            source=SyncSource.CATALOG,
            group=SyncChangeGroup.CHANGE,
            kind="change_course",
            key=str(course.pk),
            target_id=str(course.pk),
            before={"title": OLD_TITLE},
            after={"title": NEW_TITLE},
            ratings=ratings,
        )
        return course, change

    return make
