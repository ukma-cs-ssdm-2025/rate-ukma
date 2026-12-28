"""Read UKMA Data's enrollments and record one run of proposals (ADR-0027).

Like the catalog run, every year's list is read from change number 0, and the
run only drafts: it writes `SyncRun` and `SyncChange` rows, never enrollments.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Protocol

from rating_app.application_schemas import ukma_data_api as ud
from rating_app.application_schemas.ukma_data_params import (
    UKMA_DATA_MAX_PAGE_SIZE,
    UkmaDataPageParams,
    UkmaDataStatus,
)
from rating_app.models.sync import SyncRun
from rating_app.repositories.instructor_repository import current_academic_year_start
from rating_app.sync.catalog.runner import read_list
from rating_app.sync.enrollments.proposals import (
    NOT_HELD_OFFERING,
    latest_rows,
    propose_enrollment_changes,
)
from rating_app.sync.enrollments.snapshot import load_enrollment_snapshot
from rating_app.sync.errors import StalledReadError
from rating_app.sync.runs import finish_run

# A run that would drop more than this share of the attended enrollments it
# compares is refused: САЗ does not empty a fifth of its lists overnight.
MAX_DROP_SHARE = 0.2


class EnrollmentReader(Protocol):
    def list_offerings(self, params: UkmaDataPageParams) -> ud.OfferingPage: ...

    def list_enrollments(self, params: UkmaDataPageParams, *, year: int) -> ud.EnrollmentPage: ...

    def get_status(self) -> UkmaDataStatus: ...


class EnrollmentDataChangedError(RuntimeError):
    """UKMA Data finished a crawl while this run was reading it."""


class MassDropError(RuntimeError):
    def __init__(self, dropped: int, attended: int) -> None:
        super().__init__(f"mass_drop:{dropped}/{attended}")
        self.dropped = dropped
        self.attended = attended


def record_enrollments_run(run: SyncRun, reader: EnrollmentReader) -> SyncRun:
    academic_year = current_academic_year_start()
    before = reader.get_status().data_updated_at
    rows: list[ud.Enrollment] = []
    cursors: dict[int, int] = {}
    for year in (academic_year, academic_year + 1):
        year_rows = read_year(reader, year)
        rows.extend(year_rows)
        cursors[year] = max((row.change_no for row in year_rows), default=0)
    offerings = read_list(reader.list_offerings)
    offerings_cursor = max((row.change_no for row in offerings.values()), default=0)
    # UKMA Data numbers each list batch after every earlier one is visible, so a
    # read to the end of each year is one consistent state. A batch committed
    # after a year was read would show past its cursor: then the two years, or
    # the run and the crawl, disagree, and the run fails instead of guessing. The
    # offerings are probed too: a course can be cancelled after it was read.
    if (
        reader.get_status().data_updated_at != before
        or any(
            reader.list_enrollments(UkmaDataPageParams(after=cursor, limit=1), year=year).items
            for year, cursor in cursors.items()
        )
        or reader.list_offerings(UkmaDataPageParams(after=offerings_cursor, limit=1)).items
    ):
        raise EnrollmentDataChangedError()

    ru = load_enrollment_snapshot(academic_year)
    latest = latest_rows(rows).values()
    held = held_offerings(offerings.values())
    # САЗ keeps listing the students of a course it cancelled; `cancelled_offering`
    # drops them, so proposing them here would undo it every night.
    proposals = propose_enrollment_changes([row for row in latest if row.offering_id in held], ru)
    not_held = {row.offering_id for row in latest} & (ru.offerings.keys() - held)
    if not_held:
        proposals.skipped[NOT_HELD_OFFERING] = not_held
    dropped = sum(1 for draft in proposals.drafts if draft.kind == "dropped_enrollment")
    if proposals.compared and dropped > proposals.compared * MAX_DROP_SHARE:
        raise MassDropError(dropped, proposals.compared)

    run.cursor_from = {"after": 0}
    run.cursor_to = {"after": max((row.change_no for row in rows), default=0)}
    run.data_updated_at = before
    run.save(update_fields=["cursor_from", "cursor_to", "data_updated_at"])
    return finish_run(run, [draft.to_model() for draft in proposals.drafts], proposals.counts())


def held_offerings(offerings: Iterable[ud.Offering]) -> set[str]:
    """The offerings САЗ lists now and does not mark «Курс не відбувся»."""
    return {
        offering.id
        for offering in offerings
        if offering.removed_at is None and offering.status != ud.Status5.not_held
    }


def read_year(reader: EnrollmentReader, year: int) -> list[ud.Enrollment]:
    rows: list[ud.Enrollment] = []
    after = 0
    while True:
        page = reader.list_enrollments(
            UkmaDataPageParams(after=after, limit=UKMA_DATA_MAX_PAGE_SIZE), year=year
        )
        rows.extend(page.items)
        if not page.has_more:
            return rows
        if page.cursor <= after:
            raise StalledReadError("stalled_read")
        after = page.cursor
