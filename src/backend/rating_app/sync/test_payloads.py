import pytest
from pydantic import ValidationError

from rating_app.sync.kinds import KINDS
from rating_app.sync.payloads import (
    BEFORE_PAYLOADS,
    PAYLOADS,
    NewOfferingPayload,
    TeacherLinkRemovedPayload,
)


def _offering_payload() -> dict[str, object]:
    return {
        "saz_code": "123456",
        "semester": {"year": 2025, "term": "FALL"},
        "exam_type": "EXAM",
        "study_year": 1,
        "max_students": 30,
        "max_groups": 2,
        "group_size_min": 5,
        "group_size_max": 30,
        "terms": [
            {
                "year": 2025,
                "term": "FALL",
                "credits": "3.0",
                "weekly_hours": 4,
                "lecture_count": 16,
                "practice_count": 16,
                "practice_type": "",
                "exam_type": "EXAM",
            }
        ],
        "specialities": [{"name": "Аналіз", "kind": "COMPULSORY"}],
    }


def test_every_registry_kind_has_a_payload():
    assert set(PAYLOADS) == {kind.name for kind in KINDS}


def test_every_payload_carries_a_display_snapshot():
    for kind, payload in PAYLOADS.items():
        assert "display" in payload.model_fields, kind


def test_teacher_link_before_is_the_offerings_whole_link_set():
    link = {"instructor_id": "00000000-0000-0000-0000-000000000001", "role": "LECTURE_INSTRUCTOR"}
    after = TeacherLinkRemovedPayload.model_validate(link)
    before = BEFORE_PAYLOADS["teacher_link_removed"].model_validate({"links": [link]})

    assert after.instructor_id == link["instructor_id"]
    assert before.model_dump() == {"links": [link]}
    assert BEFORE_PAYLOADS["teacher_link_added"] is BEFORE_PAYLOADS["teacher_link_removed"]


def test_new_offering_requires_exactly_one_course():
    with pytest.raises(ValidationError, match="exactly one of course_id"):
        NewOfferingPayload.model_validate(_offering_payload())


def test_move_offering_requires_exactly_one_target():
    with pytest.raises(ValidationError, match="exactly one of to_course_id"):
        PAYLOADS["move_offering"].model_validate(
            {"from_course": "ru-course", "ukma_course_id": "ud-course"}
        )
