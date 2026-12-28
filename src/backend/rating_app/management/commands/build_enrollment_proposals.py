from django.core.management.base import BaseCommand

import structlog
import waffle

from rating_app.exception.ukma_data_exceptions import (
    UkmaDataForbiddenError,
    UkmaDataNotConfiguredError,
    UkmaDataUnavailableError,
)
from rating_app.models.sync import SyncSource
from rating_app.scheduler.lock import advisory_lock
from rating_app.services.ukma_data_service import UkmaDataService
from rating_app.sync.apply import apply_by_policy, record_failed_auto_apply
from rating_app.sync.constants import ENROLLMENTS_SWITCH_NAME, ENROLLMENTS_SYNC_LOCK_KEY
from rating_app.sync.enrollments.runner import (
    EnrollmentDataChangedError,
    MassDropError,
    record_enrollments_run,
)
from rating_app.sync.errors import StalledReadError
from rating_app.sync.runs import fail_run, start_run

logger = structlog.get_logger(__name__)

STUDENTS_SCOPE = "students:read"


class Command(BaseCommand):
    help = "Record the nightly enrollment proposals from UKMA Data behind a switch (ADR 0027)."

    def handle(self, *args, **options) -> None:
        if not waffle.switch_is_active(ENROLLMENTS_SWITCH_NAME):
            logger.info("enrollment_proposals_skipped", reason="switch_off")
            return

        with advisory_lock(ENROLLMENTS_SYNC_LOCK_KEY) as held:
            if not held:
                logger.info("enrollment_proposals_skipped", reason="already_running")
                return

            service = UkmaDataService()
            try:
                scopes = service.get_key().scopes
            except UkmaDataNotConfiguredError:
                logger.warning("enrollment_proposals_skipped", reason="not_configured")
                return
            except UkmaDataForbiddenError:
                return
            if STUDENTS_SCOPE not in scopes:
                logger.warning("enrollment_proposals_skipped", reason="missing_scope")
                return

            self._record(service)

    def _record(self, service: UkmaDataService) -> None:
        # A failed run is logged and retried at its next time; enrollments stay untouched.
        run = start_run(SyncSource.ENROLLMENTS)
        try:
            record_enrollments_run(run, service)
        except EnrollmentDataChangedError:
            fail_run(run, "data_changed")
        except MassDropError as exc:
            logger.warning(
                "enrollment_proposals_mass_drop", dropped=exc.dropped, attended=exc.attended
            )
            fail_run(run, "mass_drop")
        except UkmaDataForbiddenError:
            fail_run(run, "ukma_data_forbidden")
        except UkmaDataNotConfiguredError:
            fail_run(run, "not_configured")
        except UkmaDataUnavailableError:
            fail_run(run, "ukma_data_unavailable")
        except StalledReadError:
            fail_run(run, "stalled_read")
        except Exception as exc:
            # The type only: a payload error would quote a student's name.
            logger.error(
                "enrollment_proposals_build_failed", run_id=run.pk, error=type(exc).__name__
            )
            fail_run(run, "build_failed")
        else:
            logger.info("enrollment_proposals_recorded", run_id=run.pk, counts=run.counts)
            try:
                apply_by_policy(run, lock_held=True)
            except Exception as exc:
                logger.error(
                    "enrollment_proposals_auto_apply_failed",
                    run_id=run.pk,
                    error=type(exc).__name__,
                )
                record_failed_auto_apply(run, exc)
