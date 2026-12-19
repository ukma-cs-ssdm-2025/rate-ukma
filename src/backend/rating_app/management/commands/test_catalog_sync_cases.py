from __future__ import annotations

from django.core.management.base import CommandError

import pytest

from rating_app.application_schemas import ukma_data_api as ud
from rating_app.models import UkmaDataDecision, UkmaDataDecisionOutcome
from rating_app.services.ukma_data_service import UkmaDataService
from rating_app.sync import case_decisions
from rating_app.views.test_ukma_data_decisions import KEY, READ_ONLY_KEY, FakeUkmaData

API_KEY = "test-ukma-data-key"


def _person(student_id: str, last: str, *, first: str = "Тестя", middle: str | None = "Тестівна"):
    return {
        "studentId": student_id,
        "recordId": f"pr-{student_id}-{last}",
        "firstName": first,
        "lastName": last,
        "middleName": middle,
        "programme": "Тестова програма",
        "studyYear": 1,
        "status": "inactive",
    }


def _case(case_id: str, record: dict, *candidates: dict, status: str = "open") -> dict:
    return {
        "id": case_id,
        "kind": "student_match",
        "status": status,
        "openedAt": "2030-09-01T08:00:00.000Z",
        "record": record,
        "joinedStudentId": candidates[0]["studentId"] if candidates else None,
        "candidates": list(candidates),
    }


SURNAME_CHANGE = _case("rc-1", _person("s-1", "Новенко"), _person("s-1", "Давненко"))


@pytest.fixture
def ukma_data(settings):
    with FakeUkmaData() as fake:
        settings.UKMA_DATA_URL = fake.url
        settings.UKMA_DATA_API_KEY = API_KEY
        settings.UKMA_DATA_TIMEOUT_SECONDS = 2
        fake.reply("/v1/key", KEY, status=200)
        yield fake


def _posts(fake: FakeUkmaData) -> list[str]:
    return [item["path"] for item in fake.received if item["method"] == "POST"]


@pytest.mark.parametrize(
    ("record", "candidates", "verdict"),
    [
        (_person("s-1", "Новенко"), [_person("s-1", "Давненко")], case_decisions.SURNAME),
        (_person("s-1", "Давненко"), [_person("s-1", "давненко ")], case_decisions.SAME_NAME),
        (
            _person("s-1", "Давненко", middle="Тест`ївна"),
            [_person("s-1", "Давненко", middle="Тест'ївна")],
            case_decisions.SAME_NAME,
        ),
        (
            _person("s-1", "Новенко"),
            [_person("s-1", "Давненко", middle="Інша")],
            case_decisions.OTHER_NAME,
        ),
        (
            _person("s-1", "Новенко", middle=None),
            [_person("s-1", "Давненко")],
            case_decisions.UNKNOWN,
        ),
        (
            _person("s-1", "Новенко"),
            [_person("s-1", "Давненко"), _person("s-2", "Третенко")],
            case_decisions.SEVERAL,
        ),
        (_person("s-1", "Новенко"), [], case_decisions.SEVERAL),
    ],
)
def test_student_verdict(record, candidates, verdict):
    found = ud.StudentCase.model_validate(_case("rc-1", record, *candidates))

    assert case_decisions.student_verdict(found) == verdict


@pytest.mark.django_db
@pytest.mark.integration
def test_cases_lists_each_open_student_case_with_its_verdict(run_catalog_sync, ukma_data):
    ukma_data.reply(
        "/v1/review-cases",
        {
            "items": [
                {
                    **SURNAME_CHANGE,
                    "subjectId": "pr-1",
                    "candidates": {"studentIds": ["s-1"]},
                    "safeAnswer": None,
                    "runId": "r-1",
                    "decisionId": None,
                    "changeNo": 3,
                }
            ],
            "cursor": 3,
            "hasMore": False,
            "dataUpdatedAt": "2030-09-01T08:00:00.000Z",
            "total": 1,
        },
        status=200,
    )
    ukma_data.reply("/v1/review-cases/rc-1", SURNAME_CHANGE, status=200)

    out = run_catalog_sync("cases")

    assert "Відкриті справи студентів: 1." in out
    assert "rc-1  інше лише прізвище" in out
    assert "новий запис: Новенко Тестя Тестівна" in out
    assert "студент:     Давненко Тестя Тестівна" in out
    query = next(item for item in ukma_data.received if item["path"] == "/v1/review-cases")
    assert query["method"] == "GET"


@pytest.mark.django_db
@pytest.mark.integration
def test_case_decide_dry_run_sends_nothing(run_catalog_sync, ukma_data, admin):
    ukma_data.reply("/v1/review-cases/rc-1", SURNAME_CHANGE, status=200)

    out = run_catalog_sync("case-decide", "rc-1", "--by", admin.username)

    assert "Закрило б як «та сама людина»: 1" in out
    assert "Пробний запуск, нічого не записано." in out
    assert _posts(ukma_data) == []
    assert not UkmaDataDecision.objects.exists()


@pytest.mark.django_db
@pytest.mark.integration
def test_case_decide_yes_closes_open_cases_and_records_who(run_catalog_sync, ukma_data, admin):
    ukma_data.reply("/v1/review-cases/rc-1", SURNAME_CHANGE, status=200)
    ukma_data.reply(
        "/v1/review-cases/rc-2",
        {**SURNAME_CHANGE, "id": "rc-2", "status": "decided"},
        status=200,
    )
    ukma_data.reply("/v1/review-cases/rc-1/decide")

    out = run_catalog_sync("case-decide", "rc-1", "rc-2", "--by", admin.username, "--yes")

    assert "rc-2: уже не чекає рішення" in out
    assert "Закрито 1 з 1." in out
    assert _posts(ukma_data) == ["/v1/review-cases/rc-1/decide"]
    decision = UkmaDataDecision.objects.get()
    assert decision.user == admin
    assert decision.target_id == "rc-1"
    assert decision.outcome == UkmaDataDecisionOutcome.DONE


