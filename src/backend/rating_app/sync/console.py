"""Plain Ukrainian words for `manage.py catalog_sync`.

Every line fits a 100-column terminal. The JSON shapes here are what the
`--json` flag prints, so a Claude session can parse them.
"""

from __future__ import annotations

import datetime
from collections.abc import Iterable, Mapping
from typing import Any
from zoneinfo import ZoneInfo

from django.utils import timezone

from rating_app.models import SyncChange, SyncChangeState
from rating_app.sync import fields as field_pairs
from rating_app.sync.answers import ANSWERS_BY_KIND, MAPPING_KINDS
from rating_app.sync.decisions import ChangeOutcome, DecisionResult
from rating_app.sync.journal import JournalEntry
from rating_app.sync.json_values import as_dict, as_list, as_text
from rating_app.sync.questions import Question

WIDTH = 100
VALUE_WIDTH = 36
KYIV = ZoneInfo("Europe/Kyiv")

GROUP_LABELS: dict[str, str] = {
    "new": "Нові записи",
    "link": "Зв'язки",
    "change": "Зміни",
    "mapping": "Питання",
    "removed": "Зникли з САЗ",
    "other": "Інше",
}

GROUP_HINTS: dict[str, str] = {
    "new": "записи САЗ, яких ще немає на сайті; після застосування з'являться",
    "link": "той самий запис є і на сайті, і в САЗ; застосування лише запам'ятовує зв'язок",
    "change": "САЗ змінив поле запису, що вже є на сайті",
    "mapping": "САЗ і сайт групують дисципліни по-різному; спершу потрібна відповідь",
    "removed": (
        "запис зник із САЗ або курс не відбувся; зниклий запис сайт не видаляє, "
        "а з курсу цього чи наступного року, що не відбувся або зник, "
        "застосування знімає записи студентів"
    ),
    "other": "зміни викладачів та інші, що не входять у групи вище",
}

KIND_LABELS: dict[str, str] = {
    "new_faculty": "Новий факультет",
    "link_faculty": "Факультет",
    "change_faculty": "Факультет",
    "new_department": "Нова кафедра",
    "link_department": "Кафедра",
    "change_department": "Кафедра",
    "new_course": "Нова дисципліна",
    "link_course": "Дисципліна",
    "change_course": "Дисципліна",
    "new_offering": "Новий семестр дисципліни",
    "link_offering": "Семестр дисципліни",
    "change_offering": "Семестр дисципліни",
    "change_specialities": "Спеціальність, якої немає в САЗ",
    "teacher_created": "Новий викладач",
    "teacher_link_added": "Доданий викладач",
    "teacher_link_removed": "Прибраний викладач",
    "relink_course": "Переприв'язати дисципліну?",
    "place_offering": "До якої дисципліни прикріпити семестр?",
    "move_offering": "Перенести семестр до іншої дисципліни?",
    "merge_courses": "Об'єднати дисципліни?",
    "removed_course": "Дисципліна зникла з САЗ",
    "removed_offering": "Семестр зник з САЗ",
    "cancelled_offering": "Курс не відбувся або зник з САЗ",
    "link_student": "Студент",
    "new_student": "Новий студент",
    "new_enrollment": "Новий запис на курс",
    "change_enrollment": "Зміна запису на курс",
    "dropped_enrollment": "Студент виписався з курсу",
}

DECISION_SUMMARY: dict[str, str] = {
    "decide_case": "Рішення в UKMA Data: та сама людина",
    "merge_course": "Рішення в UKMA Data: об'єднано",
    "unmerge_course": "Рішення в UKMA Data: роз'єднано",
}

OUTCOME_TEXT: dict[str, str] = {
    "refused": "відмова",
    "failed": "помилка",
}

