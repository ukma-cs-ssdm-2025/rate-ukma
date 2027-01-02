from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

from django.db import ProgrammingError, connection, transaction

import pytest
from freezegun import freeze_time
from waffle.models import Switch

from rating_app.ioc_container.services import rating_service, semester_service
from rating_app.models import (
    ProductEvent,
    Rating,
    SignIn,
    SyncApprovalOutcome,
    SyncRun,
    SyncRunStatus,
    SyncSource,
)
from rating_app.models.choices import (
    EducationLevel,
    EnrollmentStatus,
    ProductEventName,
    RatingFormSource,
    SemesterTerm,
)
from rating_app.scheduler.jobs import JOBS
from rating_app.sync.constants import ENROLLMENTS_SWITCH_NAME, SWITCH_NAME

COURSE_PAGE = "/courses/$courseId"

BOUNDARY_DATES = [
    date(2025, 1, 1),
    date(2025, 2, 28),
    date(2025, 3, 1),
    date(2025, 4, 30),
    date(2025, 5, 1),
    date(2025, 5, 31),
    date(2025, 6, 1),
    date(2025, 8, 31),
    date(2025, 9, 1),
    date(2025, 10, 31),
    date(2025, 11, 1),
    date(2025, 12, 31),
]

PERSONAL_COLUMNS = {
    "id",
    "user_id",
    "student_id",
    "email",
    "username",
    "first_name",
    "last_name",
    "patronymic",
    "comment",
}


def _today() -> date:
    return datetime.now(UTC).date()


def _noon(day: date) -> datetime:
    return datetime.combine(day, time(12), tzinfo=UTC)


def _rows(view: str) -> list[dict]:
    with connection.cursor() as cursor:
        cursor.execute(f"SELECT * FROM analytics.{view}")
        columns = [column[0] for column in cursor.description]
        return [dict(zip(columns, row, strict=True)) for row in cursor.fetchall()]


def _value(sql: str, params: list):
    with connection.cursor() as cursor:
        cursor.execute(sql, params)
        return cursor.fetchone()[0]


@pytest.fixture
def make_review(rating_factory):
    def make(on: date | None = None, at: datetime | None = None, **kwargs):
        review = rating_factory(**kwargs)
        if on is not None:
            at = _noon(on)
        if at is not None:
            # auto_now_add overwrites a value passed on create
            Rating.objects.filter(pk=review.pk).update(created_at=at)
        return review

    return make


@pytest.fixture
def make_sign_in(sign_in_factory):
    def make(user, on: date):
        sign_in = sign_in_factory(user=user)
        SignIn.objects.filter(pk=sign_in.pk).update(signed_in_at=_noon(on))

    return make


@pytest.fixture
def make_event(product_event_factory):
    def make(user, at: datetime, **kwargs):
        event = product_event_factory(user=user, **kwargs)
        ProductEvent.objects.filter(pk=event.pk).update(created_at=at)

    return make


