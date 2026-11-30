from django.db import migrations

# Roles are server-wide, so another database may have created it or still use it
CREATE_READER = """
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'analytics_reader') THEN
        CREATE ROLE analytics_reader NOLOGIN;
    END IF;
END
$$;
GRANT USAGE ON SCHEMA analytics TO analytics_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA analytics TO analytics_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA analytics GRANT SELECT ON TABLES TO analytics_reader;
"""

REVOKE_READER = "DROP OWNED BY analytics_reader;"

# Views call functions with the caller's rights, and the reader cannot read this table
DEFINER_IS_EXCLUDED = """
CREATE OR REPLACE FUNCTION analytics.is_excluded(user_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.rating_app_excludedaccount x WHERE x.user_id = $1)
$$;
REVOKE EXECUTE ON FUNCTION analytics.is_excluded(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION analytics.is_excluded(integer) TO analytics_reader;
"""

INVOKER_IS_EXCLUDED = """
CREATE OR REPLACE FUNCTION analytics.is_excluded(user_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
    SELECT EXISTS (SELECT 1 FROM rating_app_excludedaccount x WHERE x.user_id = $1)
$$;
GRANT EXECUTE ON FUNCTION analytics.is_excluded(integer) TO PUBLIC;
"""


class Migration(migrations.Migration):
    dependencies = [
        ("rating_app", "0049_analytics_views"),
    ]

    operations = [
        migrations.RunSQL(CREATE_READER, reverse_sql=REVOKE_READER),
        migrations.RunSQL(DEFINER_IS_EXCLUDED, reverse_sql=INVOKER_IS_EXCLUDED),
    ]
