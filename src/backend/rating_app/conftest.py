from django.utils import timezone

import pytest

from rating_app.models import SyncChangeGroup, SyncRunStatus, SyncSource
from rating_app.sync import apply, revert
from rating_app.tests.advisory_locks import lock_free

OLD_TITLE = "Тестова дисципліна А"
NEW_TITLE = "Тестова дисципліна Б"  # the test modules repeat both titles


@pytest.fixture
def free_sync_lock(monkeypatch):
    """The tests run on SQLite, which has no advisory locks."""
    monkeypatch.setattr(apply, "advisory_lock", lock_free)
    monkeypatch.setattr(revert, "advisory_lock", lock_free)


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


@pytest.fixture
def make_teacher_link(sync_change_factory):
    """A `teacher_link_added` for one offering, as the nightly read records it."""

    def make(run, offering, email: str, *, before=None, requires_teacher: bool = True):
        return sync_change_factory(
            run=run,
            source=SyncSource.TEACHERS,
            group=SyncChangeGroup.CHANGE,
            kind="teacher_link_added",
            key=f"offering:{offering.pk}|teacher:{email}",
            target_id=str(offering.pk),
            before=before or {"links": []},
            after={"teacher_email": email, "role": "LECTURE_INSTRUCTOR"},
            requires=[{"kind": "teacher_created", "key": email}] if requires_teacher else [],
        )

    return make