@pytest.mark.django_db
@pytest.mark.integration
def test_case_decide_requires_by(run_catalog_sync, ukma_data):
    with pytest.raises(CommandError, match="Вкажіть --by <username>"):
        run_catalog_sync("case-decide", "rc-1", "--yes")

    assert ukma_data.received == []


@pytest.mark.django_db
@pytest.mark.integration
def test_case_decide_refuses_a_read_only_key(run_catalog_sync, ukma_data, admin):
    ukma_data.reply("/v1/key", READ_ONLY_KEY, status=200)

    with pytest.raises(CommandError, match="не має review:decide"):
        run_catalog_sync("case-decide", "rc-1", "--by", admin.username, "--yes")

    assert _posts(ukma_data) == []


@pytest.mark.django_db
@pytest.mark.integration
def test_case_decide_skips_a_case_without_a_same_person_verdict(run_catalog_sync, ukma_data, admin):
    other = _case("rc-3", _person("s-1", "Новенко"), _person("s-1", "Давненко", middle="Інша"))
    ukma_data.reply("/v1/review-cases/rc-3", other, status=200)

    out = run_catalog_sync("case-decide", "rc-3", "--by", admin.username, "--yes")

    assert "rc-3: рекомендації «та сама людина» немає, пропускаю." in out
    assert "Закрито 0 з 0." in out
    assert _posts(ukma_data) == []


@pytest.mark.django_db
@pytest.mark.integration
def test_case_decide_goes_on_after_a_refusal(run_catalog_sync, ukma_data, admin):
    ukma_data.reply("/v1/review-cases/rc-1", SURNAME_CHANGE, status=200)
    ukma_data.reply("/v1/review-cases/rc-2", {**SURNAME_CHANGE, "id": "rc-2"}, status=200)
    ukma_data.reply(
        "/v1/review-cases/rc-1/decide",
        {"_tag": "ReviewCaseRefused", "reason": "not_open"},
        status=409,
    )
    ukma_data.reply("/v1/review-cases/rc-2/decide")

    out = run_catalog_sync("case-decide", "rc-1", "rc-2", "--by", admin.username, "--yes")

    assert "rc-1: UKMA Data відмовила (not_open)." in out
    assert "Закрито 1 з 2." in out
    outcomes = dict(UkmaDataDecision.objects.values_list("target_id", "outcome"))
    assert outcomes == {
        "rc-1": UkmaDataDecisionOutcome.REFUSED,
        "rc-2": UkmaDataDecisionOutcome.DONE,
    }


@pytest.mark.django_db
@pytest.mark.integration
def test_case_decide_stops_when_ukma_data_goes_down(run_catalog_sync, ukma_data, admin):
    ukma_data.reply("/v1/review-cases/rc-1", SURNAME_CHANGE, status=200)
    ukma_data.down_paths.add("/v1/review-cases/rc-1/decide")

    with pytest.raises(CommandError, match="Закрито до того: 0"):
        run_catalog_sync("case-decide", "rc-1", "--by", admin.username, "--yes")

    assert UkmaDataDecision.objects.get().outcome == UkmaDataDecisionOutcome.FAILED


@pytest.mark.django_db
@pytest.mark.integration
def test_cases_says_when_ukma_data_is_down(run_catalog_sync, ukma_data):
    ukma_data.down_paths.add("/v1/review-cases")

    with pytest.raises(CommandError, match="UKMA Data не відповіла"):
        run_catalog_sync("cases")


@pytest.mark.django_db
@pytest.mark.integration
def test_cases_says_when_ukma_data_is_not_configured(run_catalog_sync, settings):
    settings.UKMA_DATA_URL = ""

    with pytest.raises(CommandError, match="UKMA Data не налаштовано"):
        run_catalog_sync("cases")


@pytest.mark.django_db
@pytest.mark.integration
def test_cases_reads_every_page(run_catalog_sync, ukma_data, monkeypatch):
    listed = {
        **SURNAME_CHANGE,
        "subjectId": "pr-1",
        "candidates": {"studentIds": ["s-1"]},
        "safeAnswer": None,
        "runId": "r-1",
        "decisionId": None,
    }
    pages = {
        0: {"items": [{**listed, "changeNo": 3}], "cursor": 3, "hasMore": True},
        3: {"items": [{**listed, "id": "rc-2", "changeNo": 4}], "cursor": 4, "hasMore": False},
    }
    asked: list[int] = []

    def list_review_cases(self, params):
        asked.append(params.after or 0)
        page = pages[params.after or 0]
        return ud.ReviewCasePage.model_validate(
            {**page, "dataUpdatedAt": "2030-09-01T08:00:00.000Z", "total": 2}
        )

    monkeypatch.setattr(UkmaDataService, "list_review_cases", list_review_cases)
    ukma_data.reply("/v1/review-cases/rc-1", SURNAME_CHANGE, status=200)
    ukma_data.reply("/v1/review-cases/rc-2", {**SURNAME_CHANGE, "id": "rc-2"}, status=200)

    out = run_catalog_sync("cases")

    assert asked == [0, 3]
    assert out.count("Відкриті справи студентів: 2.") == 1
    assert "rc-1  " in out
    assert "rc-2  " in out