POLICY_LABELS: dict[str, str] = {
    "new_faculty": "Нові факультети",
    "link_faculty": "Зв'язки факультетів",
    "change_faculty": "Зміни факультетів",
    "new_department": "Нові кафедри",
    "link_department": "Зв'язки кафедр",
    "change_department": "Зміни кафедр",
    "new_course": "Нові дисципліни",
    "link_course": "Зв'язки дисциплін",
    "change_course": "Зміни дисциплін",
    "new_offering": "Нові семестри дисциплін",
    "link_offering": "Зв'язки семестрів",
    "change_offering": "Зміни семестрів",
    "change_specialities": "Спеціальності, яких немає в САЗ",
    "teacher_created": "Нові викладачі",
    "teacher_link_added": "Додані викладачі",
    "teacher_link_removed": "Прибрані викладачі",
    "relink_course": "Переприв'язка дисциплін",
    "place_offering": "Семестри без дисципліни",
    "move_offering": "Перенесення семестрів",
    "merge_courses": "Об'єднання дисциплін",
    "removed_course": "Дисципліни, що зникли з САЗ",
    "removed_offering": "Семестри дисциплін, що зникли",
    "cancelled_offering": "Курси, що не відбулися або зникли з САЗ",
    "link_student": "Зв'язки студентів",
    "new_student": "Нові студенти",
    "new_enrollment": "Нові записи на курси",
    "change_enrollment": "Зміни записів на курси",
    "dropped_enrollment": "Зняті записи на курси",
}

FIELD_LABELS = field_pairs.FIELD_LABELS

STATE_REASON_TEXT: dict[str, str] = {
    "replaced": "замінена новішою зміною",
    "stale": "запис на сайті вже інший, ніж бачило читання САЗ",
    "exists": "такий запис уже є на сайті",
    "identity_collision": "два записи з однаковою назвою й кафедрою",
    "dependency_rejected": "відхилено зміну, від якої вона залежить",
}

SKIP_REASON_TEXT: dict[str, str] = {
    "no_term": "немає семестру",
    "zero_credits": "нуль кредитів",
    "credits_out_of_range": "кредити поза межами",
    "title_too_long": "задовга назва",
    "bad_saz_code": "некоректний код САЗ",
    "no_department": "немає кафедри",
    "unknown_programme": "невідома освітня програма",
    "identity_collision": "два записи з однаковою назвою й кафедрою",
    "ambiguous_student": "кілька студентів з тією самою поштою й іменем",
    "student_claimed": "на одного студента претендують два записи САЗ",
    "student_without_email": "у САЗ немає пошти чи імені студента",
    "unknown_speciality": "невідома спеціальність",
    "bad_name": "неповне ім'я студента",
    "site_student_without_email": "студент на сайті без пошти: запис не знімається",
    "may_be_site_student": "може бути студентом сайту без пошти: не створюється",
    "not_held_offering": "курс не відбувся або зник з САЗ: записи не змінюються",
}

MODE_TEXT: dict[str, str] = {
    "needs_approval": "потребує рішення",
    "auto": "авто",
}


def plural(count: int, one: str, few: str, many: str) -> str:
    if count % 10 == 1 and count % 100 != 11:
        return one
    if count % 10 in (2, 3, 4) and count % 100 not in (12, 13, 14):
        return few
    return many


def number(count: int) -> str:
    return f"{count:,}".replace(",", " ")


def changes_word(count: int) -> str:
    return f"{number(count)} {plural(count, 'зміна', 'зміни', 'змін')}"


def changes_accusative(count: int) -> str:
    return f"{number(count)} {plural(count, 'зміну', 'зміни', 'змін')}"


def decisions_word(count: int) -> str:
    return f"{number(count)} {plural(count, 'рішення', 'рішення', 'рішень')}"


def questions_word(count: int) -> str:
    return f"{number(count)} {plural(count, 'питання', 'питання', 'питань')}"


def ratings_word(count: int) -> str:
    return f"{number(count)} {plural(count, 'оцінка', 'оцінки', 'оцінок')}"


