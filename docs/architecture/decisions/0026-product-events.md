# ADR-0026: Record Product Events in Our Own Postgres Table

## Status

Proposed

## Date

2026-12-02

## Context

Three questions in the product analytics spec ([docs/product/metrics.md](../../product/metrics.md)) need behaviour the database does not store: whether visits turn into reviews (Q6), whether people get to the reviews (Q7), and which courses are looked at while they have no review (Q9).

**Forces:**

- **Metrics are read in Grafana** from views in the `analytics` schema ([ADR-0023](0023-analytics-views.md), [ADR-0025](0025-analytics-in-grafana-cloud.md)).
- **Any developer can add an event** through review, so a feature can later count its own use (Q11).
- **Student activity tied to accounts** is personal data.
- **The whole app is behind sign-in**, so every event has an account.

## Decision

We will record product events in a table in our own Postgres database.

1. **Table:** one row per event: the account, the event name, the page as its route pattern, the course when there is one, where a rating form was opened from, and the server time. No full URLs.
2. **Events:** a page view on every page, and an opened rating form, with a separate event when it opens to edit a review. A saved review is read from the reviews table.
3. **Adding an event:** the allowed names are one list in the backend. A new event is a name in that list and a call in the webapp.
4. **Endpoint:** the webapp sends each event to `POST /api/v1/events/`. Only signed-in users can send.
5. **Webapp:** one helper sends events, and a failure never reaches the user. A 400 or 5xx answer goes to Sentry.
6. **Metrics:** views in the `analytics` schema compute sessions, Q6, Q7 and Q9 from the table and leave excluded accounts out.

## Consequences

- ✅ Events stay on our VM, and Grafana reads them only through the views.
- ✅ Sessions and funnels are plain SQL, with no limit on history.
- ⚠️ The table holds which pages each account opened. The staging copy of live has to drop it.
- ⚠️ An event lost on a failed request is not sent again.
- ⚠️ The numbers start with the release.

## Considered Alternatives

1. **Grafana Faro.**
   - Rejection Reason: the free tier keeps events for 14 days.
2. **PostHog Cloud.**
   - Rejection Reason: student activity tied to accounts would leave our VM.
3. **Sentry.**
   - Rejection Reason: it samples traffic, so small numbers mean nothing.
4. **Page views from the API requests the webapp already makes.**
   - Rejection Reason: an API request does not say which page the user saw.
5. **A JSON column for event details.**
   - Rejection Reason: nothing checks what goes in. A column is added when an event needs one.
