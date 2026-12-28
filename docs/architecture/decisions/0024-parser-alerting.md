# ADR-0024: UKMA Data Alerts in Grafana, Managed by Terraform, Sent to Telegram

## Status

Accepted

## Date

2026-11-29

## Context

UKMA Data already pushes logs and metrics to Grafana Cloud ([ADR-0014](./0014-parser-observability.md)), but nothing alerts on them.
A failed crawl, a stopped sign-in, a full disk or a failing backup goes unnoticed.
[ADR-0011](./0011-saz-data-service.md) and the [spec](../../parser-service/spec.md) planned Sentry for failed runs, failed sign-ins and parse failures, but the service has no Sentry SDK.

**Forces:**

- **The signals are already in Grafana.** Crawl health comes from the `runs` and `run_pages` tables, sign-in failures from logs.
- **The node can't report its own death.** Alloy runs on it.
- **Reviewed changes.** The repo is public, and infrastructure is applied only from CI after review.
- **No budget.**

## Decision

We will define Grafana-managed alert rules, the contact point and the notification policy in Terraform, in `infra/deploy/parser/grafana/`, with its own state file.
The **Parser Alerts** workflow plans it and, after a reviewer's approval, applies it.

- **Detection** is Grafana only: PromQL on the metrics, LogQL on the logs. The parser gets no Sentry SDK.
- **Outside check:** one Synthetic Monitoring check of `https://data.rateukma.com/health`.
- **Notifications** go to a Telegram chat. They carry names, ids and counts, never log lines or page content.
- **Thresholds** are Terraform variables, so tuning one is a reviewed change.

This replaces point 5 of ADR-0011 (Sentry reports failures).

## Consequences

* ✅ One place for crawl, application and infrastructure alerts, reviewed like the rest of the platform.
* ✅ No parser code or dependency for alerting.
* ⚠️ Log alerts match message texts. Rewording a log line silently disables its alert.
* ⚠️ Metric alerts depend on table, column and metric names. The telemetry alerts catch missing metrics, not a wrong value.
* ⚠️ Terraform owns the whole notification policy of the stack. Routes added in the UI are removed by the next apply.
* ⚠️ A token that can change alerting is stored in two GitHub Environments, both limited to `main`.
* ❌ No grouping of errors or stack traces, as Sentry would give. The logs have to be read in Grafana.
* ❌ If Grafana Cloud or Telegram is down, nothing tells us.

## Considered Alternatives

1. **Sentry in the parser, infrastructure alerts in Grafana.**
   - Pros: stack traces and error grouping; Sentry Crons for missed runs.
   - Cons: two places to configure; a new dependency; events need scrubbing, since the service handles student data.
   - Rejection Reason: the signals needed now are already in Grafana.

2. **Rule files pushed to Grafana's provisioning API by a script.**
   - Pros: no state file.
   - Cons: the script would have to handle changes and deletions itself.
   - Rejection Reason: Terraform does this, and the parser already has its state bucket and plan/apply flow.

3. **Rules made in the Grafana UI.**
   - Pros: fastest to start.
   - Cons: no review, no history in git.
   - Rejection Reason: against the reviewed-changes rule of ADR-0014.

## Update 2026-12-26: Two Alerts for the Site

Nobody was told when rateukma.com went down or its nightly update from САЗ failed.
The same Terraform, chat and message format now cover both.

- **Site is down:** a second Synthetic Monitoring check, of a public route that reads Postgres on every request.
- **Nightly update failed:** the first rule that reads the site's Postgres, through the data source of [ADR-0025](0025-analytics-in-grafana-cloud.md). It reads one new view, `analytics.nightly_sync`: the last successful run of each scheduler job ([ADR-0020](0020-planned-teachers-and-in-app-scheduler.md)) that is switched on. The view holds a source name and two times. The reader role gets it through the schema's default privileges and still reads no table.
- **What counts as a success** is in the view, and the hour by which it is due is a Terraform threshold.
- **A record for a silent failure:** an automatic apply that broke before writing its `SyncApproval` left only a log line. The three jobs now write a failed one.

* ⚠️ If the PDC agent stops or the reader loses access, the nightly alert keeps its last state and nothing tells us.
* ⚠️ A new scheduler job needs a line in the view, in a migration. A test compares the view with the job list.
