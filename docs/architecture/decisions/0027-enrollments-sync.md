# ADR-0027: Rate UKMA Syncs Enrollments from UKMA Data Through Approved Changes

## Status

Proposed

## Date

2026-12-18

## Context

Students' «Мій ІНП» is built from their attended enrollments (`ENROLLED`, `FORCED`) on every read ([ADR-0012](0012-inp-plan-storage.md)). Those enrollments still come only from the legacy scraper: a developer runs `insert_scraped --enrollments-only` by hand, and that import adds and updates rows but never removes one ([ADR-0022](0022-sync-runs-changes-and-policies.md) item 10). UKMA Data already reads every offering's students page each day (`src/parser/src/students/students.ts`), with the removal safety of spec rule 6, but its API has no enrollments endpoint.

**Forces:**

- **The ІНП correction window.** NaUKMA students correct their ІНП from 19 to 30 December. On 2026-12-18 the newest enrollment on live dated from 2026-10-31: none from November or December, so no change a student made since then shows.
- **Removals never reach Rate UKMA.** Two students' cards of one discipline stay attended when САЗ moves the students. Live, 2026/27:
  - «Багатозадачне та паралельне програмування»: 56 ІПЗ students sit on both 365092 (ІПЗ) and 367003 (КН). The two cards are on two course rows, because САЗ's title for 367003 has a typo.
  - Linked-linked duplicates: 78 students have two linked offerings of one course in one academic year. Some are real two-part courses, others are stale (for example «Англійська мова» 363191 and 367197, 24 students, both spring). Only САЗ's lists can tell which.
  - Unlinked cards САЗ replaced (5 offerings, 135 students) have their own fix: the `replaced` status of `cancelled_offering` (ADR-0022, update 2026-12-19). It does not apply here, because both cards above are linked.
- **The fix must survive the next sync.** A hand edit on production is overwritten or contradicted by the next import, so every repair goes through a recorded, revertible change.
- **Identity.** One email can belong to two people, so a person is never matched by email alone ([ADR-0013](0013-student-identity.md)). Rate UKMA's `Student` has no UKMA Data id yet.
- **Personal data.** An enrollment names a student. The spec's scope table already plans «Read students» off by default, with every read audited (`docs/parser-service/spec.md`, Access and personal data).

## Decision

We will publish enrollments from UKMA Data under their own scope and sync them into Rate UKMA as proposed changes. The changes go through the runs, approvals and reverts of ADR-0022.

### 1. UKMA Data: `GET /v1/enrollments`

1. **Scope.** We will add the scope `students:read`: «Read students» in the spec, off by default. A new migration widens the check on `api_keys.scopes`. The endpoint sits in its own group with `RequiredScopes: ["students:read"]`, and `catalog:read` gives no access to it.
2. **Paging.** It takes `YearPageQuery` (`after`, `limit`, `year`) and returns `Page(Enrollment, "EnrollmentPage")`: rows above `after` in change-number order, removed rows included, like every list (spec rule 5).
3. **Removals.** UKMA Data removes an enrollment only when that offering's students page loaded and parsed in the run (rule 6), so a removed row means САЗ's parsed list no longer has the student. A failed list keeps its rows. An empty list keeps its rows while the offering's card still shows the enrollment block; when that block also disappears, the empty list removes the old rows (A7). A partial crawl keeps the rows of lists that failed, but lists it did parse can still remove rows, so drops stay never-automatic and the run refuses a mass drop (section 2).
4. **One row.** Each row carries its student's identity fields inline, so the reader needs no second list. A person's fields change rarely, and a change to them bumps the student's enrollments too.
5. **Audit.** Every request is audited with its key, route and row count, never values (spec, Access and personal data).

OpenAPI sketch (generated from `Api.ts` by `pnpm openapi`; names follow the existing lists):

