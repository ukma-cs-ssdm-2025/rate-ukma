# Every alert, keyed by its anchor in docs/runbooks/parser-alerts.md.
# Notifications carry names, ids and counts only: log queries count lines and never quote them.
# cluster="parser-live" is the label Alloy adds (k8s/platform/monitoring/config.alloy).
locals {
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
      summary   = "A run of {{ $labels.source_part }} failed in the last ${var.thresholds.failed_run_hours}h."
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
      summary   = "{{ $labels.source_part }} has had no successful run for over ${var.thresholds.daily_stale_hours}h."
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
      summary   = "{{ $labels.source_part }} has had no successful run for over ${var.thresholds.rotation_stale_days} days."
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
      summary   = "A run is open and no page has finished for over ${var.thresholds.stalled_crawl_minutes} minutes."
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
      summary    = "The {{ $labels.source }} sign-in failed. Its crawls stay stopped until the worker restarts, even after this alert resolves."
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
      summary    = "The parser {{ $labels.component }} logged an error in the last 15 minutes."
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
      summary    = "More than ${var.thresholds.saz_rate_limited_pages} pages failed with HTTP 429 in the last hour."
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
      summary    = "More than ${var.thresholds.saz_server_error_pages} pages failed with HTTP 5xx in the last hour."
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
      summary   = "data.rateukma.com/health fails from every probe, or the check reports nothing."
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
      summary   = "No worker container has reported for 15 minutes."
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
      summary   = "{{ $labels.namespace }}/{{ $labels.pod }} ({{ $labels.container }}) was OOM killed."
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
      summary   = "The node has less than ${var.thresholds.disk_free_warning_percent}% disk space free."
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
      summary   = "The node has less than ${var.thresholds.disk_free_critical_percent}% disk space free."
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
      summary   = "The node has had less than ${var.thresholds.memory_available_percent}% memory available for 15 minutes."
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
      summary   = "Certificate {{ $labels.name }} expires in under ${var.thresholds.certificate_days_left} days."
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
      summary   = "Certificate {{ $labels.name }} has not been ready for an hour."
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
      summary   = "The exporter of {{ $labels.pod }} can't reach Postgres."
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
      summary   = "Fewer than 2 parser-db instances are up."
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
      summary   = "The parser-db primary has no streaming replica."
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
      summary   = "{{ $labels.pod }} is more than ${var.thresholds.replication_lag_seconds}s behind the primary."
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
      summary   = "parser-db failed to archive WAL in the last 30 minutes. WAL piles up on the node's disk."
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
      summary   = "parser-db has archived no WAL for over ${var.thresholds.wal_archive_age_hours}h."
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
      summary   = "parser-db has recorded no archived WAL for over ${var.thresholds.wal_archive_age_hours}h."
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
      summary   = "parser-db has had no successful base backup for over ${var.thresholds.base_backup_age_hours}h, or reports none."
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
      summary   = "No node metrics for 10 minutes: the node or Alloy is down. Other alerts can't be trusted."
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
      summary   = "Alloy can't scrape {{ $labels.job }} at {{ $labels.instance }}."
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
      summary   = "Postgres reports no crawl metrics, so the crawl alerts see nothing. Check the CNPG query errors."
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
      summary    = "No logs for 2 hours, or Loki cannot be queried, so the log alerts see nothing."
    }
  }
}
