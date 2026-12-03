from django.db import migrations

VISIT_TO_REVIEW = """
CREATE VIEW analytics.visit_to_review AS
WITH event AS (
    SELECT
        e.user_id,
        e.created_at,
        -- An edit opens the form but saves no new review
        e.name = 'rating_form_opened' AND NOT EXISTS (
            SELECT 1
            FROM rating_app_rating r
            JOIN rating_app_courseoffering o ON o.id = r.course_offering_id
            JOIN rating_app_student st ON st.id = r.student_id
            WHERE st.user_id = e.user_id
              AND o.course_id = e.course_id
              AND r.created_at < e.created_at
        ) AS opens_new_review,
        CASE
            WHEN e.created_at - lag(e.created_at) OVER w <= interval '30 minutes' THEN 0
            ELSE 1
        END AS starts_session
    FROM rating_app_productevent e
    WHERE NOT analytics.is_excluded(e.user_id)
    WINDOW w AS (PARTITION BY e.user_id ORDER BY e.created_at)
),
numbered AS (
    SELECT *, sum(starts_session) OVER (PARTITION BY user_id ORDER BY created_at) AS session
    FROM event
),
session AS (
    SELECT
        user_id,
        min(created_at) AS started_at,
        max(created_at) AS last_event_at,
        bool_or(opens_new_review) AS reached_form
    FROM numbered
    GROUP BY user_id, session
),
counted AS (
    SELECT
        date_trunc('month', s.started_at AT TIME ZONE 'UTC')::date AS month,
        s.reached_form,
        EXISTS (
            SELECT 1
            FROM rating_app_rating r
            JOIN rating_app_student st ON st.id = r.student_id
            WHERE st.user_id = s.user_id
              AND r.created_at >= s.started_at
              AND r.created_at <= s.last_event_at + interval '30 minutes'
        ) AS reviewed
    FROM session s
)
SELECT
    month,
    count(*) AS sessions,
    count(*) FILTER (WHERE reached_form) AS sessions_with_form,
    count(*) FILTER (WHERE reviewed) AS sessions_with_review,
    round(count(*) FILTER (WHERE reviewed)::numeric / count(*), 4) AS share_of_sessions,
    round(
        count(*) FILTER (WHERE reviewed AND reached_form)::numeric
            / nullif(count(*) FILTER (WHERE reached_form), 0),
        4
    ) AS share_of_form_sessions
FROM counted
GROUP BY month
ORDER BY month;
"""

REACH = """
CREATE VIEW analytics.reach AS
WITH first_review AS (
    SELECT o.course_id, min(r.created_at) AS reviewed_at
    FROM rating_app_rating r
    JOIN rating_app_courseoffering o ON o.id = r.course_offering_id
    JOIN rating_app_student st ON st.id = r.student_id
    WHERE NOT analytics.is_excluded(st.user_id)
    GROUP BY o.course_id
),
page_view AS (
    SELECT e.user_id, e.page, e.course_id, e.created_at
    FROM rating_app_productevent e
    WHERE e.name = 'page_view'
      AND NOT analytics.is_excluded(e.user_id)
)
SELECT
    count(DISTINCT v.user_id) AS users,
    count(DISTINCT v.user_id) FILTER (WHERE f.reviewed_at < v.created_at) AS reached_review,
    round(
        count(DISTINCT v.user_id) FILTER (WHERE f.reviewed_at < v.created_at)::numeric
            / nullif(count(DISTINCT v.user_id), 0),
        4
    ) AS share
FROM page_view v
LEFT JOIN first_review f ON f.course_id = v.course_id AND v.page = '/courses/$courseId';
"""

UNCOVERED_DEMAND = """
CREATE VIEW analytics.uncovered_demand AS
SELECT
    c.id AS course_id,
    c.title,
    count(DISTINCT e.user_id) AS viewers
FROM rating_app_productevent e
JOIN rating_app_course c ON c.id = e.course_id
WHERE e.name = 'page_view'
  AND e.page = '/courses/$courseId'
  AND NOT analytics.is_excluded(e.user_id)
  AND NOT EXISTS (
      SELECT 1
      FROM rating_app_rating r
      JOIN rating_app_courseoffering o ON o.id = r.course_offering_id
      JOIN rating_app_student st ON st.id = r.student_id
      WHERE o.course_id = c.id
        AND NOT analytics.is_excluded(st.user_id)
  )
GROUP BY c.id, c.title
ORDER BY viewers DESC, c.title;
"""

VIEWS = {
    "visit_to_review": VISIT_TO_REVIEW,
    "reach": REACH,
    "uncovered_demand": UNCOVERED_DEMAND,
}


class Migration(migrations.Migration):
    dependencies = [
        ("rating_app", "0051_product_event"),
    ]

    operations = [
        migrations.RunSQL(sql, reverse_sql=f"DROP VIEW analytics.{name};")
        for name, sql in VIEWS.items()
    ]