```yaml
/v1/enrollments:
  get:
    tags: [students]
    summary: Enrollments of the year's offerings, with each student's identity, in change-number order
    description: "Students and enrollments, with personal data: `students:read`"
    security: [{ bearer: [] }]
    parameters:
      - { name: after, in: query, required: false, schema: { type: string, description: "The change number saved after the last sync; 0 for all rows, default 0" } }
      - { name: limit, in: query, required: false, schema: { type: string, description: "Rows per page, 1 to 1000, default 500" } }
      - { name: year,  in: query, required: false, schema: { type: string, description: "The academic year's first calendar year, as 2031 for 2031-32; 0 for every year, default 0" } }
    responses:
      "200": { content: { application/json: { schema: { $ref: "#/components/schemas/EnrollmentPage" } } } }
      "401": { description: missing, unknown, revoked or expired key }
      "403": { description: the key lacks students:read }
components:
  schemas:
    EnrollmentPage:
      type: object
      required: [items, cursor, hasMore, dataUpdatedAt]
      properties:
        items: { type: array, items: { $ref: "#/components/schemas/Enrollment" } }
        cursor: { type: integer }
        hasMore: { type: boolean }
        dataUpdatedAt: { type: [string, "null"], format: date-time }
    Enrollment:
      type: object
      required: [id, changeNo, removedAt, offeringId, sazCode, academicYear, programmeRecordId, student, status, isStudentActive, isForced, kind, groupNo]
      properties:
        id: { type: string, description: "enr_..." }
        changeNo: { type: integer }
        removedAt: { type: [string, "null"], format: date-time, description: "set when САЗ's parsed list no longer has the student" }
        offeringId: { type: string, description: "off_..., the id Rate UKMA stores as CourseOffering.ukma_data_id" }
        sazCode: { type: string }
        academicYear: { type: integer }
        programmeRecordId: { type: string, description: "spr_..., one programme record (ADR-0013); never the САЗ cdoc" }
        student:
          type: object
          required: [id, email, firstNameKey, fullName, programme]
          properties:
            id: { type: string, description: "stu_..." }
            email: { type: [string, "null"] }
            firstNameKey: { type: [string, "null"] }
            fullName: { type: string }
            programme: { type: [string, "null"], description: "the programme the record names (spec_name), without a level" }
        status: { type: string, enum: [enrolled, unenrolled] }
        isStudentActive: { type: boolean }
        isForced: { type: boolean }
        kind: { type: string, enum: [compulsory, prof_oriented, elective] }
        groupNo: { type: [integer, "null"] }
        studyYear: { type: integer, description: "the student's year of study when САЗ listed them" }
```

### 2. Rate UKMA: sync source `enrollments`

