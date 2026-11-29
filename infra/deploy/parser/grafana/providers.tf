# CI sets the credentials from the environment secrets:
# GRAFANA_URL and GRAFANA_AUTH for the stack, GRAFANA_SM_URL and GRAFANA_SM_ACCESS_TOKEN for Synthetic Monitoring.
provider "grafana" {}
