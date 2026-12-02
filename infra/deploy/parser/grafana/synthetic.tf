data "grafana_synthetic_monitoring_probes" "all" {}

# The one check from outside the node: Alloy dies with the node, this doesn't.
# Two probes every 2 minutes stay inside the free tier's monthly executions.
resource "grafana_synthetic_monitoring_check" "api_health" {
  job                = "ukma-data-api"
  target             = "https://data.rateukma.com/health"
  probes             = [for name in var.synthetic_probes : data.grafana_synthetic_monitoring_probes.all.probes[name]]
  frequency          = 120000
  timeout            = 10000
  basic_metrics_only = true

  settings {
    http {
      fail_if_not_ssl    = true
      valid_status_codes = [200]
    }
  }
}
