locals {
  runbook = "https://github.com/ukma-cs-ssdm-2025/rate-ukma/blob/main/docs/runbooks/parser-alerts.md"

  datasources = {
    prometheus = "grafanacloud-prom"
    loki       = "grafanacloud-logs"
    postgres   = var.site_postgres_datasource_uid
  }

  # Log queries run less often: each evaluation reads the whole window again, which counts against the log query quota.
  group_intervals = {
    crawl     = 60
    service   = 60
    node      = 60
    database  = 60
    telemetry = 60
    logs      = 300
    site      = 60
  }

  alerts = {
    for key, alert in local.alert_specs : key => merge({
      service       = "ukma-data"
      datasource    = "prometheus"
      pending       = "0s"
      no_data       = "OK"
      on_error      = "KeepLast"
      missing_evals = null
      fixed         = null
      cleared       = null
      logs          = null
    }, alert)
  }

  folder_name = "UKMA Data alerts"
}

resource "grafana_folder" "alerts" {
  title = local.folder_name
  uid   = "ukma-data-alerts"
}

resource "grafana_rule_group" "alerts" {
  for_each = local.group_intervals

  name             = each.key
  folder_uid       = grafana_folder.alerts.uid
  interval_seconds = each.value

  dynamic "rule" {
    for_each = { for key, alert in local.alerts : key => alert if alert.group == each.key }

    content {
      name           = rule.value.title
      condition      = "C"
      for            = rule.value.pending
      no_data_state  = rule.value.no_data
      exec_err_state = rule.value.on_error

      missing_series_evals_to_resolve = rule.value.missing_evals

      labels = {
        service  = rule.value.service
        severity = rule.value.severity
      }

      annotations = merge(
        {
          summary     = rule.value.summary
          item        = rule.value.item
          action      = rule.value.action
          runbook_url = "${local.runbook}#${rule.key}"
        },
        rule.value.fixed != null ? { fixed = rule.value.fixed } : { cleared = rule.value.cleared },
        # Grafana turns these two into the message's PanelURL, from an hour before the alert until the message is sent.
        rule.value.logs != null ? {
          __dashboardUid__ = local.logs_dashboard_uid
          __panelId__      = tostring(local.log_panels[rule.value.logs].id)
        } : {},
      )

      # A: the raw value.
      data {
        ref_id         = "A"
        datasource_uid = local.datasources[rule.value.datasource]
        query_type     = "instant"

        relative_time_range {
          from = 600
          to   = 0
        }

        model = rule.value.datasource == "postgres" ? jsonencode({
          refId    = "A"
          rawSql   = trimspace(rule.value.expr)
          rawQuery = true
          format   = "table"
          }) : jsonencode({
          refId     = "A"
          expr      = trimspace(rule.value.expr)
          instant   = true
          range     = false
          queryType = "instant"
        })
      }

      # C: the threshold, kept apart so a healthy rule has a value and shows Normal.
      data {
        ref_id         = "C"
        datasource_uid = "__expr__"

        relative_time_range {
          from = 0
          to   = 0
        }

        model = jsonencode({
          refId      = "C"
          type       = "threshold"
          expression = "A"
          conditions = [{
            evaluator = {
              type   = rule.value.operator
              params = [rule.value.threshold]
            }
          }]
        })
      }
    }
  }
}
