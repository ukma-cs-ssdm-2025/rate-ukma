# One message holds every alert of one rule, so its texts and links are written once, from the first alert.
# An alert without an item annotation (a test message, a rule from outside this folder) shows its name and summary.
# Telegram takes 4096 characters and Grafana cuts the end off a longer message, so the list has at most 10 lines of 100.
# Grafana also ends an alert without a normal value: its series is gone, or the rule was changed, paused or deleted.
# Then nothing shows a fix, so the message says ⚪ and "No longer reported".
# A cleared text stays true when the series is gone (no log lines means no new errors), but not after a change to the rule.
resource "grafana_message_template" "telegram" {
  name     = "ukma-data-telegram"
  template = <<-EOT
    {{ define "ukma_data.title" -}}
    {{ if .Annotations.item }}{{ .Annotations.summary }}{{ else }}{{ .Labels.alertname }}{{ end }}
    {{- end }}

    {{ define "ukma_data.items" -}}
    {{ range $i, $alert := . }}{{ if lt $i 10 }}
    • {{ or .Annotations.item .Annotations.summary .Labels.alertname | reReplaceAll "(?s)^(.{99}).{2,}$" "$1…" }}
    {{- end }}{{ end }}
    {{- if gt (len .) 10 }}
    • … {{ len . }} in total
    {{- end }}
    {{- end }}

    {{ define "ukma_data.telegram" -}}
    {{ with .Alerts.Firing -}}
    {{ $first := index . 0 -}}
    {{ if eq $first.Labels.severity "critical" }}🔴{{ else }}⚠️{{ end }} {{ template "ukma_data.title" $first }}
    {{- template "ukma_data.items" . }}
    {{ with $first.Annotations.action }}
    What to do: {{ . }}
    {{- end }}
    {{- with $first.PanelURL }}
    Logs: {{ . }}
    {{- end }}
    {{- with $first.Annotations.runbook_url }}
    Runbook: {{ . }}
    {{- end }}
    {{- with $first.GeneratorURL }}
    Grafana: {{ . }}
    {{- end }}
    {{- end }}
    {{- $good := coll.Slice }}{{ $gone := coll.Slice }}
    {{- range .Alerts.Resolved }}
    {{- $reason := or .Annotations.grafana_state_reason "" }}
    {{- if or (and .Annotations.fixed (eq $reason "")) (and .Annotations.cleared (not (match "Updated|Paused|RuleDeleted" $reason))) }}
    {{- $good = coll.Append . $good }}
    {{- else }}
    {{- $gone = coll.Append . $gone }}
    {{- end }}
    {{- end }}
    {{- with $good }}
    {{- if $.Alerts.Firing }}

    {{ end -}}
    {{ $first := index . 0 -}}
    🟢 {{ or $first.Annotations.fixed $first.Annotations.cleared }}
    {{- template "ukma_data.items" . }}
    {{- end }}
    {{- with $gone }}
    {{- if or $.Alerts.Firing $good }}

    {{ end -}}
    ⚪ No longer reported: {{ template "ukma_data.title" (index . 0) }}
    {{- template "ukma_data.items" . }}
    {{- end }}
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