@pytest.fixture
def open_semester(semester_factory):
    return semester_factory(year=_today().year - 2, term=SemesterTerm.FALL)


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
@pytest.mark.parametrize("today", BOUNDARY_DATES)
def test_rating_opens_on_matches_rating_service_when_today_is_a_boundary(semester_factory, today):
    semesters = [
        semester_factory(year=year, term=term)
        for year in (2024, 2025, 2026)
        for term in SemesterTerm
    ]

    with freeze_time(today):
        in_python = {
            (s.year, s.term): rating_service().is_semester_open_for_rating(s) for s in semesters
        }
    in_sql = {
        (s.year, s.term): _value(
            "SELECT %s >= analytics.rating_opens_on(%s, %s)", [today, s.year, s.term]
        )
        for s in semesters
    }

    assert in_sql == in_python


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
@pytest.mark.parametrize("today", BOUNDARY_DATES)
def test_academic_year_on_matches_semester_service_when_today_is_a_boundary(today):
    with freeze_time(today):
        in_python = semester_service().get_current_academic_year_start()

    assert _value("SELECT analytics.academic_year_on(%s)", [today]) == in_python


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_semester_academic_year_matches_semester_service():
    semesters = [(year, term) for year in (2024, 2025) for term in SemesterTerm]

    in_sql = [
        _value("SELECT analytics.semester_academic_year(%s, %s)", [year, term])
        for year, term in semesters
    ]

    assert in_sql == [
        semester_service().get_academic_year_start(year, term) for year, term in semesters
    ]


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_analytics_views_expose_no_personal_columns():
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT column_name FROM information_schema.columns WHERE table_schema = 'analytics'"
        )
        columns = {row[0] for row in cursor.fetchall()}

    assert columns
    assert not columns & PERSONAL_COLUMNS


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_analytics_reader_reads_every_view_and_no_table(excluded_account_factory):
    # A view calls is_excluded only for the rows it reads
    excluded_account_factory()
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT table_name FROM information_schema.views WHERE table_schema = 'analytics'"
        )
        views = [row[0] for row in cursor.fetchall()]
        cursor.execute("SET LOCAL ROLE analytics_reader")

        for view in views:
            cursor.execute(f"SELECT * FROM analytics.{view}")

        for table in ("auth_user", "rating_app_rating", "rating_app_excludedaccount"):
            with pytest.raises(ProgrammingError, match="permission denied"), transaction.atomic():
                cursor.execute(f"SELECT 1 FROM {table}")

    assert views


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_coverage_counts_newest_year_courses_with_a_review_from_any_year(
    semester_factory,
    course_factory,
    course_offering_factory,
    student_factory,
    excluded_account_factory,
    make_review,
):
    newest_autumn = semester_factory(year=2031, term=SemesterTerm.FALL)
    newest_spring = semester_factory(year=2032, term=SemesterTerm.SPRING)
    older = semester_factory(year=2030, term=SemesterTerm.FALL)
    reviewed = course_factory()
    unreviewed = course_factory()
    not_offered = course_factory()
    course_offering_factory(course=reviewed, semester=newest_autumn)
    reviewed_before = course_offering_factory(course=reviewed, semester=older)
    unreviewed_now = course_offering_factory(course=unreviewed, semester=newest_spring)
    not_offered_before = course_offering_factory(course=not_offered, semester=older)
    make_review(course_offering=reviewed_before)
    make_review(course_offering=not_offered_before)
    excluded = excluded_account_factory()
    make_review(course_offering=unreviewed_now, student=student_factory(user=excluded.user))

    rows = _rows("coverage")

    assert rows == [
        {
            "academic_year": 2031,
            "courses_available": 2,
            "courses_covered": 1,
            "share": Decimal("0.5000"),
        }
    ]


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_authors_counts_only_accounts_that_can_rate(
    semester_factory,
    open_semester,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    excluded_account_factory,
    make_review,
):
    future = semester_factory(year=_today().year + 1, term=SemesterTerm.FALL)
    open_offering = course_offering_factory(semester=open_semester)
    author = student_factory(with_user=True)
    reader = student_factory(with_user=True)
    not_open_yet = student_factory(with_user=True)
    dropped = student_factory(with_user=True)
    excluded = student_factory(user=excluded_account_factory().user)
    for student in (author, reader, excluded):
        enrollment_factory(student=student, offering=open_offering)
    enrollment_factory(student=not_open_yet, offering=course_offering_factory(semester=future))
    enrollment_factory(student=dropped, offering=open_offering, status=EnrollmentStatus.DROPPED)
    make_review(student=author, course_offering=open_offering)

    rows = _rows("authors")

    assert rows == [{"accounts_that_can_rate": 2, "authors": 1, "share": Decimal("0.5000")}]


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_first_review_counts_days_from_when_the_account_could_rate(
    open_semester,
    course_offering_factory,
    user_factory,
    student_factory,
    enrollment_factory,
    excluded_account_factory,
    make_review,
):
    joined_on = _today() - timedelta(days=40)
    offering = course_offering_factory(semester=open_semester)
    writer = student_factory(user=user_factory(date_joined=_noon(joined_on)))
    silent = student_factory(user=user_factory(date_joined=_noon(joined_on)))
    dropped = student_factory(user=user_factory(date_joined=_noon(joined_on)))
    excluded_user = excluded_account_factory(user=user_factory(date_joined=_noon(joined_on))).user
    excluded = student_factory(user=excluded_user)
    for student in (writer, silent, excluded):
        enrollment_factory(student=student, offering=offering)
    enrollment_factory(student=dropped, offering=offering, status=EnrollmentStatus.DROPPED)
    make_review(student=writer, course_offering=offering, on=joined_on + timedelta(days=3))
    make_review(student=excluded, course_offering=offering, on=joined_on + timedelta(days=1))

    rows = _rows("first_review")

    assert len({row["rating_period"] for row in rows}) == 1
    assert {row["accounts"] for row in rows} == {2}
    by_day = {row["day"]: row["with_first_review"] for row in rows}
    assert max(by_day) == 40
    assert (by_day[2], by_day[3], by_day[40]) == (0, 1, 1)


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_first_review_starts_the_clock_when_rating_opens_after_registration(
    semester_factory,
    open_semester,
    course_offering_factory,
    user_factory,
    student_factory,
    enrollment_factory,
    make_review,
):
    opens_on = date(_today().year - 1, 3, 1)
    offering = course_offering_factory(
        semester=semester_factory(year=opens_on.year, term=SemesterTerm.SPRING)
    )
    early = student_factory(user=user_factory(date_joined=_noon(opens_on - timedelta(days=90))))
    enrollment_factory(student=early, offering=offering)
    make_review(student=early, course_offering=offering, on=opens_on + timedelta(days=2))
    recent = student_factory(user=user_factory(date_joined=_noon(_today() - timedelta(days=40))))
    enrollment_factory(student=recent, offering=course_offering_factory(semester=open_semester))

    rows = _rows("first_review")

    early_group = {
        row["day"]: row["with_first_review"] for row in rows if row["rating_period"] == opens_on
    }
    assert (early_group[1], early_group[2]) == (0, 1)
    last_day = {}
    for row in rows:
        last_day[row["rating_period"]] = max(last_day.get(row["rating_period"], 0), row["day"])
    assert sorted(last_day.values()) == [40, (_today() - opens_on).days]


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_habit_counts_authors_still_studying_once_their_next_period_has_ended(
    semester_factory,
    course_offering_factory,
    student_factory,
    enrollment_factory,
    excluded_account_factory,
    make_review,
):
    today = _today()
    first_review_on = today - timedelta(days=730)
    recent_semesters = [
        semester_factory(year=year, term=term)
        for year in range(today.year - 4, today.year + 1)
        for term in (SemesterTerm.SPRING, SemesterTerm.FALL)
    ]
    long_ago = semester_factory(year=today.year - 8, term=SemesterTerm.FALL)
    period_now = _value("SELECT analytics.rating_period_start(analytics.today())", [])
    again = student_factory(with_user=True)
    once = student_factory(with_user=True)
    left = student_factory(with_user=True)
    next_period_running = student_factory(with_user=True)
    excluded = student_factory(user=excluded_account_factory().user)
    for student in (again, once, next_period_running, excluded):
        for semester in recent_semesters:
            enrollment_factory(student=student, offering=course_offering_factory(semester=semester))
    enrollment_factory(student=left, offering=course_offering_factory(semester=long_ago))
    for student in (again, once, once, left, excluded):
        make_review(student=student, course_offering=course_offering_factory(), on=first_review_on)
    for student in (again, excluded):
        make_review(
            student=student,
            course_offering=course_offering_factory(),
            on=today - timedelta(days=400),
        )
    make_review(
        student=next_period_running,
        course_offering=course_offering_factory(),
        on=period_now - timedelta(days=1),
    )

    rows = _rows("habit")

    assert rows == [{"authors": 2, "wrote_again": 1, "share": Decimal("0.5000")}]


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_substance_takes_median_length_over_reviews_with_text(
    student_factory, excluded_account_factory, make_review
):
    for comment in ("", "   ", "abc", "abcdefg"):
        make_review(comment=comment)
    excluded = student_factory(user=excluded_account_factory().user)
    make_review(student=excluded, comment="a much longer review text")

    rows = _rows("substance")

    assert rows == [
        {
            "reviews": 4,
            "reviews_with_text": 2,
            "share_with_text": Decimal("0.5000"),
            "median_text_length": 5.0,
        }
    ]


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_anonymous_share_groups_reviews_by_month(
    student_factory, excluded_account_factory, make_review
):
    make_review(on=date(2026, 1, 15), is_anonymous=True)
    make_review(on=date(2026, 1, 20), is_anonymous=False)
    make_review(on=date(2026, 2, 10), is_anonymous=True)
    excluded = student_factory(user=excluded_account_factory().user)
    make_review(student=excluded, on=date(2026, 1, 25), is_anonymous=True)

    rows = _rows("anonymous_share")

    assert rows == [
        {
            "month": date(2026, 1, 1),
            "reviews": 2,
            "anonymous_reviews": 1,
            "share": Decimal("0.5000"),
        },
        {
            "month": date(2026, 2, 1),
            "reviews": 1,
            "anonymous_reviews": 1,
            "share": Decimal("1.0000"),
        },
    ]


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_student_reach_counts_students_of_the_academic_year_in_progress(
    semester_factory,
    course_offering_factory,
    speciality_factory,
    user_factory,
    student_factory,
    enrollment_factory,
    excluded_account_factory,
):
    academic_year = semester_service().get_current_academic_year_start()
    current = course_offering_factory(
        semester=semester_factory(year=academic_year, term=SemesterTerm.FALL)
    )
    previous = course_offering_factory(
        semester=semester_factory(year=academic_year - 1, term=SemesterTerm.FALL)
    )
    speciality = speciality_factory()
    with_account = student_factory(with_user=True, speciality=speciality)
    without_account = student_factory(speciality=speciality, education_level=EducationLevel.MASTER)
    left = student_factory(with_user=True)
    dropped = student_factory(with_user=True)
    excluded = student_factory(user=excluded_account_factory().user)
    enrollment_factory(student=with_account, offering=current)
    enrollment_factory(student=excluded, offering=current)
    enrollment_factory(student=without_account, offering=current)
    enrollment_factory(student=left, offering=previous)
    enrollment_factory(student=dropped, offering=current, status=EnrollmentStatus.DROPPED)
    user_factory()
    excluded_account_factory()

    rows = _rows("student_reach")

    assert sorted(
        (
            row["split"],
            row["name"] or "",
            row["students"],
            row["accounts"],
            row["unlinked_accounts"],
        )
        for row in rows
    ) == [
        ("all", "", 2, 1, 1),
        ("degree", EducationLevel.BACHELOR.value, 1, 1, None),
        ("degree", EducationLevel.MASTER.value, 1, 0, None),
        ("faculty", speciality.faculty.name, 2, 1, None),
    ]


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_return_active_30d_splits_active_users_into_new_and_returning(
    user_factory, excluded_account_factory
):
    now = datetime.now(UTC)
    user_factory(date_joined=now - timedelta(days=5), last_login=now - timedelta(days=5))
    user_factory(date_joined=now - timedelta(days=100), last_login=now - timedelta(days=2))
    user_factory(date_joined=now - timedelta(days=100), last_login=now - timedelta(days=40))
    excluded_account_factory(user=user_factory(last_login=now - timedelta(days=1)))

    rows = _rows("return_active_30d")

    assert rows == [
        {"active_users": 2, "returning_users": 1, "new_users": 1, "registered_users": 3}
    ]


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_return_retention_counts_returns_in_each_account_own_30_day_periods(
    user_factory, make_sign_in, excluded_account_factory
):
    # On the 30n-th day the last joiner's period n is still running, while an
    # earlier joiner in the same month has finished it
    days_since_last = next(d for d in (120, 150, 180) if (_today() - timedelta(days=d)).day != 1)
    joined_last = _today() - timedelta(days=days_since_last)
    joined_on = joined_last.replace(day=1)
    returns_twice = user_factory(date_joined=_noon(joined_on))
    never_returns = user_factory(date_joined=_noon(joined_on))
    joins_later = user_factory(date_joined=_noon(joined_last))
    joined_before_log = user_factory(date_joined=_noon(joined_on - timedelta(days=10)))
    excluded = excluded_account_factory(user=user_factory(date_joined=_noon(joined_on))).user
    for user in (returns_twice, never_returns, excluded):
        make_sign_in(user, joined_on)
    make_sign_in(never_returns, joined_on)
    make_sign_in(joins_later, joined_last)
    for days in (5, 40):
        make_sign_in(returns_twice, joined_on + timedelta(days=days))
    make_sign_in(joined_before_log, joined_on + timedelta(days=5))
    make_sign_in(excluded, joined_on + timedelta(days=5))

    rows = _rows("return_retention")

    assert [row["period"] for row in rows] == list(range(1, days_since_last // 30))
    assert {(row["cohort_month"], row["joined_from"], row["users"]) for row in rows} == {
        (joined_on, joined_on, 3)
    }
    returned = {row["period"]: row["returned_users"] for row in rows}
    assert (returned[1], returned[2], returned[3]) == (1, 1, 0)


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_visit_to_review_counts_sessions_split_by_a_30_minute_gap(
    user_factory,
    student_factory,
    course_offering_factory,
    excluded_account_factory,
    make_event,
    make_review,
):
    def at(day: int, hour: int, minute: int = 0) -> datetime:
        return datetime(2026, 1, day, hour, minute, tzinfo=UTC)

    def open_form(user, when: datetime):
        make_event(
            user,
            when,
            name=ProductEventName.RATING_FORM_OPENED,
            source=RatingFormSource.COURSE_PAGE,
        )

    reviewer = student_factory(with_user=True)
    reader = user_factory()
    excluded = student_factory(user=excluded_account_factory().user)
    make_event(reviewer.user, at(10, 10))
    open_form(reviewer.user, at(10, 10, 20))
    make_event(reviewer.user, at(10, 10, 50))
    make_review(student=reviewer, at=at(10, 11, 20))
    make_event(reviewer.user, at(10, 11, 30))
    open_form(reviewer.user, at(10, 11, 35))
    make_review(student=reviewer, at=at(10, 12, 30))
    make_event(reader, datetime(2026, 2, 3, 9, tzinfo=UTC))
    open_form(excluded.user, at(12, 10))
    make_review(student=excluded, at=at(12, 10, 5))
    editor = student_factory(with_user=True)
    edited = course_offering_factory()
    make_review(student=editor, course_offering=edited, at=at(1, 9))
    make_event(
        editor.user,
        at(15, 10),
        name=ProductEventName.RATING_EDIT_OPENED,
        source=RatingFormSource.MY_RATINGS,
        course=edited.course,
    )
    without_form = student_factory(with_user=True)
    make_event(without_form.user, at(20, 10))
    make_review(student=without_form, at=at(20, 10, 10))

    rows = _rows("visit_to_review")

    assert rows == [
        {
            "month": date(2026, 1, 1),
            "sessions": 4,
            "sessions_with_form": 2,
            "sessions_with_review": 2,
            "share_of_sessions": Decimal("0.5000"),
            "share_of_form_sessions": Decimal("0.5000"),
        },
        {
            "month": date(2026, 2, 1),
            "sessions": 1,
            "sessions_with_form": 0,
            "sessions_with_review": 0,
            "share_of_sessions": Decimal("0.0000"),
            "share_of_form_sessions": None,
        },
    ]


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_reach_counts_course_page_views_after_the_course_got_a_review(
    user_factory,
    course_factory,
    course_offering_factory,
    student_factory,
    excluded_account_factory,
    make_event,
    make_review,
):
    reviewed = course_factory()
    reviewed_later = course_factory()
    reviewed_by_excluded = course_factory()
    excluded = excluded_account_factory().user
    make_review(course_offering=course_offering_factory(course=reviewed), on=date(2026, 1, 10))
    make_review(
        course_offering=course_offering_factory(course=reviewed_later), on=date(2026, 1, 20)
    )
    make_review(
        course_offering=course_offering_factory(course=reviewed_by_excluded),
        student=student_factory(user=excluded),
        on=date(2026, 1, 10),
    )
    reached = user_factory()
    too_early = user_factory()
    elsewhere = user_factory()
    make_event(reached, _noon(date(2026, 1, 11)), page=COURSE_PAGE, course=reviewed)
    make_event(too_early, _noon(date(2026, 1, 15)), page=COURSE_PAGE, course=reviewed_later)
    make_event(too_early, _noon(date(2026, 1, 15)), page=COURSE_PAGE, course=reviewed_by_excluded)
    make_event(elsewhere, _noon(date(2026, 1, 11)), page="/my-ratings", course=reviewed)
    make_event(
        elsewhere,
        _noon(date(2026, 1, 11)),
        name=ProductEventName.RATING_FORM_OPENED,
        page=COURSE_PAGE,
        course=reviewed,
        source=RatingFormSource.COURSE_PAGE,
    )
    make_event(excluded, _noon(date(2026, 1, 11)), page=COURSE_PAGE, course=reviewed)

    rows = _rows("reach")

    assert rows == [{"users": 3, "reached_review": 1, "share": Decimal("0.3333")}]


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_uncovered_demand_ranks_courses_without_a_review_by_viewers(
    user_factory,
    course_factory,
    course_offering_factory,
    student_factory,
    excluded_account_factory,
    make_event,
    make_review,
):
    popular = course_factory(title="Popular")
    reviewed_by_excluded = course_factory(title="Reviewed by excluded")
    reviewed_after_view = course_factory(title="Reviewed after view")
    course_factory(title="Never viewed")
    opened_from_prompt = course_factory(title="Opened from prompt")
    excluded = excluded_account_factory().user
    first, second, third = user_factory(), user_factory(), user_factory()
    make_event(
        first,
        _noon(date(2026, 1, 5)),
        name=ProductEventName.RATING_FORM_OPENED,
        page=COURSE_PAGE,
        course=opened_from_prompt,
        source=RatingFormSource.RATE_NEXT,
    )
    make_event(first, _noon(date(2026, 1, 5)), page="/my-ratings", course=opened_from_prompt)
    for user in (first, first, second, excluded):
        make_event(user, _noon(date(2026, 1, 5)), page=COURSE_PAGE, course=popular)
    make_event(third, _noon(date(2026, 1, 5)), page=COURSE_PAGE, course=reviewed_by_excluded)
    for user in (first, second, third):
        make_event(user, _noon(date(2026, 1, 5)), page=COURSE_PAGE, course=reviewed_after_view)
    make_review(
        course_offering=course_offering_factory(course=reviewed_after_view), on=date(2026, 1, 6)
    )
    make_review(
        course_offering=course_offering_factory(course=reviewed_by_excluded),
        student=student_factory(user=excluded),
    )

    rows = _rows("uncovered_demand")

    assert rows == [
        {"course_id": popular.id, "title": "Popular", "viewers": 2},
        {"course_id": reviewed_by_excluded.id, "title": "Reviewed by excluded", "viewers": 1},
    ]


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_product_menu_use_counts_people_and_clicks_per_action(
    user_factory, excluded_account_factory, product_event_factory
):
    reader, visitor = user_factory(), user_factory()
    excluded = excluded_account_factory().user
    opened, went = ProductEventName.PRODUCT_MENU_OPENED, ProductEventName.SCHEDULE_OPENED
    for user, name in [
        (reader, opened),
        (reader, opened),
        (visitor, opened),
        (visitor, went),
        (visitor, ProductEventName.PAGE_VIEW),
        (excluded, went),
    ]:
        product_event_factory(user=user, name=name)

    assert _rows("product_menu_use") == [
        {"action": "product_menu_opened", "users": 2, "clicks": 3},
        {"action": "schedule_opened", "users": 1, "clicks": 1},
    ]


@pytest.fixture
def make_run(sync_run_factory):
    def make(source: str, at: datetime, status: str = SyncRunStatus.SUCCEEDED):
        run = sync_run_factory(source=source, status=status)
        SyncRun.objects.filter(pk=run.pk).update(started_at=at)
        return run

    return make


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_nightly_sync_lists_every_scheduler_job_that_is_switched_on():
    assert [row["source"] for row in _rows("nightly_sync")] == [SyncSource.TEACHERS]

    catalog = Switch.objects.create(name=SWITCH_NAME, active=True)
    Switch.objects.create(name=ENROLLMENTS_SWITCH_NAME, active=True)
    rows = {row["source"]: row for row in _rows("nightly_sync")}

    assert set(rows) == set(SyncSource.values)
    assert len(rows) == len(JOBS)
    assert rows[SyncSource.TEACHERS]["switched_on_at"] is None
    assert rows[SyncSource.CATALOG]["switched_on_at"] == catalog.modified

    catalog.active = False
    catalog.save()
    assert SyncSource.CATALOG not in {row["source"] for row in _rows("nightly_sync")}


@pytest.mark.django_db
@pytest.mark.integration
@pytest.mark.postgres
def test_nightly_sync_counts_a_run_only_when_it_and_its_automatic_apply_succeeded(
    make_run, sync_approval_factory, user_factory
):
    nights = [datetime(2026, 1, day, 2, tzinfo=UTC) for day in range(1, 7)]

    def last_success() -> datetime | None:
        (row,) = _rows("nightly_sync")
        return row["last_success_at"]

    make_run(SyncSource.CATALOG, nights[5])
    assert last_success() is None

    first = make_run(SyncSource.TEACHERS, nights[0])
    sync_approval_factory(run=first, outcome=SyncApprovalOutcome.APPLIED)
    sync_approval_factory(run=first, outcome=SyncApprovalOutcome.FAILED, user=user_factory())
    assert last_success() == nights[0]

    make_run(SyncSource.TEACHERS, nights[1], SyncRunStatus.FAILED)
    make_run(SyncSource.TEACHERS, nights[2], SyncRunStatus.RUNNING)
    for night, outcome in (
        (nights[3], SyncApprovalOutcome.FAILED),
        (nights[4], SyncApprovalOutcome.STARTED),
    ):
        run = make_run(SyncSource.TEACHERS, night)
        sync_approval_factory(run=run, outcome=SyncApprovalOutcome.APPLIED)
        sync_approval_factory(run=run, outcome=outcome)
    assert last_success() == nights[0]
