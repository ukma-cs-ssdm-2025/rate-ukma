# Every alert, keyed by its anchor in docs/runbooks/parser-alerts.md.
# title is the rule's name, which notifications group by. The message shows the other texts:
#   summary: what broke, the same for every source or pod, so it holds no labels
#   item:    what it broke for, one line per firing alert. It also stands in the resolved message, so it must stay true there
#   action:  what to do, from the alert's runbook entry
# Notifications carry names, ids and counts only: log queries count lines and never quote them.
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
      severity  = "warning"
      expr      = <<-EOT
        time() - max by (source_part) (cnpg_parser_runs_last_finished{cluster="parser-live", status="failed"} > 0)
      EOT
      operator  = "lt"
      threshold = var.thresholds.failed_run_hours * 3600
      summary   = "A crawl run failed in the last ${var.thresholds.failed_run_hours} h"
      item      = local.source_name
      action    = "read the run's report and the worker's \"Page failed\" log lines. The next crawl tries again by itself."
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
    }

    crawl-stalled = {
      group     = "crawl"
      title     = "Crawl is stalled"
      severity  = "warning"
      expr      = <<-EOT
        max(cnpg_parser_active_run_since_last_page{cluster="parser-live"})
      EOT
      operator  = "gt"
      threshold = var.thresholds.stalled_crawl_minutes * 60
      summary   = "A crawl is stuck: no page finished for over ${var.thresholds.stalled_crawl_minutes} min"
      item      = "Running crawl"
      action    = "check the worker's logs and the database."
    }

    # Logs

    sign-in-failed = {
      group      = "logs"
      title      = "Source sign-in failed"
      severity   = "critical"
      datasource = "loki"
      expr       = <<-EOT
        sum by (source) (count_over_time({cluster="parser-live", namespace="parser", component="worker"}
          |= "Crawling stopped until the worker restarts"
          | regexp `the (?P<source>\S+) sign-in failed` [1h]))
      EOT
      operator   = "gt"
      threshold  = 0
      summary    = "The parser could not sign in"
      item       = "{{ $labels.source }}: crawls stay stopped until the worker restarts"
      action     = "check the account first, because each try sends the password. Then restart the worker."
    }

    error-logged = {
      group      = "logs"
      title      = "Parser logged an error"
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
    }

    saz-rate-limit = {
      group      = "logs"
      title      = "SAZ is rate limiting"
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
    }

    saz-server-errors = {
      group      = "logs"
      title      = "SAZ server errors surged"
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
    }
  }
}
