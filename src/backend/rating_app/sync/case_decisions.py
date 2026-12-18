"""Decisions sent to UKMA Data, recorded in the journal with who sent them.

/data's buttons and `catalog_sync cases` both go through `attempt`, so a decision
reads the same in «Журнал» whichever way it was made (ADR-0022).
"""

from __future__ import annotations

from collections.abc import Callable

from django.contrib.auth.models import User

import structlog

from rating_app.application_schemas import ukma_data_api as ud
from rating_app.exception.ukma_data_exceptions import (
    UkmaDataDecideDisabledError,
    UkmaDataDecisionNotFoundError,
    UkmaDataDecisionRefusedError,
    UkmaDataForbiddenError,
    UkmaDataUnavailableError,
)
from rating_app.models.sync import UkmaDataDecision, UkmaDataDecisionOutcome
from rating_app.services.ukma_data_service import UkmaDataService

logger = structlog.get_logger(__name__)

# Written before the call, so an attempt whose answer never got recorded still shows who sent it.
NO_ANSWER = "no_answer"


def can_decide(service: UkmaDataService) -> bool:
    return "review:decide" in service.get_key().scopes


def attempt(
    service: UkmaDataService,
    user: User,
    action: str,
    target_id: str,
    related_id: str,
    call: Callable[[], None],
) -> UkmaDataDecision:
    """Send one decision and record its outcome; UKMA Data's errors are re-raised."""
    if not can_decide(service):
        logger.warning("ukma_data_decide_forbidden", action=action, target_id=target_id)
        raise UkmaDataDecideDisabledError()

    row = UkmaDataDecision.objects.create(
        user=user,
        action=action,
        target_id=target_id,
        related_id=related_id,
        outcome=UkmaDataDecisionOutcome.FAILED,
        error=NO_ANSWER,
    )
    try:
        call()
    except UkmaDataDecisionRefusedError as exc:
        _settle(row, UkmaDataDecisionOutcome.REFUSED, exc.reason)
        logger.info(
            "ukma_data_decision_refused", action=action, target_id=target_id, reason=exc.reason
        )
        raise
    except UkmaDataDecisionNotFoundError:
        _settle(row, UkmaDataDecisionOutcome.REFUSED, "not_found")
        logger.info("ukma_data_decision_not_found", action=action, target_id=target_id)
        raise
    except UkmaDataForbiddenError:
        _settle(row, UkmaDataDecisionOutcome.REFUSED, "forbidden")
        logger.warning("ukma_data_decision_forbidden", action=action, target_id=target_id)
        raise
    except UkmaDataUnavailableError as exc:
        _settle(row, UkmaDataDecisionOutcome.FAILED, str(exc.detail))
        logger.warning("ukma_data_decision_failed", action=action, target_id=target_id)
        raise

    _settle(row, UkmaDataDecisionOutcome.DONE, "")
    logger.info("ukma_data_decision_done", decision_id=row.pk, action=action, target_id=target_id)
    return row


def _settle(row: UkmaDataDecision, outcome: str, error: str) -> None:
    row.outcome = outcome
    row.error = error
    row.save(update_fields=["outcome", "error"])


SURNAME = "surname"
SAME_NAME = "same_name"
OTHER_NAME = "other_name"
SEVERAL = "several"
UNKNOWN = "unknown"
SAME_PERSON_VERDICTS = frozenset({SURNAME, SAME_NAME})

VERDICT_TEXT = {
    SURNAME: "інше лише прізвище: схоже на зміну прізвища, це та сама людина",
    SAME_NAME: "те саме ПІБ, інша програма: це та сама людина",
    OTHER_NAME: "інше ім'я чи по батькові: можливо, різні люди, не закривайте",
    SEVERAL: "кілька схожих студентів: перевірте вручну",
    UNKNOWN: "немає по батькові для порівняння: перевірте вручну",
}


def _normalized(value: str | None) -> str:
    text = (value or "").strip().lower()
    for mark in ("`", "’", "ʼ"):
        text = text.replace(mark, "'")
    return " ".join(text.split())


def student_verdict(found: ud.StudentCase) -> str:
    """How the record compares with the one student it joined; the webapp's
    `studentVerdict` follows the same rules (`features/ukma-data/studentCase.ts`).

    UKMA Data joined them on the same email and first name (ADR-0013), so the
    patronymic decides: the same one with another surname is a surname change.
    """
    if len(found.candidates) != 1:
        return SEVERAL
    record, other = found.record, found.candidates[0]
    if not record.middle_name or not other.middle_name:
        return UNKNOWN
    same_given_names = _normalized(record.first_name) == _normalized(
        other.first_name
    ) and _normalized(record.middle_name) == _normalized(other.middle_name)
    if not same_given_names:
        return OTHER_NAME
    if _normalized(record.last_name) != _normalized(other.last_name):
        return SURNAME
    return SAME_NAME
