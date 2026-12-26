data "grafana_synthetic_monitoring_probes" "all" {}

# The one check from outside the node: Alloy dies with the node, this doesn't.
# The free tier runs 100,000 checks a month. In 31 days this one runs 2 probes x 30 an hour x 744 h = 44,640
# and the site's 2 x 20 x 744 = 29,760, so 74,400 together.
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

# This public route reads one small table on every request and is never cached.
# So a 200 means that nginx, the app and its Postgres all answered.
resource "grafana_synthetic_monitoring_check" "site" {
  job                = "rate-ukma-site"
  target             = "https://rateukma.com/api/v1/promo-banner/"
  probes             = [for name in var.synthetic_probes : data.grafana_synthetic_monitoring_probes.all.probes[name]]
  frequency          = 180000
  timeout            = 10000
  basic_metrics_only = true

  settings {
    http {
      fail_if_not_ssl    = true
      valid_status_codes = [200]
    }
  }
}
