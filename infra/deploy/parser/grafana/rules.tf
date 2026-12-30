# Every alert, keyed by its anchor in docs/runbooks/parser-alerts.md.
# title is the rule's name, which notifications group by. The message shows the other texts:
#   summary: what broke, the same for every source or pod, so it holds no labels
#   item:    what it broke for, one line per alert, firing or resolved
#   action:  what to do, from the alert's runbook entry
#   fixed:   the resolved text of an alert that ends because the problem is gone
#   cleared: the resolved text of an alert that can end just because time passed. It says what is true and claims no fix
# Each alert has either fixed or cleared.
# logs is optional: the panel in logs.tf that the message links to.
# Notifications carry names, ids and counts only: log queries count lines and never quote them.
# service says whose alert it is: ukma-data, unless the alert sets rate-ukma.
# cluster="parser-live" is the label Alloy adds (k8s/platform/monitoring/config.alloy).
locals {
  # saz-courses:2026-27 becomes САЗ 2026-27, smart-ukma becomes smart.ukma, and smart-ukma:2026-09-01 (one run) becomes smart.ukma 2026-09-01.
  # Any other source keeps its raw name.
  source_name = "{{ $labels.source_part | reReplaceAll `^saz-courses:` `САЗ ` | reReplaceAll `^smart-ukma:` `smart.ukma ` | reReplaceAll `^smart-ukma$` `smart.ukma` }}"

  alert_specs = {
    # Crawls

    run-failed = {
      group     = "crawl"
      title     = "Crawl run failed"
      logs      = "runs"
      severity  = "warning"
      expr      = <<-EOT
        time() - max by (source_part) (cnpg_parser_runs_last_finished{cluster="parser-live", status="failed"} > 0)
      EOT
      operator  = "lt"
      threshold = var.thresholds.failed_run_hours * 3600
      summary   = "A crawl run failed in the last ${var.thresholds.failed_run_hours} h"
      item      = local.source_name
      action    = "check the sign-in first: if it failed, the crawls need a restart only when the worker's log says \"Crawling stopped until the worker restarts\". If it worked, read the run's report and the worker's \"Page failed\" log lines. In every other case the next crawl tries again by itself."
      cleared   = "No failed crawl run in the last ${var.thresholds.failed_run_hours} h"
    }

    daily-source-stale = {
      group     = "crawl"
      title     = "Daily source is stale"
      severity  = "critical"
      expr      = <<-EOT
        max by (source_part) (cnpg_parser_freshness_age_seconds{cluster="parser-live", tier="daily"})
      EOT
      operator  = "gt"
      threshold = var.thresholds.daily_stale_hours * 3600
      no_data   = "KeepLast"
      summary   = "Data has not updated for over ${var.thresholds.daily_stale_hours} h"
      item      = local.source_name
      action    = "check that the worker runs, that it could sign in, and whether its runs fail."
      fixed     = "Data updated again"
    }

    older-year-stale = {
      group     = "crawl"
      title     = "Older academic year is stale"
      severity  = "warning"
      expr      = <<-EOT
        max by (source_part) (cnpg_parser_freshness_age_seconds{cluster="parser-live", tier="rotation"})
      EOT
      operator  = "gt"
      threshold = var.thresholds.rotation_stale_days * 86400
      no_data   = "KeepLast"
      summary   = "An older academic year has not updated for over ${var.thresholds.rotation_stale_days} days"
      item      = local.source_name
      action    = "check that year's latest run."
      fixed     = "The older academic year updated again"
    }

    crawl-stalled = {
      group     = "crawl"
      title     = "Crawl is stalled"
      logs      = "runs"
      severity  = "warning"
      expr      = <<-EOT
        max(cnpg_parser_active_run_since_last_page{cluster="parser-live"})
      EOT
      operator  = "gt"
      threshold = var.thresholds.stalled_crawl_minutes * 60
      summary   = "A crawl is stuck: no page finished for over ${var.thresholds.stalled_crawl_minutes} min"
      item      = "Running crawl"
      action    = "check the worker's logs and the database."
      cleared   = "No stuck crawl is reported now"
    }

    # Logs

    sign-in-failed = {
      group      = "logs"
      title      = "Source sign-in failed"
      logs       = "runs"
      severity   = "critical"
      datasource = "loki"
      # 1 when a source's last sign-in failed, 0 when it worked.
      # A failure the site caused after Microsoft accepted the account logs "waits for the next crawl", and the worker tries again by itself.
      # An hour after that log line the query finds nothing, and the alert keeps its state until the next sign-in:
      # no_data covers a query with no result, missing_evals one where only the other source has a line.
      # So the window stays short, which the log query quota needs.
      expr      = <<-EOT
        last_over_time({cluster="parser-live", namespace="parser", component="worker"}
          |~ "Crawling stopped until the worker restarts|Crawling waits for the next crawl|Signed in to "
          | regexp `(?P<event>restarts: the|next crawl: the|Signed in to) (?P<source>\S+)`
          | label_format failed=`{{ if eq .event "Signed in to" }}0{{ else }}1{{ end }}`
          | unwrap failed [1h]) by (source)
      EOT
      operator  = "gt"
      threshold = 0
      no_data   = "KeepLast"
      # 30 days of evaluations.
      missing_evals = 8640
      summary       = "The parser could not sign in"
      item          = "{{ $labels.source }}"
      action        = "read the worker's log line. \"waits for the next crawl\": the site failed after the sign-in, and the next crawl tries again by itself. \"stopped until the worker restarts\": check the account first, because each try sends the password, then restart the worker."
      fixed         = "The parser signed in again"
    }

    error-logged = {
      group      = "logs"
      title      = "Parser logged an error"
      logs       = "errors"
      severity   = "warning"
      datasource = "loki"
      expr       = <<-EOT
        sum by (component) (count_over_time({cluster="parser-live", namespace="parser", component=~"api|worker|migrate"}
          |~ `^\[[0-9:.]+\] (ERROR|FATAL)`
          != "Crawling stopped until the worker restarts" [15m]))
      EOT
      operator   = "gt"
      threshold  = 0
      summary    = "The parser logged an error in the last 15 min"
      item       = "parser-{{ $labels.component }}"
      action     = "read the lines around it in Loki."
      cleared    = "No new errors in the logs for 15 min"
    }

    saz-rate-limit = {
      group      = "logs"
      title      = "SAZ is rate limiting"
      logs       = "pages"
      severity   = "warning"
      datasource = "loki"
      expr       = <<-EOT
        sum(count_over_time({cluster="parser-live", namespace="parser", component="worker"}
          |= "Page failed" |= "HTTP 429" [1h]))
      EOT
      operator   = "gt"
      threshold  = var.thresholds.saz_rate_limited_pages
      summary    = "САЗ asks us to slow down: over ${var.thresholds.saz_rate_limited_pages} pages got HTTP 429 in an hour"
      item       = "САЗ"
      action     = "check that only one crawl runs against the account, and consider a longer request gap."
      cleared    = "No more than ${var.thresholds.saz_rate_limited_pages} pages got HTTP 429 in the last hour"
    }

    saz-server-errors = {
      group      = "logs"
      title      = "SAZ server errors surged"
      logs       = "pages"
      severity   = "warning"
      datasource = "loki"
      expr       = <<-EOT
        sum(count_over_time({cluster="parser-live", namespace="parser", component="worker"}
          |= "Page failed" |~ "HTTP 5[0-9][0-9]" [1h]))
      EOT
      operator   = "gt"
      threshold  = var.thresholds.saz_server_error_pages
      summary    = "САЗ is unwell: over ${var.thresholds.saz_server_error_pages} pages got HTTP 5xx in an hour"
      item       = "САЗ"
      action     = "check САЗ in a browser and let the next crawl retry."
      cleared    = "No more than ${var.thresholds.saz_server_error_pages} pages got HTTP 5xx in the last hour"
    }

    # Service

    api-down = {
      group     = "service"
      title     = "API is down"
      severity  = "critical"
      expr      = <<-EOT
        max(probe_success{job="ukma-data-api"})
      EOT
      operator  = "lt"
      threshold = 1
      pending   = "5m"
      no_data   = "Alerting"
      summary   = "The API is down, or its outside check reports nothing"
      item      = "data.rateukma.com/health"
      action    = "check the node, the parser-api pods, Traefik, DNS and the certificate."
      fixed     = "The API answers from outside again"
    }

    worker-missing = {
      group     = "service"
      title     = "Worker is not running"
      severity  = "critical"
      expr      = <<-EOT
        sum(absent(container_memory_working_set_bytes{cluster="parser-live", namespace="parser", container="worker"})) or vector(0)
      EOT
      operator  = "gt"
      threshold = 0
      pending   = "15m"
      summary   = "The worker has not been running for 15 min"
      item      = "parser-worker"
      action    = "list the pods in the parser namespace, then describe the worker pod."
      fixed     = "The worker container reports again"
    }

    oom-kill = {
      group     = "service"
      title     = "Container ran out of memory"
      severity  = "warning"
      expr      = <<-EOT
        sum by (namespace, pod, container) (increase(container_oom_events_total{cluster="parser-live", container!=""}[15m]))
      EOT
      operator  = "gt"
      threshold = 0
      summary   = "A container ran out of memory and was killed"
      item      = "{{ $labels.namespace }}/{{ $labels.pod }} ({{ $labels.container }})"
      action    = "check memory per pod on the UKMA Data dashboard."
      cleared   = "No new out-of-memory kill seen for 15 min"
    }

    # Node

    disk-space-low = {
      group     = "node"
      title     = "Disk space is low"
      severity  = "warning"
      expr      = <<-EOT
        100 * max(node_filesystem_avail_bytes{cluster="parser-live", mountpoint="/"}) / max(node_filesystem_size_bytes{cluster="parser-live", mountpoint="/"})
      EOT
      operator  = "lt"
      threshold = var.thresholds.disk_free_warning_percent
      pending   = "15m"
      summary   = "Less than ${var.thresholds.disk_free_warning_percent}% of the disk is free"
      item      = "Parser node"
      action    = "check what grew: the database volume, container images or unarchived WAL."
      fixed     = "At least ${var.thresholds.disk_free_warning_percent}% of the disk is free again"
    }

    disk-almost-full = {
      group     = "node"
      title     = "Disk is almost full"
      severity  = "critical"
      expr      = <<-EOT
        100 * max(node_filesystem_avail_bytes{cluster="parser-live", mountpoint="/"}) / max(node_filesystem_size_bytes{cluster="parser-live", mountpoint="/"})
      EOT
      operator  = "lt"
      threshold = var.thresholds.disk_free_critical_percent
      pending   = "5m"
      summary   = "The disk is almost full: less than ${var.thresholds.disk_free_critical_percent}% is free"
      item      = "Parser node"
      action    = "check WAL archiving first, because Postgres stops when the disk has no room."
      fixed     = "At least ${var.thresholds.disk_free_critical_percent}% of the disk is free again"
    }

    memory-low = {
      group     = "node"
      title     = "Node memory is low"
      severity  = "warning"
      expr      = <<-EOT
        100 * max(node_memory_MemAvailable_bytes{cluster="parser-live"}) / max(node_memory_MemTotal_bytes{cluster="parser-live"})
      EOT
      operator  = "lt"
      threshold = var.thresholds.memory_available_percent
      pending   = "15m"
      summary   = "Less than ${var.thresholds.memory_available_percent}% of memory has been available for 15 min"
      item      = "Parser node"
      action    = "check memory per pod on the UKMA Data dashboard."
      fixed     = "At least ${var.thresholds.memory_available_percent}% of memory is available again"
    }

    certificate-expiring = {
      group     = "node"
      title     = "Certificate is expiring"
      severity  = "warning"
      expr      = <<-EOT
        min by (namespace, name) ((certmanager_certificate_expiration_timestamp_seconds{cluster="parser-live"} - time()) / 86400)
      EOT
      operator  = "lt"
      threshold = var.thresholds.certificate_days_left
      no_data   = "KeepLast"
      summary   = "A certificate expires in under ${var.thresholds.certificate_days_left} days and was not renewed"
      item      = "{{ $labels.namespace }}/{{ $labels.name }}"
      action    = "check the certificate, its request and its challenge. Renewal needs port 80 and the DNS record."
      fixed     = "The certificate has ${var.thresholds.certificate_days_left} days or more left again"
    }

    certificate-not-ready = {
      group     = "node"
      title     = "Certificate is not ready"
      severity  = "warning"
      expr      = <<-EOT
        max by (namespace, name) (certmanager_certificate_ready_status{cluster="parser-live", condition!="True"})
      EOT
      operator  = "gt"
      threshold = 0
      pending   = "1h"
      no_data   = "KeepLast"
      summary   = "A certificate has not been ready for an hour"
      item      = "{{ $labels.namespace }}/{{ $labels.name }}"
      action    = "describe the certificate with kubectl."
      fixed     = "The certificate is ready again"
    }

    # Database

    postgres-exporter-down = {
      group    = "database"
      title    = "Postgres is down"
      severity = "critical"
      # CNPG sets its own cluster label on this metric, which replaces Alloy's.
      expr      = <<-EOT
        min by (pod) (cnpg_collector_up{cluster="parser-db"})
      EOT
      operator  = "lt"
      threshold = 1
      pending   = "5m"
      no_data   = "KeepLast"
      summary   = "Postgres does not answer its metrics exporter"
      item      = "{{ $labels.pod }}"
      action    = "check the pod and its logs."
      fixed     = "Postgres answers its metrics exporter again"
    }

    postgres-instance-missing = {
      group     = "database"
      title     = "Postgres instance is missing"
      severity  = "critical"
      expr      = <<-EOT
        count(up{cluster="parser-live", job="prometheus.scrape.cnpg"} == 1) or vector(0)
      EOT
      operator  = "lt"
      threshold = 2
      pending   = "10m"
      summary   = "Fewer than 2 Postgres instances are up"
      item      = "parser-db"
      action    = "check the parser-db cluster and its pods. A failover or restart does not take this long."
      fixed     = "At least 2 Postgres instances are up again"
    }

    replica-not-streaming = {
      group     = "database"
      title     = "Replica is not streaming"
      severity  = "warning"
      expr      = <<-EOT
        max(cnpg_pg_replication_streaming_replicas{cluster="parser-live", role="primary"})
      EOT
      operator  = "lt"
      threshold = 1
      pending   = "15m"
      no_data   = "KeepLast"
      summary   = "Postgres has no standby to fail over to"
      item      = "parser-db"
      action    = "check the parser-db cluster and its pods."
      fixed     = "Postgres has a streaming standby again"
    }

    replication-lag = {
      group     = "database"
      title     = "Replication is lagging"
      severity  = "warning"
      expr      = <<-EOT
        max by (pod) (cnpg_pg_replication_lag{cluster="parser-live"})
      EOT
      operator  = "gt"
      threshold = var.thresholds.replication_lag_seconds
      pending   = "10m"
      no_data   = "KeepLast"
      summary   = "The Postgres standby is over ${var.thresholds.replication_lag_seconds} s behind"
      item      = "{{ $labels.pod }}"
      action    = "check the parser-db cluster and its pods. A failover now would lose the latest writes."
      fixed     = "The Postgres standby is no longer over ${var.thresholds.replication_lag_seconds} s behind"
    }

    wal-archiving-failing = {
      group     = "database"
      title     = "WAL archiving is failing"
      severity  = "critical"
      expr      = <<-EOT
        max(increase(cnpg_pg_stat_archiver_failed_count{cluster="parser-live", role="primary"}[30m]))
      EOT
      operator  = "gt"
      threshold = 0
      no_data   = "KeepLast"
      summary   = "Postgres failed to archive WAL to the backups in the last 30 min"
      item      = "parser-db"
      action    = "check the backup bucket and its keys. Unarchived WAL grows until the disk is full."
      cleared   = "No new WAL archiving failure for 30 min"
    }

    wal-archive-stale = {
      group    = "database"
      title    = "WAL archive is stale"
      severity = "critical"
      # An idle database archives nothing for hours, but the daily base backup always produces WAL.
      expr      = <<-EOT
        max(cnpg_pg_stat_archiver_seconds_since_last_archival{cluster="parser-live", role="primary"})
      EOT
      operator  = "gt"
      threshold = var.thresholds.wal_archive_age_hours * 3600
      no_data   = "KeepLast"
      summary   = "Postgres has archived no WAL to the backups for over ${var.thresholds.wal_archive_age_hours} h"
      item      = "parser-db"
      action    = "check WAL archiving and the daily base backup."
      cleared   = "WAL was archived in the last ${var.thresholds.wal_archive_age_hours} h, or its record was reset"
    }

    wal-never-archived = {
      group    = "database"
      title    = "WAL was never archived"
      severity = "critical"
      # The age above is -1 while Postgres records no archival at all, as on a new primary or after a statistics reset.
      # The wait gives an idle database time to archive its first WAL.
      expr      = <<-EOT
        max(cnpg_pg_stat_archiver_seconds_since_last_archival{cluster="parser-live", role="primary"})
      EOT
      operator  = "lt"
      threshold = 0
      pending   = "${var.thresholds.wal_archive_age_hours}h"
      no_data   = "KeepLast"
      summary   = "Postgres has no record of archiving WAL to the backups for over ${var.thresholds.wal_archive_age_hours} h"
      item      = "parser-db"
      action    = "check WAL archiving and the daily base backup."
      fixed     = "Postgres recorded an archived WAL file"
    }

    base-backup-old = {
      group     = "database"
      title     = "Base backup is old"
      severity  = "critical"
      expr      = <<-EOT
        time() - max(barman_cloud_cloudnative_pg_io_last_available_backup_timestamp{cluster="parser-live"} > 0)
      EOT
      operator  = "gt"
      threshold = var.thresholds.base_backup_age_hours * 3600
      pending   = "15m"
      no_data   = "Alerting"
      summary   = "No database backup has succeeded for over ${var.thresholds.base_backup_age_hours} h, or none is reported"
      item      = "parser-db"
      action    = "check the scheduled backup and the plugin-barman-cloud container's logs."
      fixed     = "A database backup succeeded in the last ${var.thresholds.base_backup_age_hours} h"
    }

    # Telemetry: without these, a broken pipeline would look healthy.

    no-metrics = {
      group     = "telemetry"
      title     = "No metrics arrive"
      severity  = "critical"
      expr      = <<-EOT
        sum(absent_over_time(up{cluster="parser-live", job="integrations/unix"}[10m])) or vector(0)
      EOT
      operator  = "gt"
      threshold = 0
      pending   = "5m"
      no_data   = "Alerting"
      on_error  = "Alerting"
      summary   = "No metrics for 10 min: the node or Alloy is down"
      item      = "Parser node"
      action    = "check https://data.rateukma.com/health, then the node. Do not trust the other alerts until this resolves."
      fixed     = "Metrics arrive again"
    }

    scrape-down = {
      group     = "telemetry"
      title     = "Metrics scrape is failing"
      severity  = "warning"
      expr      = <<-EOT
        min by (job, instance) (up{cluster="parser-live"})
      EOT
      operator  = "lt"
      threshold = 1
      pending   = "15m"
      summary   = "Alloy cannot read metrics from a target"
      item      = "{{ $labels.job }} at {{ $labels.instance }}"
      action    = "check that the target's pod runs and read Alloy's logs."
      fixed     = "Alloy reads metrics from the target again"
    }

    crawl-metrics-missing = {
      group     = "telemetry"
      title     = "Crawl metrics are missing"
      severity  = "warning"
      expr      = <<-EOT
        sum(absent(cnpg_parser_runs_total{cluster="parser-live"}) or absent(cnpg_parser_freshness_age_seconds{cluster="parser-live"})) or vector(0)
      EOT
      operator  = "gt"
      threshold = 0
      pending   = "30m"
      summary   = "Crawl metrics are missing, so the crawl alerts see nothing"
      item      = "parser-db"
      action    = "read the CNPG instance logs, which name the failing query."
      fixed     = "Crawl metrics arrive again"
    }

    no-logs = {
      group      = "logs"
      title      = "No logs arrive"
      severity   = "warning"
      datasource = "loki"
      expr       = <<-EOT
        sum(count_over_time({cluster="parser-live"}[2h]))
      EOT
      operator   = "lt"
      threshold  = 1
      pending    = "15m"
      no_data    = "Alerting"
      on_error   = "Alerting"
      summary    = "No logs for 2 h, or Loki cannot be queried, so the log alerts see nothing"
      item       = "UKMA Data logs"
      action     = "check Alloy's logs."
      fixed      = "Logs arrive again"
    }

    # Rate UKMA, the site itself

    site-down = {
      group    = "site"
      service  = "rate-ukma"
      title    = "Site is down"
      severity = "critical"
      # 1 when any probe got through, 0 when at least two report and all failed.
      # A lone failing probe gives no value, and the alert keeps its state: that is neither an outage nor a recovery.
      expr      = <<-EOT
        max(probe_success{job="rate-ukma-site"}) > 0
          or max(probe_success{job="rate-ukma-site"}) and count(probe_success{job="rate-ukma-site"}) > 1
      EOT
      operator  = "lt"
      threshold = 1
      pending   = "5m"
      no_data   = "KeepLast"
      summary   = "The site is down: no outside check has got through for 5 min"
      item      = "rateukma.com"
      action    = "open the site, then check the server, the backend and Postgres containers, nginx, DNS and the certificate."
      fixed     = "The site answers from outside again"
    }

    nightly-update-failed = {
      group      = "site"
      service    = "rate-ukma"
      title      = "Nightly update failed"
      severity   = "warning"
      datasource = "postgres"
      # 1 when a job has no successful run since the start of its UTC day. A new day counts from the hour below, when every job should be done.
      # A job switched on during that day has not had its turn yet, so it has no row, like one that is switched off.
      expr      = <<-EOT
        WITH night AS (
          SELECT date_trunc('day', now() - interval '${var.thresholds.nightly_update_hour_utc} hours', 'UTC') AS start
        )
        SELECT source, CASE WHEN last_success_at >= start THEN 0 ELSE 1 END AS failed
        FROM analytics.nightly_sync, night
        WHERE last_success_at >= start OR switched_on_at IS NULL OR switched_on_at < start
      EOT
      operator  = "gt"
      threshold = 0
      no_data   = "KeepLast"
      summary   = "The nightly update from САЗ failed or did not run"
      item      = "{{ $labels.source | title }}"
      action    = "check the latest reads on https://rateukma.com/data, then the scheduler's logs. The job tries again the next night."
      fixed     = "The nightly update from САЗ succeeded again"
    }
  }
}
