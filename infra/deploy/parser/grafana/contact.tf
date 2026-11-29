resource "grafana_message_template" "telegram" {
  name     = "ukma-data-telegram"
  template = <<-EOT
    {{ define "ukma_data.telegram" -}}
    {{ range .Alerts.Firing }}FIRING [{{ .Labels.severity }}] {{ .Labels.alertname }}
    {{ .Annotations.summary }}
    {{ .Annotations.runbook_url }}

    {{ end -}}
    {{ range .Alerts.Resolved }}RESOLVED {{ .Labels.alertname }}
    {{ .Annotations.summary }}

    {{ end -}}
    {{- end }}
  EOT
}

resource "grafana_contact_point" "telegram" {
  name = "ukma-data-telegram"

  telegram {
    token             = var.telegram_bot_token
    chat_id           = var.telegram_chat_id
    message_thread_id = var.telegram_topic_id != "" ? var.telegram_topic_id : null
    message           = "{{ template \"ukma_data.telegram\" . }}"
    # Plain text: a "<" or "_" in an alert would break HTML or Markdown parsing.
    parse_mode               = "None"
    disable_web_page_preview = true
  }

  depends_on = [grafana_message_template.telegram]
}

# This resource owns the stack's whole notification policy tree.
# A route added in the Grafana UI is removed by the next apply.
resource "grafana_notification_policy" "root" {
  contact_point   = grafana_contact_point.telegram.name
  group_by        = ["grafana_folder", "alertname"]
  group_wait      = "30s"
  group_interval  = "5m"
  repeat_interval = "1d"

  policy {
    contact_point   = grafana_contact_point.telegram.name
    group_by        = ["grafana_folder", "alertname"]
    repeat_interval = "4h"

    matcher {
      label = "severity"
      match = "="
      value = "critical"
    }
  }
}