def ago(moment: datetime.datetime | None, now: datetime.datetime | None = None) -> str:
    """«3 год тому» with the Kyiv date and time after it: «3 год тому (22.11 06:55)»."""
    if moment is None:
        return "ніколи"
    seconds = max(0, int(((now or timezone.now()) - moment).total_seconds()))
    if seconds < 3600:
        minutes = max(1, seconds // 60)
        relative = f"{minutes} хв тому"
    elif seconds < 48 * 3600:
        relative = f"{seconds // 3600} год тому"
    else:
        days = seconds // 86400
        relative = f"{days} {plural(days, 'день', 'дні', 'днів')} тому"
    return f"{relative} ({stamp(moment)})"


def stamp(moment: datetime.datetime) -> str:
    return moment.astimezone(KYIV).strftime("%d.%m %H:%M")


def clip(text: str, width: int = VALUE_WIDTH) -> str:
    text = " ".join(text.split())
    return text if len(text) <= width else text[: width - 1] + "…"


def change_title(change: SyncChange) -> str:
    """The name a person recognises: a teacher, a course title, a faculty name."""
    after, before = as_dict(change.after), as_dict(change.before)
    display = as_dict(after.get("display")) or as_dict(before.get("display"))
    teacher = as_text(as_dict(display.get("teacher")).get("name"))
    course = as_text(as_dict(display.get("course")).get("title"))
    ukma = as_text(as_dict(display.get("ukma_course")).get("title"))
    courses = [
        title
        for row in as_list(display.get("courses"))
        if (title := as_text(as_dict(row).get("title")))
    ]
    for candidate in (teacher, course, as_text(display.get("name")), ukma):
        if candidate is not None:
            return candidate
    if courses:
        return courses[0] if len(courses) == 1 else f"{courses[0]} та ще {len(courses) - 1}"
    title = (
        as_text(before.get("title"))
        or as_text(before.get("name"))
        or as_text(after.get("title"))
        or as_text(after.get("name"))
    )
    if title is not None:
        return title
    code = as_text(after.get("saz_code"))
    return f"САЗ {code}" if code else change.key


def saz_codes(change: SyncChange) -> list[str]:
    after = as_dict(change.after)
    code = as_text(after.get("saz_code"))
    if code:
        return [code]
    display = as_dict(after.get("display"))
    return [str(item) for item in as_list(as_dict(display.get("course")).get("saz_codes"))][:3]


def field_rows(change: SyncChange) -> list[tuple[str, str, str]]:
    """Each field the change sets, old and new value, as the review screen pairs them."""
    pairs = field_pairs.value_pairs(as_dict(change.after), as_dict(change.before))
    return [pair for pair in pairs if pair[0] != field_pairs.OTHER_FIELD]


def field_text(name: str, old: str, new: str) -> str:
    label = FIELD_LABELS.get(name, name)
    if old == "":
        return f"{label}: «{clip(new)}»"
    if new == "":
        return f"{label}: «{clip(old)}» → (порожньо)"
    return f"{label}: «{clip(old)}» → «{clip(new)}»"


def change_lines(change: SyncChange, *, max_fields: int = 6, with_state: bool = True) -> list[str]:
    """`#48121  Курс «…» (САЗ 245810) · 12 оцінок`, then one line per field."""
    codes = saz_codes(change)
    kind = KIND_LABELS.get(change.kind, change.kind)
    head = f"#{change.pk}  {kind} «{clip(change_title(change), 48)}»"
    if codes:
        head += f" (САЗ {', '.join(codes)})"
    if change.ratings:
        head += f" · {ratings_word(change.ratings)}"
    lines = [head[:WIDTH]]
    rows = field_rows(change)
    for name, old, new in rows[:max_fields]:
        lines.append(f"    {field_text(name, old, new)}"[:WIDTH])
    if len(rows) > max_fields:
        lines.append(f"    і ще {len(rows) - max_fields} полів")
    if not with_state:
        return lines
    if change.state != SyncChangeState.PROPOSED:
        lines.append(f"    стан: {state_text(change.state, change.state_reason)}")
    elif change.waiting_on:
        lines.append(f"    чекає на зміни {_ids(as_list(change.waiting_on))}")
    return lines


def question_lines(question: Question) -> list[str]:
    """A mapping question with every course it touches and the answers it takes."""
    change = question.change
    head = f"#{change.pk}  {KIND_LABELS.get(change.kind, change.kind)}"
    if question.ratings or question.plans:
        head += f" · {ratings_word(question.ratings)}, планів {question.plans}"
    else:
        head += " · без оцінок"
    lines = [head]
    if question.offering:
        offering = question.offering
        lines.append(
            f"    семестр: САЗ {offering.get('saz_code')}, "
            f"{offering.get('year')} {offering.get('term')}"
        )
    for course in question.courses:
        mark = " ← пропонуємо лишити" if course["id"] == question.suggested_into else ""
        lines.append(
            f"    «{clip(str(course['title']), 40)}» ({clip(str(course['department'] or '—'), 24)})"
            f" · {ratings_word(int(course['ratings']))}{mark}"[:WIDTH]
        )
        lines.append(f"      id {course['id']}")
    choices = " | ".join(sorted(ANSWERS_BY_KIND.get(change.kind, ())))
    hint = " --into <id дисципліни>" if change.kind in {"place_offering", "merge_courses"} else ""
    lines.append(f"    відповіді: {choices}{hint}")
    if question.answer:
        answer = question.answer
        lines.append(f"    відповідь уже є: {answer['answer']}, {ago(answer.get('decided_at'))}")
    return lines


def state_text(state: str, reason: str = "") -> str:
    labels = {
        "proposed": "чекає рішення",
        "applied": "застосовано",
        "rejected": "відхилено",
        "superseded": "неактуальна",
        "reverted": "відкочено",
    }
    text = labels.get(state, state)
    if reason:
        text += f": {STATE_REASON_TEXT.get(reason, reason)}"
    return text


def _ids(values: Iterable[object], limit: int = 8) -> str:
    items = [f"#{value}" for value in values]
    shown = ", ".join(items[:limit])
    return shown + (f" і ще {len(items) - limit}" if len(items) > limit else "")


def change_json(change: SyncChange) -> dict[str, Any]:
    return {
        "id": change.pk,
        "run_id": change.run_id,
        "group": change.group,
        "kind": change.kind,
        "state": change.state,
        "state_reason": change.state_reason,
        "title": change_title(change),
        "saz_codes": saz_codes(change),
        "ratings": change.ratings,
        "fields": [{"field": n, "before": o, "after": a} for n, o, a in field_rows(change)],
        "waiting_on": change.waiting_on,
        "answers": sorted(ANSWERS_BY_KIND.get(change.kind, ())),
    }


def question_json(question: Question) -> dict[str, Any]:
    change = question.change
    return {
        **change_json(change),
        "courses": [
            {key: value for key, value in course.items() if key != "latest_year"}
            for course in question.courses
        ],
        "plans": question.plans,
        "suggested_into": question.suggested_into,
        "answer": None
        if question.answer is None
        else {**question.answer, "decided_at": str(question.answer.get("decided_at"))},
    }


def kind_breakdown(kinds: Mapping[str, int]) -> str:
    parts = [
        f"{POLICY_LABELS.get(kind, kind).lower()} {number(count)}"
        for kind, count in sorted(kinds.items(), key=lambda item: -item[1])
        if count
    ]
    return ", ".join(parts)


def decision_lines(result: DecisionResult, *, limit: int) -> list[str]:
    """What an apply or reject did or would do: counts per kind, the changes it
    writes with old → new, and every change it leaves with the reason."""
    verb_done = "Застосувало б" if result.dry_run else "Застосовано"
    if result.action == "reject":
        verb_done = "Відхилило б" if result.dry_run else "Відхилено"
    done_state = "rejected" if result.action == "reject" else "applied"
    done = result.decided(done_state)
    kinds: dict[str, int] = {}
    for item in done:
        kinds[item.change.kind] = kinds.get(item.change.kind, 0) + 1
    head = f"{verb_done} {changes_accusative(len(done))}"
    if kinds:
        head += f": {kind_breakdown(kinds)}"
    lines = [head + "."]
    if result.ratings_moved or result.plans_moved:
        verb = "Перенесе" if result.dry_run else "Перенесено"
        lines.append(
            f"{verb} {ratings_word(result.ratings_moved)} і планів {result.plans_moved} "
            "на інші сторінки дисциплін."
        )
    lines.extend(_listed(done, limit))
    lines.extend(_left_out(result.outcomes, done, limit, dry_run=result.dry_run))
    return lines


def _listed(items: list[ChangeOutcome], limit: int) -> list[str]:
    lines: list[str] = []
    shown = items if limit <= 0 else items[:limit]
    for item in shown:
        lines.extend(
            f"  {line}" for line in change_lines(item.change, max_fields=4, with_state=False)
        )
    if len(items) > len(shown):
        lines.append(f"  … і ще {number(len(items) - len(shown))}. Усі: --limit 0.")
    return lines


def _left_out(
    outcomes: list[ChangeOutcome], done: list[ChangeOutcome], limit: int, *, dry_run: bool
) -> list[str]:
    done_ids = {item.change.pk for item in done}
    reasons: dict[str, list[ChangeOutcome]] = {}
    for item in outcomes:
        if item.change.pk in done_ids:
            continue
        reasons.setdefault(why_left(item), []).append(item)
    if not reasons:
        return ["Пропущено 0, чекають 0."]
    head = "Не увійде:" if dry_run else "Не увійшло:"
    lines = [head if outcomes else "Нічого не вибрано."]
    for reason, items in reasons.items():
        lines.append(f"  {changes_word(len(items))}: {reason}")
        ids = [item.change.pk for item in items]
        lines.append(f"    {_ids(ids, 12 if limit <= 0 else min(limit, 12))}")
    return lines


def left_reason(item: ChangeOutcome) -> tuple[str, str]:
    """Why a selected change did not apply: a stable code and words to act on."""
    if item.state == SyncChangeState.SUPERSEDED:
        reason = item.state_reason or "superseded"
        return reason, STATE_REASON_TEXT.get(reason, "неактуальна")
    if item.state == SyncChangeState.REJECTED:
        return "rejected", "уже відхилена"
    if item.state == SyncChangeState.APPLIED:
        return "already_applied", "уже застосована"
    if item.state == SyncChangeState.REVERTED:
        return "reverted", "уже відкочена"
    if item.waiting_on:
        return "waiting_on", "чекає на інші зміни (спершу застосуйте їх або вкажіть усю групу)"
    if item.change.kind in MAPPING_KINDS:
        return (
            "mapping_unanswered",
            "питання без відповіді: спершу дайте відповідь на /data або в консолі",
        )
    return "not_ready", "пропущено цього разу (рядок на сайті змінився або вибірку звужено)"


def why_left(item: ChangeOutcome) -> str:
    """Why a selected change did not apply, in words a newcomer can act on."""
    return left_reason(item)[1]


def journal_summary(entry: JournalEntry) -> str:
    """One line of «Журнал»: what the decision did and how much of it."""
    counts = entry.counts
    if entry.kind == "apply":
        summary = f"Застосовано {number(int(counts.get('applied') or 0))}"
        return _with_group(summary, entry.group)
    if entry.kind == "reject":
        summary = f"Відхилено {number(int(counts.get('rejected') or 0))}"
        return _with_group(summary, entry.group)
    if entry.kind == "revert":
        original = entry.reverts_id or 0
        return f"Відкочено #{original} ({number(int(counts.get('reverted') or 0))})"
    if entry.kind == "policy":
        label = POLICY_LABELS.get(str(counts.get("kind")), str(counts.get("kind")))
        mode = MODE_TEXT.get(str(counts.get("new_mode")), str(counts.get("new_mode")))
        return f"Правило: {label} → {mode}"
    if entry.kind == "answer":
        label = KIND_LABELS.get(str(counts.get("kind")), str(counts.get("kind")))
        return f"Відповідь: {label} → {counts.get('answer')}"
    if entry.kind == "decision":
        summary = DECISION_SUMMARY.get(str(counts.get("action")), "Рішення в UKMA Data")
        outcome = OUTCOME_TEXT.get(entry.outcome, "")
        if not outcome:
            return summary
        error = f": {entry.error}" if entry.error else ""
        return f"{summary} — {outcome}{error}"
    return entry.kind


def _with_group(summary: str, group: str | None) -> str:
    label = GROUP_LABELS.get(group or "")
    return f"{summary} ({label})" if label else summary


def journal_line(entry: JournalEntry) -> str:
    head = "—" if entry.kind in {"policy", "answer", "decision"} else f"рішення #{entry.id}"
    who = entry.who or "автоматично"
    marker = "відкочено" if entry.reverted else ""
    line = f"{head:<14}{journal_summary(entry):<36}{who:<16}{ago(entry.when)}"
    if marker:
        line += f"  {marker}"
    return line[:WIDTH]


def journal_json(entry: JournalEntry) -> dict[str, Any]:
    return {
        "id": entry.id,
        "entry": entry.kind,
        "who": entry.who,
        "when": entry.when,
        "counts": entry.counts,
        "outcome": entry.outcome,
        "approval_id": entry.approval_id,
        "reverts_id": entry.reverts_id,
        "group": entry.group,
        "revertible": entry.revertible,
        "revert_reason": entry.revert_reason,
        "error": entry.error,
    }
