# The log panels that alerts link to: `logs` in rules.tf names one of these.
locals {
  logs_dashboard_uid = "ukma-data-logs"

  log_panels = {
    # A failed sign-in logs its reason on a line of its own.
    # Other reasons are left out: a crawl logs thousands for pages it cannot parse.
    runs = {
      id    = 1
      title = "Runs, sign-ins and errors"
      expr  = <<-EOT
        {cluster="parser-live", namespace="parser", component="worker"}
          |~ `^\[[0-9:.]+\] (ERROR|FATAL)|Run (started|finished)|Signed in to |Crawling (stopped|waits)|^  status:|^  reason: '(the sign-in|the Microsoft|the connection|still signed|stopped on|Microsoft error)`
      EOT
    }
    errors = {
      id    = 2
      title = "Errors"
      expr  = <<-EOT
        {cluster="parser-live", namespace="parser", component=~"api|worker|migrate"} |~ `^\[[0-9:.]+\] (ERROR|FATAL)`
      EOT
    }
    pages = {
      id    = 3
      title = "Failed pages"
      expr  = <<-EOT
        {cluster="parser-live", namespace="parser", component="worker"} |= "Page failed"
      EOT
    }
  }
}

resource "grafana_dashboard" "logs" {
  folder    = grafana_folder.alerts.uid
  overwrite = true

  config_json = jsonencode({
    uid           = local.logs_dashboard_uid
    title         = "UKMA Data logs"
    schemaVersion = 42
    time          = { from = "now-24h", to = "now" }

    panels = [for panel in values(local.log_panels) : {
      id         = panel.id
      type       = "logs"
      title      = panel.title
      datasource = { type = "loki", uid = local.datasources.loki }
      gridPos    = { h = 12, w = 24, x = 0, y = 12 * (panel.id - 1) }
      options    = { showTime = true, wrapLogMessage = true, enableLogDetails = true, sortOrder = "Descending" }
      targets = [{
        refId      = "A"
        datasource = { type = "loki", uid = local.datasources.loki }
        expr       = trimspace(panel.expr)
        queryType  = "range"
      }]
    }]
  })
}
