variable "telegram_bot_token" {
  description = "Token of the Telegram bot that posts alerts. CI sets it from the TELEGRAM_BOT_TOKEN environment secret."
  type        = string
  sensitive   = true
}

variable "telegram_chat_id" {
  description = "Telegram chat the alerts go to. CI sets it from the TELEGRAM_CHAT_ID environment secret."
  type        = string
  sensitive   = true
}

variable "telegram_topic_id" {
  description = "Topic of that chat, empty for a chat without topics. CI sets it from the TELEGRAM_TOPIC_ID environment secret."
  type        = string
  default     = ""
}

variable "site_postgres_datasource_uid" {
  description = "UID of the Grafana data source that reads rateukma.com's Postgres (ADR-0025). CI sets it from the GRAFANA_SITE_POSTGRES_UID environment secret."
  type        = string
  sensitive   = true
}

variable "synthetic_probes" {
  description = "Grafana's public probes that check the API and the site from outside."
  type        = list(string)
  default     = ["Frankfurt", "London"]
}

# Starting values, tuned after real runs.
# docs/runbooks/parser-alerts.md explains each alert.
variable "thresholds" {
  description = "When each alert fires. Override only the values that differ from the defaults."
  type = object({
    failed_run_hours           = optional(number, 24)
    daily_stale_hours          = optional(number, 36)
    rotation_stale_days        = optional(number, 10)
    stalled_crawl_minutes      = optional(number, 60)
    saz_rate_limited_pages     = optional(number, 9)
    saz_server_error_pages     = optional(number, 200)
    disk_free_warning_percent  = optional(number, 20)
    disk_free_critical_percent = optional(number, 10)
    memory_available_percent   = optional(number, 10)
    certificate_days_left      = optional(number, 14)
    replication_lag_seconds    = optional(number, 300)
    wal_archive_age_hours      = optional(number, 26)
    base_backup_age_hours      = optional(number, 26)
    nightly_update_hour_utc    = optional(number, 5)
  })
  default = {}
}
