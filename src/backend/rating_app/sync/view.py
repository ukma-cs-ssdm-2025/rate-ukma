"""What a person sees on /data for one change: the record's name, where it lives, its
semester and only the fields a student would notice, in plain words.

The review table shows this instead of the stored payload, so ids, САЗ codes,
JSON and the stored-but-unshown fields stay out of the row.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from typing import Any

from django.db.models import QuerySet

from rating_app.models import SyncChange
from rating_app.sync import fields as field_pairs
from rating_app.sync.console import change_title
from rating_app.sync.constants import REMOVED_STATUS, REPLACED_STATUS
from rating_app.sync.json_values import as_dict, as_list, as_text
from rating_app.sync.review import LINK_KINDS, link_course_is_exact

TERM_WORDS = {"FALL": "Осінь", "SPRING": "Весна", "SUMMER": "Літо"}
EXAM_WORDS = {"EXAM": "іспит", "CREDIT": "залік"}
PRACTICE_WORDS = {"PRACTICE": "практики", "SEMINAR": "семінари"}
STATUS_WORDS = {"ACTIVE": "викладається", "FINISHED": "завершена", "PLANNED": "запланована"}
LEVEL_WORDS = {"BACHELOR": "бакалаврат", "MASTER": "магістратура"}
DESCRIPTION_CHARS = 140

VISIBLE_FIELDS: dict[str, str] = {
    "title": "Назва",
    "name": "Назва",
    "department": "Кафедра",
    "credits": "Кредити",
    "exam_type": "Форма контролю",
    "year": "Рік",
    "term": "Семестр",
    "study_year": "Рік навчання",
    "specialities": "Спеціальності",
    "education_level": "Рівень освіти",
    "level": "Рівень",
    "weekly_hours": "Годин на тиждень",
    "lecture_count": "Лекцій",
    "practice_count": "Практичних",
    "practice_type": "Тип практичних",
    "max_students": "Максимум студентів",
    "group_size_min": "Мінімум у групі",
    "group_size_max": "Максимум у групі",
    "max_groups": "Максимум груп",
    "status": "Стан",
    "description": "Опис",
    "attended": "Записані студенти",
}

NEW_OFFERING_FIELDS = ("credits", "exam_type")


@dataclass(frozen=True)
class FieldView:
    field: str
    label: str
    before: str
    after: str


@dataclass(frozen=True)
class ChangeView:
    title: str
    place: str | None
    semester: str | None
    rows: list[FieldView] = field(default_factory=list)
    note: str | None = None


def semester_text(value: object) -> str | None:
    semester = as_dict(value)
    term = TERM_WORDS.get(str(semester.get("term") or ""))
    year = semester.get("year")
    if term is None or not isinstance(year, int):
        return None
    return f"{term} {year}"


def credits_text(value: str) -> str:
    try:
        number = Decimal(value)
    except InvalidOperation:
        return value
    return format(number.normalize(), "f") if number == number.to_integral() else str(number)


def value_text(name: str, value: str) -> str:
    if value == "":
        return ""
    if name == "credits":
        return credits_text(value)
    if name == "exam_type":
        return EXAM_WORDS.get(value, value)
    if name == "term":
        return TERM_WORDS.get(value, value)
    if name == "practice_type":
        return PRACTICE_WORDS.get(value, value)
    if name == "status":
        return STATUS_WORDS.get(value, value)
    if name in ("education_level", "level"):
        return LEVEL_WORDS.get(value, value)
    if name == "description":
        return _cut(value, 0)
    return value


DESCRIPTION_LEAD = 40


def _cut(value: str, start: int) -> str:
    """At most DESCRIPTION_CHARS of a description, from `start` with a little lead."""
    if len(value) <= DESCRIPTION_CHARS:
        return value
    begin = max(0, min(start - DESCRIPTION_LEAD, len(value) - DESCRIPTION_CHARS))
    text = value[begin : begin + DESCRIPTION_CHARS].strip()
    head = "…" if begin > 0 else ""
    tail = "…" if begin + DESCRIPTION_CHARS < len(value) else ""
    return head + text + tail


def _first_difference(old: str, new: str) -> int:
    return next(
        (index for index, (a, b) in enumerate(zip(old, new, strict=False)) if a != b),
        min(len(old), len(new)),
    )


def _names(value: object) -> str:
    names = [
        name
        for item in as_list(value)
        if (name := as_text(as_dict(item).get("name")) or as_text(item)) is not None
    ]
    return ", ".join(names)


def _place(display: Mapping[str, Any]) -> str | None:
    course = as_dict(display.get("course"))
    return as_text(course.get("department")) or as_text(
        as_dict(display.get("ukma_course")).get("department")
    )


def _changed_fields(change: SyncChange) -> list[FieldView]:
    after, before = as_dict(change.after), as_dict(change.before)
    rows: list[FieldView] = []
    for name, old, new in field_pairs.value_pairs(after, before):
        label = VISIBLE_FIELDS.get(name)
        if label is None:
            continue
        if name == "specialities" and "specialities_removed" in after:
            old, new = _names(after.get("specialities_removed")), ""
        elif name == "specialities":
            new = _names(after.get("specialities_added") or after.get("specialities"))
            old = ""
        if name == "description":
            start = _first_difference(old, new)
            rows.append(FieldView(name, label, _cut(old, start), _cut(new, start)))
            continue
        rows.append(FieldView(name, label, value_text(name, old), value_text(name, new)))
    return rows


def _new_offering_fields(after: Mapping[str, Any]) -> list[FieldView]:
    terms = as_list(after.get("terms"))
    last = as_dict(terms[-1]) if terms else {}
    rows = []
    for name in NEW_OFFERING_FIELDS:
        value = last.get(name, after.get(name))
        if value in (None, ""):
            continue
        rows.append(FieldView(name, VISIBLE_FIELDS[name], "", value_text(name, str(value))))
    return rows


def _cancelled_fields(before: Mapping[str, Any], after: Mapping[str, Any]) -> list[FieldView]:
    old, new = str(before.get("attended", "")), str(after.get("attended", 0))
    return [FieldView("attended", VISIBLE_FIELDS["attended"], old, new)]


def _link_fields(change: SyncChange, after: Mapping[str, Any]) -> list[FieldView]:
    if change.kind != "link_course" or link_course_is_exact(dict(after)):
        return []
    display = as_dict(after.get("display"))
    title = as_text(as_dict(display.get("ukma_course")).get("title"))
    site = as_text(as_dict(display.get("course")).get("title")) or ""
    return [] if title is None else [FieldView("title", "Назва", site, title)]


NEW_NOTES = {
    "new_faculty": "Новий факультет",
    "new_department": "Нова кафедра",
    "new_course": "Нова дисципліна",
}


def _note(change: SyncChange, after: Mapping[str, Any]) -> str | None:
    """What a new record is, so a new semester of a known discipline reads apart
    from a whole new discipline."""
    if change.kind == "new_offering":
        if after.get("course_id"):
            return "Новий семестр наявної дисципліни"
        return "Семестр нової дисципліни"
    if change.kind == "cancelled_offering":
        if after.get("status") == REMOVED_STATUS:
            return "Семестр зник з САЗ. Застосування знімає записи студентів з ІНП"
        if after.get("status") == REPLACED_STATUS:
            return (
                "САЗ замінив картку новою: усі її студенти записані на інший семестр "
                "дисципліни цього року. Застосування знімає записи студентів з ІНП"
            )
        return "У САЗ: «Курс не відбувся». Застосування знімає записи студентів з ІНП"
    if change.kind == "dropped_enrollment":
        return "У списку САЗ студента вже немає. Застосування знімає запис з ІНП"
    if change.kind == "change_specialities":
        kinds = {as_dict(row).get("kind") for row in as_list(after.get("specialities_removed"))}
        if "COMPULSORY" in kinds:
            return (
                "САЗ не вказує цю спеціальність для семестру. Застосування прибирає "
                "обов'язковий зв'язок: дисципліна може зникнути з обов'язкових в ІНП"
            )
        return "САЗ не вказує цю спеціальність для семестру"
    return NEW_NOTES.get(change.kind)


def change_view(change: SyncChange) -> ChangeView:
    after, before = as_dict(change.after), as_dict(change.before)
    display = as_dict(after.get("display")) or as_dict(before.get("display"))
    semester = semester_text(before.get("semester")) or semester_text(after.get("semester"))
    if change.kind in LINK_KINDS:
        rows = _link_fields(change, after)
    elif change.kind == "new_offering":
        rows = _new_offering_fields(after)
    elif change.kind == "cancelled_offering":
        rows = _cancelled_fields(before, after)
    elif change.group == "change":
        rows = _changed_fields(change)
    else:
        rows = []
    return ChangeView(
        title=change_title(change),
        place=_place(display),
        semester=semester,
        rows=rows,
        note=_note(change, after),
    )


def field_counts(changes: QuerySet[SyncChange]) -> dict[str, int]:
    """Field-change rows per field a student sees, for the review screen's filter."""
    counts: Counter[str] = Counter()
    for pairs in field_pairs.change_pairs(changes).values():
        counts.update({name for name, _, _ in pairs if name in VISIBLE_FIELDS})
    return dict(counts.most_common())
