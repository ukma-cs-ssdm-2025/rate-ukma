# ADR-0025: Read Product Metrics in Grafana Cloud Through Private Data Source Connect

## Status

Proposed

## Date

2026-11-30

## Context

The product metrics are Postgres views in the `analytics` schema ([ADR-0023](0023-analytics-views.md)).
Only someone with the app's database account can read them today.

**Forces:**

- **The team's requirements.** Dashboards are built from the database, and AI agents can read the
  metrics.
- **One small live VM** runs the app, Postgres and Redis ([ADR-0007](0007-hetzner-deployment.md)).
- **No new open ports.** The firewall allows only 22, 80 and 443.
- **No budget.**
- **Grafana Cloud is already in use.** UKMA Data sends its logs and metrics to the team's stack on
  the free tier ([ADR-0014](0014-parser-observability.md)).

## Decision

We will read the product metrics in the team's Grafana Cloud stack.

1. **Connection:** one Private Data Source Connect (PDC) agent runs as a container on the live VM.
   It connects out to Grafana Cloud, and Grafana queries the live database through it. Staging is
   not connected.
2. **Access:** Grafana signs in as its own Postgres user in the `analytics_reader` role, which can
   read only the `analytics` schema. A migration creates the role. The user and its password are
   created by hand on the server. The PDC token is a deploy secret.
3. **AI agents:** they read through the official Grafana MCP server with a read-only service
   account.
4. **Users:** we stay on the free tier, which allows 3 active users a month. The team signs in
   with one shared account. Service accounts do not count.

## Consequences

- ✅ No new open port and no new self-hosted tool.
- ✅ One tool for product metrics and for UKMA Data's monitoring.
- ✅ Grafana's database user can read only the views. CI tests the role's grants.
- ⚠️ Query results go to Grafana Cloud. The views hold counts only.
- ⚠️ The shared account hides who changed a dashboard and goes around the free tier's user limit.
- ⚠️ Through the PDC agent, Grafana Cloud can reach the live database as any user. Only the
  passwords keep it to Grafana's user.
- ⚠️ If the PDC agent stops, the dashboards show no data until it restarts. The site is not
  affected.
- ⚠️ The PDC agent takes memory on the live VM. Grafana recommends allocating 512 MiB to it.
- ⚠️ Dashboards are edited in Grafana and are not reviewed in PRs.
- ⚠️ The database user, its password and the PDC token are set up by hand.
- ❌ Part of the team finds Grafana's interface hard to use.

## Considered Alternatives

1. **Self-hosted Metabase OSS on a separate VM.**
   - Pros: no user limit, a friendlier interface.
   - Rejection Reason: a second tool and a second server to run.
2. **Self-hosted Metabase OSS on the live VM.**
   - Rejection Reason: it needs at least 1 GB of memory on the VM that runs the app.
3. **PostHog Cloud.**
   - Rejection Reason: reading the views needs the database reachable from PostHog.
4. **Pushing the view values to Grafana as metrics through Alloy.**
   - Rejection Reason: most views return several rows, and the free tier keeps metrics for 14 days.
5. **A plain text report from a management command.**
   - Rejection Reason: no dashboards, and every new question needs a code change.
6. **A personal login for each person.**
   - Rejection Reason: the free tier allows 3 active users a month.
