# ADR-0012: ІНП Plan Stored in the Backend as One Record per Planned Course

## Status

Accepted

## Date

2026-10-29

## Context

The first version of the personal plan (ІНП) planner (#807, behind a feature flag, [ADR-0009](./0009-feature-flags.md)) keeps each student's picks in the browser, together with a copy of each course's credits and hours. That is enough to try the UI, but not for the MVP stories.

**Forces:**

- **One plan on every device.** US-5.1, US-5.2, US-5.9 and US-5.10 describe a plan the student builds over weeks and checks before registration in САЗ. A plan kept in one browser is lost or missing elsewhere.
- **The system writes to the plan too.** The first time the plan opens, it must already hold the courses the student took and the mandatory courses of their programme (BR-04).
- **Rules that must never break.** The same course cannot appear twice (PR-02). A taken or mandatory course cannot be removed or marked as backup (PR-01). A multi-semester course is added and removed as a whole (BR-02, BR-08).
- **Course data changes.** Credits and hours come from САЗ through the daily sync ([ADR-0011](./0011-saz-data-service.md)), so any copy kept in the plan goes stale (TA-07).
- **Limits warn, never block.** Credit and hour limits (BR-09 to BR-12) only produce warnings (BR-14, PR-04).

## Decision

We will store the ІНП in the backend as one plan per student, made of one record per planned course that refers to the course in our catalog. Each record keeps only the student's choices: the year of study, main or backup, and whether the course was added by the student or by the system. Whether a course is locked (taken or mandatory) is checked against current САЗ data on every removal or switch to backup, not only against who added it, so a course the student added and later took also becomes locked (PR-01). Everything derived from course data, such as credits, hours, totals and limit warnings, is calculated by the backend when the plan is read and is never stored.

## Consequences

* ✅ The plan is the same on every device and survives a cleared browser.
* ✅ The no-duplicates and locked-course rules are enforced on the server, not trusted to the client.
* ✅ A change in САЗ data shows up in the plan on the next read, with nothing to update.
* ✅ Limit checks have one source of truth, in the backend.
* ⚠️ Pre-filling taken and mandatory courses is only as complete as the synced САЗ data.
* ❌ The ІНП track has to build the storage and API, and switch the frontend over to them.
* ❌ Picks already saved in browsers need a one-time upload, or they are dropped.

## Considered Alternatives

1. **Keep the plan in the browser.**
   - Pros: no backend work; works offline.
   - Cons: one device only; copied course data goes stale; rules are enforced only in the client; the backend cannot pre-fill the plan.
   - Rejection Reason: fails the "one plan on every device" and "the system writes to the plan" forces.

2. **Store the whole plan as one document per student.**
   - Pros: one read and one write per plan; close to the current frontend shape.
   - Cons: no link to catalog courses, so a course changed by the sync can silently break the plan; rules move into application code; two open tabs can overwrite each other.
   - Rejection Reason: moves the rules and data freshness into fragile application code.

## Update 2026-12-19: Mandatory Courses Follow What the Student and Their Speciality Took

САЗ marks some courses compulsory for a whole speciality when only part of it takes them, such as «Українська мова (для іноземних студентів)» for both Філологія programmes. Adding every compulsory course the student had not taken gave 74 graduating philologists of the 2023 cohort 251 credits instead of 240. The САЗ data is right, so the planner rule changes, not the sync:

- **A semester that is over shows only what the student took.** A compulsory course whose first semester has ended and that the student did not take is not added. The current semester is not over.
- **A future compulsory course is added unless almost nobody of the speciality took it.** For each compulsory course, the cohort is the speciality's students (of the same education level) who were in the course's study year in a past academic year when it was compulsory; a student's first study year is the first one they attended anything in. A course fewer than 15% of that cohort took is not added (`MIN_COMPULSORY_UPTAKE`). On live in December 2026 the courses below it had 0–10% uptake and the lowest course above it 23%, most over 90%.
- **No history keeps the course.** A cohort under 10 students (`MIN_UPTAKE_COHORT`), such as a new programme, and an offering nobody enrolled in (one that did not run, often a new curriculum's later year) are not evidence, so those courses stay.

The uptake is computed per speciality and education level and cached for a day, versioned by the plans namespace that every sync bumps.

* ✅ Plan totals match what students actually took and what their programme takes: the planner no longer pads the past or the future with another programme's courses.
* ⚠️ A course the speciality's cohorts took under another card has 0% uptake on this card and drops out; the card they took still shows.
* ⚠️ A course that ran but none of the speciality's earlier cohorts took is not added even when its title looks core, for example «Міжнародні організації та глобалізація» for Міжнародні відносини bachelors. In December 2026 no current student had such a course in a future semester.
* ❌ A course hidden this way can be added by the student as a free pick, but is not locked as mandatory.
