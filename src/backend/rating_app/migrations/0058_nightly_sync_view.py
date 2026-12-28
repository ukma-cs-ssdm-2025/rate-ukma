from django.db import migrations

# One row per job of rating_app/scheduler/jobs.py that is switched on, for the
# alert in infra/deploy/parser/grafana/rules.tf. A run counts as a success only
# when its automatic apply, the approval with no user, did not fail either.
NIGHTLY_SYNC = """
CREATE VIEW analytics.nightly_sync AS
SELECT
    job.source,
    switch.modified AS switched_on_at,
    (
        SELECT max(run.started_at)
        FROM rating_app_syncrun run
        WHERE run.source = job.source
          AND run.status = 'succeeded'
          AND NOT EXISTS (
              SELECT 1
              FROM rating_app_syncapproval approval
              WHERE approval.run_id = run.id
                AND approval.user_id IS NULL
                AND approval.outcome IN ('started', 'failed')
          )
    ) AS last_success_at
FROM (
    VALUES
        ('teachers', NULL),
        ('catalog', 'catalog_sync_proposals'),
        ('enrollments', 'enrollments_sync')
) AS job (source, switch_name)
LEFT JOIN waffle_switch switch ON switch.name = job.switch_name
WHERE job.switch_name IS NULL OR switch.active;
"""


class Migration(migrations.Migration):
    dependencies = [
        ("rating_app", "0057_new_enrollments_auto"),
        ("waffle", "0004_update_everyone_nullbooleanfield"),
    ]

    operations = [
        migrations.RunSQL(NIGHTLY_SYNC, reverse_sql="DROP VIEW analytics.nightly_sync;"),
    ]