1. **Run.** A new `SyncSource.ENROLLMENTS` job, `build_enrollment_proposals`, runs nightly at 03:30, after `build_catalog_proposals`. It reads `/v1/enrollments` for the current academic year and the next, from change number 0 every time, because a diff needs each whole list; the run records the highest change number it saw. No cursor per year is kept for now: reading from a cursor would need the previous run's whole list stored on our side, and the full read of two years is about 90,000 rows, seconds of work at night. A cursor becomes worth it only if that read grows slow. A run whose read overlaps a UKMA Data crawl fails (`data_changed`), and so does one that would drop more than a fifth of the attended enrollments in the offerings it read (`mass_drop`); offerings UKMA Data did not list do not count, so a partial read cannot dilute the share. A run that fails leaves the previous run's changes in place, as in ADR-0022 item 1.
2. **Scope of the writes.** Only offerings of the current academic year or later that are linked (`ukma_data_id` set) are touched. Past years are history the site rates by. Unlinked offerings stay with `cancelled_offering`/`replaced`.
3. **Students (ADR-0013).** `Student` gains a nullable unique `ukma_data_id`, added by migration; it is filled only through an approved change. A UKMA Data student maps to the Rate UKMA student with that id. Otherwise it maps to the one unlinked student with the same email (case ignored) and normalised first name (`account_name_matches`). The run proposes `link_student`. When several candidates match, or two UKMA Data students match one Rate UKMA student, the run skips that student and counts the skip (`ambiguous_student`, `student_claimed`); none of their enrollments is dropped. A Rate UKMA student with no email cannot be matched at all: their enrollments are never dropped (`site_student_without_email`), and a САЗ student on the same list with the same first name is not created again (`may_be_site_student`). When there is no candidate, the run proposes `new_student` (name, email, speciality and start year from САЗ's record); that covers students the scraper never imported. Two UKMA Data students are never merged because they share an email.
4. **Kinds.** The run diffs, per linked offering, UKMA Data's attended set against Rate UKMA's. UKMA Data's `status = enrolled` maps to `ENROLLED`, or to `FORCED` when `isForced`. A removed row or `unenrolled` means not attended. Group `enrollments`:
   - `new_enrollment`: a student САЗ lists who has no row here. The apply creates the row.
   - `dropped_enrollment`: a student attended here that САЗ's parsed list no longer has. The apply sets `DROPPED`, as `cancelled_offering` does; no row is deleted.
   - `change_enrollment`: a row whose status differs from САЗ's: `ENROLLED` ↔ `FORCED`, or a `DROPPED` row САЗ lists again.
   - `link_student` and `new_student`, as above. A `new_enrollment` requires its student's change, and approving it takes that change along.
5. **Review.** Every enrollment change is titled «<САЗ code> <course title>». In the console, `catalog_sync apply --source enrollments --q 365092` takes one offering's list whole across groups, with the student changes it needs. /data lists enrollment runs, but its review screens stay on the catalog for now: enrollment review goes through the console only, which superusers already use for catalog decisions, until a month of reviews shows what a browser screen needs. A source choice on /data's review screens is a later change. The run's counts hold each kind, each skip reason and the number of offerings touched. Students are shown by their UKMA Data id; names come from Rate UKMA's own rows when a superuser opens one.
6. **Never automatic, at first.** `dropped_enrollment`, `link_student` and `new_student` join the never-auto set (`SyncKind.never_auto`; until 2026-12-19 drops went through `SyncKind.drops_enrollments`, see ADR-0022), and the check constraint is rebuilt. `new_enrollment` and `change_enrollment` are never-auto too until a month of runs has matched the reviews. Making them `auto` is a policy change with its own decision. (`new_enrollment` and `new_student` can be `auto` since [2026-12-24](#update-2026-12-24-new-students-and-enrollments-can-apply-automatically), withdrawals and put-backs since [2026-12-29](#update-2026-12-29-withdrawals-and-put-backs-can-apply-automatically).)
7. **Stale and revert.** `before` holds the enrollment's status the run saw. The handler re-checks it under row locks and turns the change stale when it differs. A revert writes the old status back. A reverted `new_enrollment` becomes `DROPPED` rather than deleted, because a rating may hang on it. A reverted `link_student` clears the id; a `new_student` stays, since САЗ lists the person.
8. **The scraper.** Once two consecutive nightly runs apply cleanly on live, `insert_scraped` refuses `--enrollments-only` too, and the scraper is deleted in a later PR (ADR-0022 item 10).

### 3. How it resolves the open cases

- **Case B (367003).** First, UKMA Data merges the typo course into «Багатозадачне та паралельне програмування» (`courses merge`), and Rate UKMA approves the resulting `merge_courses`. 365092 and 367003 then share one course, so the planner no longer adds 367003's course as a second mandatory course for ІПЗ. The enrollment run then reads 367003's list, which holds only КН students, and proposes 56 `dropped_enrollment` changes. After approval each of those students has the discipline once, at 4 credits. Without the merge, the drops alone would bring 367003's course back as a mandatory course for every ІПЗ 4th-year: both cards list ІПЗ as compulsory on two course ids. So the merge goes first.
- **Linked-linked duplicates.** Whichever card's list lacks the student gets a `dropped_enrollment`. A real two-part course keeps both rows, because САЗ lists the student on both.
- **Stale enrollments since 2026-10-31.** Every change since the last scrape arrives as `new_enrollment` or `dropped_enrollment` on the next run.
- **Accounts with no student.** Students the scraper never imported arrive as `new_student` and are linked at their next sign-in.

### 4. Rollout

1. **Parser PR:** scope migration, endpoint, list SQL, wire schema, regenerated `openapi.json` and tests against Postgres. It deploys to UKMA Data live through its own pipeline. Nothing reads the endpoint yet.
2. **New key.** Scopes are fixed when a key is made, so each environment gets a new Rate UKMA key with the scopes its old key holds plus `students:read`: on live that is `catalog:read`, `instructors:read`, `review:read` and `review:decide` (ADR-0022); staging keeps its own set without `review:decide`. We store it in that environment's backend secret and revoke the old key after the deploy.
3. **Backend PR:** `Student.ukma_data_id` migration, the source, kinds and handlers, the regenerated `ukma_data_api.py`, and tests. The job is registered behind a server-only waffle switch, `enrollments_sync`, off by default (`docs/feature-flags.md`).
4. **Staging first.** Turn the switch on against the staging key. Compare the first run's counts with a SELECT simulation, as was done for `replaced`. Approve one offering and check its ІНП.
5. **Live.** Turn the switch on and review the first run per offering. Start with 367003 after the merge.

### 5. Rollback

- **Stop.** Turn the `enrollments_sync` switch off. Proposed changes stay unapplied and can be rejected in bulk.
- **Undo.** Revert applied changes per batch from the console. Each revert writes back the old status recorded in `before`.
- **Cut access.** A key's scopes cannot be changed, and the backend key also carries the catalog, instructor and review scopes. So issue and deploy a replacement with the old scopes minus `students:read`, then revoke the key that has it. The endpoint and scope stay in UKMA Data, and nothing else reads them.
- **Schema.** `Student.ukma_data_id` is nullable and only added, so the backend can roll back one version without a down migration (expand, then contract).

### 6. Privacy

- **Off by default.** `students:read` is not a default scope. Only Rate UKMA's backend key holds it, and the browser never sees a key.
- **Audited.** UKMA Data audits every read with its route and row count, never values.
- **No new kind of data.** Rate UKMA stores nothing it does not store today: name, email, speciality, enrollment status. `cdoc`, group numbers and `is_student_active` are not stored.
- **Ids and counts only, but for new students.** `SyncChange` payloads, logs and notes carry ids and counts, not names or emails. The one exception is `new_student`: there is no Rate UKMA row to render a name from yet, and the apply does not call UKMA Data, so its payload holds the name and email the apply writes, and its title shows the name to the person approving. These are the fields the `Student` row will hold, in the same database and visible to superusers only. Logs carry ids, counts and error types, never a payload.
- **No real data in tests.** Fixtures use invented students (repo rule, parser `*.fixture.ts` rule).

## Consequences

* ✅ Each enrollment fix comes from САЗ's own list, through a recorded, revertible change that the next sync keeps.
* ✅ Resolves case B after the merge, the stale linked duplicates, and the 2026-10-31 freshness gap.
* ✅ Lets the scraper go: no more 2-3 hour manual runs.
* ✅ Students the scraper missed get a profile, so their sign-in stops ending in 403.
* ⚠️ The first live run may propose thousands of changes. Review is per offering, but it is still a review load until the adds become `auto`.
* ⚠️ A schema change on `Student` and a new identity path. A wrong `link_student` shows one person another's courses, so it stays never-auto.
* ⚠️ Correctness now depends on UKMA Data's students pages parsing. A САЗ change to the list format keeps the last good rows (A7), so the ІНП goes stale instead of wrong. The parser alerts (ADR-0024) must cover `lists_kept`.
* ❌ Not ready for the 19–30 December window: it needs two PRs, a key rotation and a staging run. Until then, case B stays as it is.

## Considered Alternatives

1. **Run the scraper nightly, with removals.**
   * Rejection Reason: it needs the university account in Rate UKMA, takes 2-3 hours, and duplicates what UKMA Data already reads safely. Its lists have no "page parsed" signal, so a failed page would look like an empty list and drop everyone on it.
2. **Drop per heuristic in Rate UKMA (prefer the card that lists only the student's speciality).**
   * Rejection Reason: it guesses where САЗ knows. Both 365092 and 367003 list ІПЗ as compulsory, and a real two-part course would lose a half.
3. **A one-off script on live for the 56 students.**
   * Rejection Reason: a hand edit with no record or revert; the owner ruled out manual production fixes; and the next scraper import could restore the rows.
4. **Hide duplicates in the ІНП without changing data.**
   * Rejection Reason: the owner wants to see every change first (ADR-0022, update 2026-12-10). The rows would stay wrong for ratings and counts.
5. **A per-student endpoint (`/v1/students/{id}/enrollments`).**
   * Rejection Reason: it does not page by change number, so a reader cannot apply removals incrementally (spec rule 5).

## Update 2026-12-24: New Students and Enrollments Can Apply Automatically

Amends section 2, item 6, which kept every kind manual until a month of runs had matched the reviews. On 2026-12-24 the owner decided not to wait the month for additions. Students correct their ІНП from 19 to 30 December, and in that window 302 changes waited up to several days for a person, so a student who had signed up for a course did not see it in «Мій ІНП».

- **Policy.** `new_enrollment` and `new_student` leave the never-auto set; migration 0057 rebuilds the check constraint. Their policies stay at `needs_approval` until a superuser sets them to `auto`. They go together: an enrollment of a student the site does not have waits for its `new_student`.
- **Nightly apply.** `build_enrollment_proposals` now ends as the catalog run does: it applies the kinds that are `auto`, in a decision with no person on it, from data at most 36 hours old.
- **Still a person.** `link_student` can show one person another's courses. `dropped_enrollment` can come from a partial crawl. `change_enrollment` rewrites a row a student already has; a course the student dropped and took again arrives this way, so it still waits.
- **Waiting on a link.** A `new_enrollment` whose student needs an unapproved `link_student` stays proposed; the rest of the run applies.
- **Revert.** Set `new_enrollment` to `needs_approval`, then revert the decision: its enrollments become `DROPPED` and the students stay (item 7). The next read proposes such an enrollment as `change_enrollment`, so it does not come back by itself.
- **No stop on a large batch.** Large batches of additions are normal: a new academic year, or a newly linked card with its whole list. A stop would hold students' courses back exactly then. The failure that would add rows in bulk by mistake, UKMA Data giving students new ids, also drops the old ids' rows, so `mass_drop` fails that run before anything applies.
- **Cancelled courses.** САЗ keeps listing the students of a course it marks «Курс не відбувся», so the run proposed again each night what `cancelled_offering` had dropped (83 of the 86 `change_enrollment` changes waiting on 2026-12-24), and an automatic `new_enrollment` could have put a student on such a card. The run now also reads UKMA Data's offerings and leaves alone, whole, a card that is `not_held` or that САЗ no longer lists: no additions, no status changes and no drops, which stay with `cancelled_offering`. The run counts these cards as `not_held_offering`.
- **Held again.** The run reads the status anew each night, so a card САЗ holds again is compared again. Students with no row on it are added as usual. Those `cancelled_offering` had dropped come back as `change_enrollment`, which a person approves. The applied `cancelled_offering` change was rejected as the source: it says what САЗ said that night, not now.
- **Replaced cards.** `cancelled_offering` with status `replaced` covers only cards UKMA Data does not list, and this run touches only cards linked to UKMA Data, so it cannot bring one back. A linked duplicate САЗ marks `not_held` is covered by the rule above.

## Update 2026-12-29: Withdrawals and Put-Backs Can Apply Automatically

Amends section 2, item 6, and the update of 2026-12-24 («Still a person», «Revert» and «Held again»). On 2026-12-29, 503 `dropped_enrollment` changes waited for a person, so students who had left a course in САЗ still saw it in «Мій ІНП». All 503 were explicit: САЗ keeps a student who left on the list and marks them «виписано» (`status: "unenrolled"`, edge case D8). That mark, unlike a missing row, cannot come from a page that failed to load.

- **Explicit withdrawal.** A `dropped_enrollment` can apply by policy when UKMA Data has a live `unenrolled` row for the linked student on that offering and no live enrolled one.
- **Vanished student.** With only a removed row, or none, the change still waits for a person.
- **Put back.** A `change_enrollment` can apply by policy when the site has the student as `DROPPED` and САЗ lists them as enrolled. A wrong or undone withdrawal therefore heals with the next read. It still waits when the student's `link_student` is not approved. `ENROLLED` ↔ `FORCED` stays with a person.
- **A mark on the change, not new kinds.** Both kinds leave the never-auto set (migration 0059 rebuilds the check constraint), and the run writes `auto` into the payload of the changes above. The apply step takes only those. A second kind for each case would repeat the labels, payloads, handlers, revert rules and API enum of the first. The price: the database no longer refuses `auto` for these kinds, so the code alone keeps a vanished student waiting. A change from before the mark has none, so it waits until the next read replaces it.
- **Policy.** Both stay at `needs_approval` until a superuser sets them to `auto`.
- **Guards.** `data_changed` and `mass_drop` fail the run before anything applies, so they stop automatic withdrawals too. A per-course hold and a nightly limit were rejected: САЗ is the source of truth, and each would bring back the wait for a person.
- **Own approval.** Withdrawals apply in a decision of their own, as cancellations do, so undoing them leaves the night's additions alone.
- **Revert.** Set `dropped_enrollment` to `needs_approval`, then revert the decision: the old statuses return. The next read proposes the withdrawal again while САЗ still says «виписано»; it waits, and applies once the kind is `auto` again.
- **Reverted additions.** A reverted `new_enrollment` is `DROPPED`, so with `change_enrollment` on `auto` the next read puts it back. To keep it out, set `change_enrollment` to `needs_approval` too.
- **Course held again.** Students `cancelled_offering` had dropped now come back by themselves.
- **Reviews.** A withdrawal writes only the enrollment's status. Ratings, reviews and votes stay. As with every `DROPPED` row, the student cannot rate that offering and does not see it, or their review of it, among their own courses and ratings. If they attend no other offering of the course, they cannot cast or change votes there. The API still lets them edit or delete their review, but the site shows no buttons for it.
