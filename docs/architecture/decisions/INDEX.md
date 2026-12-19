# Architecture Decision Log

This document serves as the central index and log for all significant **Architectural Decision Records (ADRs)** for our project.

## Decision Log

### Common

* [ADR-0000](0000-use-adrs.md) - Use Architecture Decision Records
* [ADR-0001](0001-n-tier-arch.md) - N-tier Architecture
* [ADR-0002](0002-initial-deployment-strategy.md) - v1.0 Deployment Strategy
* [ADR-0003](0003-tech-stack.md) - Technology Stack
* [ADR-0004](0004-api-format.md) - REST API Format
* [ADR-0005](0005-api-data-validation.md) - API Data Validation
* [ADR-0006](0006-server-side-caching.md) - Server-Side Caching
* [ADR-0007](0007-hetzner-deployment.md) - Migrate Deployment from AWS EC2 to Hetzner Cloud
* [ADR-0008](0008-gunicorn-worker-class.md) - Gunicorn Worker Class — `gthread` → `sync`
* [ADR-0009](0009-feature-flags.md) - Feature Flags with django-waffle
* [ADR-0010](0010-feed-event-table.md) - Feed Sources via a Materialised `feed_event` Table
* [ADR-0011](0011-saz-data-service.md) - САЗ Data Through a Separate UKMA Data Service
* [ADR-0012](0012-inp-plan-storage.md) - ІНП Plan Stored in the Backend as One Record per Planned Course (updated 2026-12-19: mandatory courses follow what the student and their speciality took)
* [ADR-0013](0013-student-identity.md) - A Student Is Matched by Programme Record and First Name, Not by Email
* [ADR-0014](0014-parser-observability.md) - UKMA Data Observability with Grafana Alloy and Grafana Cloud
* [ADR-0015](0015-parser-single-live-environment.md) - One Live Environment for UKMA Data, Promoted from Staging
* [ADR-0016](0016-sign-in-log.md) - Record Every Sign-in as a `SignIn` Row
* [ADR-0017](0017-webapp-layers.md) - Webapp Layers Enforced by Lint
* [ADR-0018](0018-webapp-decisions-from-comments.md) - Webapp Decisions Recorded Here Instead of in Code Comments
* [ADR-0019](0019-webapp-test-decisions.md) - Webapp Test Decisions Recorded Here Instead of in Test Comments
* [ADR-0020](0020-planned-teachers-and-in-app-scheduler.md) - Planned Teachers Come from UKMA Data, Mirrored Daily by an In-App Scheduler
* [ADR-0021](0021-review-case-filters-and-totals.md) - Review Cases Are Filtered and Counted in UKMA Data
* [ADR-0022](0022-sync-runs-changes-and-policies.md) - Rate UKMA Syncs from UKMA Data Through Recorded Runs and Approved Changes (updated 2026-11-22: decisions move to the console, /data is read-only; updated 2026-11-23: one decision service, revert and a journal; updated 2026-11-28: questions and rules on /data, one batch key per apply; updated 2026-12-10: a cancelled course drops its enrollments; updated 2026-12-18: so does a course that left САЗ; updated 2026-12-19: and a card САЗ replaced; a speciality САЗ does not list is proposed for removal; a cancelled course applies automatically)
* [ADR-0023](0023-analytics-views.md) - Compute Product Metrics in Postgres Views in an `analytics` Schema
* [ADR-0024](0024-parser-alerting.md) - UKMA Data Alerts in Grafana, Managed by Terraform, Sent to Telegram
* [ADR-0025](0025-analytics-in-grafana-cloud.md) - Read Product Metrics in Grafana Cloud Through Private Data Source Connect
* [ADR-0026](0026-product-events.md) - Record Product Events in Our Own Postgres Table
* [ADR-0027](0027-enrollments-sync.md) - Rate UKMA Syncs Enrollments from UKMA Data Through Approved Changes (proposed)
