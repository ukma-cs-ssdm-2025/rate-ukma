# ADR-0022: Rate UKMA Syncs from UKMA Data Through Recorded Runs and Approved Changes

## Status

Proposed. Amends [ADR-0020](0020-planned-teachers-and-in-app-scheduler.md): the teacher sync records its changes and waits for approval instead of writing them directly.

## Date

2026-11-22

## Context

Rate UKMA's catalog (faculties, departments, courses, offerings, their terms and specialities) comes from `src/backend/scraper`, run by hand. [ADR-0011](0011-saz-data-service.md) moved САЗ crawling to UKMA Data and left Rate UKMA a sync importer to write. [ADR-0020](0020-planned-teachers-and-in-app-scheduler.md) added the in-app scheduler and the first sync, for teachers, which writes every difference it finds straight away and keeps no record of it.

- **The catalogs agree almost everywhere.** On 2026-11-21, 24,290 of Rate UKMA's 24,345 offerings existed in UKMA Data by САЗ code, in the same year; 5,101 of 5,492 courses mapped one-to-one and held 1,888 of 1,929 ratings.
- **Course groups differ in one way.** UKMA Data merges a course across a department handoff; Rate UKMA keeps a course per department. 190 UKMA Data courses span 381 Rate UKMA courses; with 9 split courses, 11 rated courses (41 ratings) are involved. Some are real handoffs, some different courses with a generic title.
- **Ratings, enrollments and plans hang on offerings.** Moving an offering moves them to another course page.
- **The owner wants to see every change before it lands**, teachers included, and to decide per kind of change, without a deploy, which ones may later apply by themselves.
- **UKMA Data may be down or serve partial data.** Rate UKMA must keep working and must not read a short answer as removals.

## Decision

Every sync from UKMA Data is one system of recorded runs, recorded changes and per-kind policies, shown on /data.

1. **Runs.** Each execution of a sync (source `teachers` or `catalog`) is a `SyncRun` with its start and finish, the change numbers it read from and up to and those its applies saved, its status, and counts per group. A failed run leaves the previous run's changes in place.
2. **Changes.** Each difference a run finds is a `SyncChange` with its group, kind, before → after and state: `proposed`, `applied`, `rejected` or `superseded`. A run's success supersedes the source's older proposed changes; an unapproved change comes back the next night if it still differs. A change whose row changed since the run is superseded as stale when an apply meets it. An offering's teacher link changes apply or retire as one unit: when one is stale or rejected, the rest of that offering's links are superseded too, and rejecting a new teacher rejects every offering's links that need that teacher.
3. **Policies.** Each kind of change has a policy, `needs_approval` or `auto`, stored in `SyncPolicy` and edited by superusers on /data without a deploy; every edit writes a `SyncPolicyChange` (who, when, old → new) in the same transaction. A missing row means `needs_approval`, so every kind, teachers included, starts there and no data migration seeds it. Kinds in group `mapping` and kinds that move ratings between courses can never be `auto`: the set is derived from the kind registry, and a database check constraint, the policy service, the policy API and the auto path each refuse it, with tests.
4. **Applying.** A superuser's approval and a policy's auto apply run the same code: only the current run's changes (a run over 48 h old after a confirm naming its age; never by policy past 36 h), under the source's advisory lock, in one transaction, after a stale pre-pass, with a `SyncApproval` row written first (user null for an auto apply). A change applies only when the rows it requires exist; otherwise it waits. A preview runs the same code and rolls back.
5. **Teacher sync.** `sync_offering_instructors` records `teacher_created`, `teacher_link_added` and `teacher_link_removed` changes instead of writing links. Since every kind starts at `needs_approval`, teacher changes wait on /data from its deploy on; it ships after the approve controls.
6. **Catalog sync.** A scheduled job, `build_catalog_proposals` (02:30 UTC, behind the waffle switch `catalog_sync_proposals`, which no migration creates: a missing switch is off, and `manage.py waffle_switch catalog_sync_proposals on --create` turns it on per environment), reads UKMA Data's whole catalog from change number 0 and records a run with five groups: link, new, change, mapping, removed. A short read fails the run.
7. **Identity.** Rate UKMA keeps its own rows and stores UKMA Data's ids on `CourseOffering`, `Course`, `Department` and `Faculty`. Several Rate UKMA courses may link to one UKMA Data course when staff keep them apart. Only a staff answer moves offerings between courses; answers are durable decisions with the premise they were made on, re-asked when the premise changes. Mapping rules: offerings by САЗ code; a course by the UKMA Data course holding most of its offerings, recomputed nightly, a changed result asked, not applied; the semester field is the last term; specialities are only added; rows Rate UKMA cannot store are skipped and counted at run time; nothing leaving САЗ is deleted (a `removed` change is acknowledged, never applied).
8. **Merges.** A merge moves every offering of a course under row locks and deletes the course only once it is empty, so no rating, enrollment or plan is lost. After a catalog apply the cache is cleared except sessions.
9. **Types.** UKMA Data's OpenAPI file is the only description of its API: Rate UKMA generates its pydantic models from it and CI fails when they are stale. Rate UKMA's own sync API uses ordinary serializers that reference those types.
10. **The scraper.** Its import refuses to run once any row is linked; the scraper itself stays until enrollments have their own sync.

Open for the owner: D1 keeping courses apart against spec rule 9; D3 bulk keep-apart for unrated questions; D4 never removing specialities; D5 deleting a course emptied by a merge; D8 which kinds go `auto`, and when; D11 a rejected change returning the next night; D13 auto leaving a catalog change on rated rows for a person (teacher link changes are not held back, as the teacher sync always wrote links on rated offerings); D14 real teacher names on staging.

## Update 2026-11-22: Decisions Move to the Console

The /data approval UI is replaced by a console command. A superuser, usually through a Claude session, decides changes with `manage.py catalog_sync` (`status`, `show`, `apply`, `reject`, `answer`, `policy`). It calls the same services the removed endpoints called, so locks, the 48-hour stale check and the never-`auto` kinds hold as before. Every write command is a dry run unless `--yes` is given, and `--by <username>` records the superuser the decision belongs to.

/data becomes read-only: it shows what changed, what waits per group, what was applied by whom and when, the policies, and the count of open UKMA Data review cases. The write endpoints only that UI used are removed: policy update, approve, reject, change answer, keep-apart for unrated questions, preview, bulk question answers and the active-approval lookup. The preview tokens of item 4 are no longer issued; the console's dry run takes their place. Runbook: [catalog-sync-console.md](../../runbooks/catalog-sync-console.md).

Why: the approval screens took most of the sync's UI code and still needed a person to read every change, while a dry run in the console prints the same list, old → new, in one step that Claude can read back and explain.

## Update 2026-11-23: One Decision Service, Revert and a Journal

Decisions come back to /data, but through one service rather than the removed endpoints. `rating_app.sync.decisions` is the only entry for writes (`preview`, `apply`, `reject`, `revert`), and `rating_app.sync.journal.entries` is the only entry for history. The console and the new superuser API call them; an import test fails when a view or `management/commands/catalog_sync.py` imports `sync.apply` or `sync.revert` directly, so the two surfaces cannot drift.

- **Preview and apply.** A preview runs the same apply code in a rolled-back transaction and issues the existing `SyncPreview` token. Apply sends the token back; a selection whose size, run or user changed is refused as `selection_changed` («Список змінився. Перегляньте ще раз.»). A `client_key` retry returns the first result instead of «немає змін».
- **Timing margin.** The biggest group is all four link kinds, about 29 460 changes. A dry run applying them took 16.1 s on a local copy of the staging database (after #954; before it, course links failed). Staging ran the failing dry run about 1.8 times slower than local, which puts a full link apply on staging at about 29 s. nginx gives `/api/` 60 s and cuts the connection without stopping gunicorn, so a request must finish well under it. The UI applies at most 5 000 changes per request (lowest change ids first) and reports the rest; the console keeps no cap. An apply passed a deadline checks the clock between handler batches: past 40 s it raises, rolls the whole transaction back and refuses as `deadline_exceeded`. With a deadline it also sets `SET LOCAL statement_timeout = '30s'`, so one slow statement cannot outlive the request.
- **Revert.** A revert is a new `SyncApproval` with action `revert` and a `reverts` foreign key to the original; its changes keep their original `approval` foreign key, so history still counts them under the decision that applied them, and move to the new state `reverted`. It always starts as a dry run listing every blocker in Ukrainian, is all-or-nothing, and takes the same source advisory lock as apply. It writes only the keys each change wrote, from `before`. Revertible: `link_*`, `relink_course`, `change_*`, `move_offering`. Not reverted: `new_*` («Лише вручну: нові записи вже можуть мати оцінки»), `merge_courses` and `place_offering` («Лише вручну, з резервної копії бази»); `removed_*` wrote nothing, so there is nothing to undo. Blockers are: the record no longer holds what the apply wrote (the same comparison as `is_stale`, departments by id); a later, not-reverted applied decision touched the same record or has a change requiring one here; the kind is currently `auto`, so the nightly job would apply it again; and a `move_offering` that merged study plans away, whose count the move handler records in the approval's counts. A reverted relink or move also supersedes its live mapping answer, or the builder would propose it again.
- **Auto applies leave the request.** A human approve no longer runs `apply_by_policy`; auto kinds apply only in the nightly `build_catalog_proposals`, so a click does not inherit the auto path's time.
- **Journal.** `journal.entries(limit, before)` merges approvals (apply, reject, revert; by a person or by the nightly job), policy changes and mapping answers, newest first, each with who, when, counts, outcome and whether it can be reverted with the reason. `catalog_sync log` and the /data «Журнал» read it.

## Consequences

- ✅ No change reaches Rate UKMA without a person until a superuser sets its kind to `auto`, and every policy change is audited.
- ✅ Every sync, teachers included, leaves a record: what each run proposed, who applied or rejected what, and what applied by itself.
- ✅ Rate UKMA keeps working when UKMA Data is down: pages read Rate UKMA's own tables; only new runs stop.
- ✅ Re-running is safe: each run compares two states, so applied changes vanish and unapproved ones come back.
- ✅ Most of the 268 offerings the teacher sync skipped arrive through the catalog's group `new`.
- ⚠️ Teacher links stop updating by themselves: from the deploy of the teacher change on, a superuser approves them, until their kinds are set to `auto`.
- ⚠️ A full catalog read every night (~35 requests) instead of the incremental read in spec rule 5.
- ⚠️ Mapping questions need a person; 199 on the first night.
- ⚠️ Rate UKMA's course groups may differ from UKMA Data's on purpose.
- ❌ Specialities UKMA Data does not know stay in Rate UKMA unchecked until UKMA Data learns them.
- ❌ The scraper cannot be deleted until enrollments have their own sync.

## Considered Alternatives

1. **Apply every change at once, as the teacher sync did.** Rejected: a merge moves ratings between course pages, and the owner wants to see changes first.
2. **A separate model and page per source.** Rejected: two review flows to learn and maintain; the owner wants one place for every sync.
3. **Policies in settings or switches.** Rejected: a change needs a deploy and leaves no audit of who changed what.
4. **Read only rows above the saved change number.** Rejected: with changes applied separately, moving the number after a partial apply loses the rest, and not moving it is a full read anyway.
5. **Take UKMA Data's course groups as they are.** Rejected: 11 rated courses would merge, some of them different courses.
6. **Decide mapping questions in UKMA Data's review cases.** Rejected for now: UKMA Data opened no `course_match` case, and a merge there merges for every reader; keeping two courses apart is Rate UKMA's choice.

## Update 2026-11-23: UKMA Data Decisions from /data

UKMA Data's review cases and course merges change data every reader of UKMA Data sees. Rate UKMA proxies them for superusers and lets the key's scopes decide where the buttons work.

- **One key.** The decision calls (`POST /v1/review-cases/{id}/decide`, `POST /v1/courses/{id}/merge`, `POST /v1/courses/{id}/unmerge`) use the same `UKMA_DATA_API_KEY` as the lists. A second, decide-only key was considered and dropped: live's key already holds `review:decide`, so a separate key would add a secret without narrowing what a leaked live key can do. Staging's key has only `review:read`, and it must never get `review:decide`.
- **The scope guard.** The /data buttons are enabled when the status endpoint's `scopes` include `review:decide`. Every decision endpoint reads the key's scopes (`GET /v1/key`) before calling UKMA Data; without `review:decide` the answer is 403 `ukma_data_forbidden` with «Тут лише перегляд: рішення змінюють спільні дані САЗ». So live has working buttons and staging does not. Superuser-only permission stays on the view as before. A case or course id goes into UKMA Data's URL path, so the routes and `into` accept only `[A-Za-z0-9_-]{1,64}` and answer 404 or 400 before any call; UKMA Data's ids (`rev_…`, `crs_…`) fit.
- **UKMA Data's answers.** 204 is done. 404 is «UKMA Data не знає такої справи або курсу»; 409 is a refusal with a Ukrainian detail per reason (`same_course`, `course_merged`, `target_merged`, `level_mismatch`, `not_merged`, `not_student_match`, `not_open`); an unavailable service keeps the 502 answer the read endpoints use, also when it fails while the key's scopes are read. There is no parser dry run and no Rate UKMA preview, so the confirm names the case or both courses instead.
- **`UkmaDataDecision` is Rate UKMA's audit.** UKMA Data's own log keeps only the key id, so Rate UKMA writes who (user), what (action, target id, related id), how it ended (done, refused, failed) and the reason or error for every attempt that reached the service. The row is written before the call, as `failed` with `no_answer`, and settled after it, so a decision UKMA Data took is never left without who sent it. `journal.entries` merges these rows into «Журнал» and `catalog_sync log` as «Рішення в UKMA Data» — «об'єднано», «роз'єднано» or «та сама людина» — refused and failed ones included with their error. A merge is undone by an unmerge, which is another decision, not a silent row edit.

## Update 2026-11-24: Review by Step, in Words

The owner found the group screens hard to read: raw payloads, САЗ code lists, and a dry run of up to 5 000 changes on every open. /data now reviews by what a student would notice.

- **Steps.** «Чекають рішення» shows the summary's steps in apply order: exact links, links to check, new records, changes without ratings, changes with ratings, questions, removed. Each opens a table of its changes.
- **Words, not payloads.** Each change carries `view` (`rating_app.sync.view`): its title, department, semester and only the fields a student sees, old and new, with terms and exam types in Ukrainian. Ids, САЗ codes and JSON stay out of the row.
- **Narrow selections.** `preview`, `apply` and `reject` take `rated`, `match`, `changed_field` and `exclude_ids` with `group`, resolved by the same `selection.filter_ids` as the console; `pending` returns `changed_fields` counts for the field filter.
- **Dry run on demand.** Opening a step lists rows from `pending`; the dry run runs only when the person presses «Застосувати».

## Update 2026-11-28: Questions and Rules on /data, Parts of One Apply

The console stays, but the last console-only decisions move to /data too, through the same `rating_app.sync.decisions`.

- **Questions.** The «Питання» step answers each mapping question (`questions/{change_id}/answer/`), keeps every unrated question apart in one action (`questions/settle-unrated/`) and applies the answered ones with the usual preview and apply. The console's `catalog_sync answer` does the same.
- **Rules.** «Правила» switches a kind between `auto` and `needs_approval` (`policies/{kind}/`) and lists who changed what, from the same `SyncPolicyChange` audit as the console.
- **One apply, several parts.** The UI sends at most 5 000 changes per request, so a large apply is several approvals. The first request sends a fresh `batch_key` UUID and every following part repeats it; `SyncApproval.batch_key` stores it and the journal returns it, so «Журнал» shows one row for one action. Approvals from before this update have no key and show one row each; grouping by time was rejected because two people applying the same group minutes apart would merge.
- **Typed counts.** An approval's `counts` is a typed object in the API (`SyncApprovalCountsSerializer`, extended for journal entries), not a free dictionary, so the webapp reads named fields from the generated client.

## Update 2026-12-10: A Cancelled Course Drops Its Enrollments

Amends item 7: a `removed` change is still never applied to the catalog, but the new `cancelled_offering` kind in that group writes enrollments.

САЗ marked «Дані та суспільство» for 2026/27 (САЗ 365001) «Курс не відбувся», and UKMA Data lists the offering as `not_held` with no students. Rate UKMA still held 21 attended enrollments on it, imported by the scraper before САЗ cancelled the course, so the course stayed in those students' ІНП. None of the existing paths could remove it: the catalog sync ignored an offering's САЗ status and never touched enrollments, `removed_*` changes only acknowledge (item 7), and the scraper's enrollments-only mode only adds or updates rows. On 2026-12-10, 51 offerings of 2026/27 were in the same state on live (counted against UKMA Data), and the first run on a copy of staging proposed the same 51.

- **Kind.** `cancelled_offering`, group `removed`. The nightly read proposes it for a Rate UKMA offering matched to a UKMA Data offering whose status is `not_held`, that is not removed, that belongs to the current academic year or later, and that students still attend (`ENROLLED` or `FORCED`). Past years are left alone: their enrollments are history the site rates by.
- **Before and after.** `before` holds the attended count the run saw; `after` writes 0. The snapshot reads the count per offering in one grouped query. A count that changed since the run makes the change stale, both in the stale pre-pass and again under the row locks in the handler, so an enrollment added in between is never dropped unseen.
- **Apply.** The handler sets those enrollments to `DROPPED`, which the ІНП and every attended-enrollment check already ignore, and records each dropped enrollment with its old status in `after.dropped`. No row is deleted. The approval counts `enrollments_dropped`.
- **Never automatic.** A kind that drops students' enrollments joins the never-auto set (`SyncKind.drops_enrollments`), so the check constraint, the policy service and the auto path refuse `auto` for it; migration 0053 rebuilds the constraint.
- **Revert.** Revertible: the revert gives each enrollment in `after.dropped` its old status back. It is blocked, like every revert, when the record changed after the apply; here that means a student is attending the offering again.

Considered: deleting the enrollments (rejected: not revertible, and a rating may hang on the same student and offering); hiding `not_held` offerings in the ІНП without a decision (rejected: the owner wants to see every change first, and САЗ's label is sometimes wrong for a course that did run); an enrollments endpoint in UKMA Data with a full enrollment sync (the right end state, item 10, but a parser API change and a much larger sync).

## Update 2026-12-18: A Course That Left САЗ Drops Its Enrollments Too

Extends the 2026-12-10 update: `cancelled_offering` also covers an offering САЗ no longer lists.

САЗ sometimes replaces a card: for 2026/27, «Кваліфікаційна робота» of Прикладна математика had two cards, 365281 (fall, spring and summer, 15 credits each) and 365288 (summer, 14 credits), and the scraper enrolled the same 28 students on both. САЗ no longer lists 365281, and for a card that left САЗ the sync proposes only `removed_offering`, which acknowledges (item 7). The enrollments stayed, so each of those students saw the thesis four times in the ІНП, at 59 credits. The same pattern holds for other coursework and thesis cards.

- **Proposal.** The nightly read also proposes `cancelled_offering` for an offering it would report as `removed_offering` (linked to a removed or missing UKMA Data offering, or unlinked with a code UKMA Data lists only as removed) when it belongs to the current academic year or later and students still attend it. `after.status` is `removed` instead of `not_held`; the console and /data say «Семестр зник з САЗ» for it.
- **Both changes stay.** `removed_offering` is still proposed for the same offering and still writes nothing. The two are decided apart, so acknowledging what left САЗ never drops enrollments by itself.
- **Unchanged.** Apply, the stale check, never-auto and revert are the 2026-12-10 ones; past years are left alone.

Considered: a separate kind (rejected: a migration for the never-auto constraint and a second copy of the apply and revert for the same write); making `removed_offering` itself drop enrollments (rejected: it would become never-auto for every removal, most of which have no students).

## Update 2026-12-19: A Card САЗ Replaced Drops Its Enrollments Even When UKMA Data Never Listed It

Extends the 2026-12-18 update. That path needs UKMA Data to list the old code as removed, and on live it has never proposed a `removed_offering`: UKMA Data never listed 365281 at all, so it is "a code UKMA Data never listed", which is not a removal. On 2026-12-18 live held five unlinked offerings of 2026/27 in the same state (two coursework and thesis cards and three history and ecology cards), with 174 attended enrollments of 135 students, and every one of those students also attended a linked offering of the same course in the same academic year.

- **Proposal.** The nightly read also proposes `cancelled_offering` with `after.status` `replaced` for an unlinked offering of the current academic year or later that UKMA Data does not match, that students attend, and whose every attending student also attends a linked offering of the same course in the same academic year. The snapshot counts those students per unlinked offering in one grouped query (`attended_on_linked`). An offering already proposed as `removed` is not proposed twice.
- **Why "every".** A student who attends only the unlinked card may really be on it (UKMA Data skips cards with no term or no credits), so one such student keeps the whole offering out. Two linked offerings of one course for one student are left alone: both are real САЗ cards, and only UKMA Data's enrollment lists can tell which one the student is on (item 10).
- **Unchanged.** Apply, the stale check, never-auto and revert are the 2026-12-10 ones; the console and /data say what САЗ did in the note.

Considered: hiding the duplicate in the ІНП without a decision (rejected for the reason the 2026-12-10 update gives); a one-off script on live (rejected: no hand edits on prod, and the proposal survives every later sync because it reads only Rate UKMA's own rows).

## Update 2026-12-19: A Speciality САЗ Does Not List Is Proposed for Removal

The catalog read only ever added speciality rows to an offering (`specialities_added` in `change_offering`). A row an older scrape wrote stayed forever, even when САЗ no longer lists that programme on the card. 367003 is the reported case: САЗ lists «Комп'ютерні науки» only, but the site held a second compulsory row for «Інженерія програмного забезпечення». The course page showed both, and the ІНП counts compulsory rows as mandatory courses (`_mandatory_courses`).

- **Proposal.** The kind `change_specialities` (group `change`, one per linked offering) removes the rows whose name is a programme UKMA Data knows but does not list on that card. Two cases prove nothing, so they are never proposed: a name UKMA Data has no programme for (an old or renamed programme), and a card where UKMA Data lists no programme at all (it may not have parsed them). On 2026-12-19, of 615 linked offerings with a row UKMA Data does not list, 377 have no programme in UKMA Data and 243 rows name a programme it does not know; 6 rows pass the rule.
- **Never automatic.** A removed compulsory row takes the course out of the mandatory list of every student of that speciality, so a person approves each one.
- **Stale check and revert.** `before` holds the offering's rows at the read. A row added since keeps the change fresh; a row removed since makes it stale. A revert writes the removed rows back with their kind, and is blocked once a row the apply kept is gone.

Considered: removing every row UKMA Data does not list (rejected: 620 old rows hang on names or cards UKMA Data cannot speak for); a one-off delete on live (rejected: no hand edits on prod, and a proposal survives every later sync).

## Update 2026-12-19: A Cancelled Course Applies Automatically

Amends the "Never automatic" item of the 2026-12-10 update. On 2026-12-19 the owner decided САЗ's «Курс не відбувся» mark is reliable enough to act on without a review, which drops the 2026-12-10 reason for a person ("САЗ's label is sometimes wrong for a course that did run"). The 16 `not_held` changes waiting that day were applied by hand first.

- **Policy.** `cancelled_offering` leaves the never-auto set, so its policy can be `auto`, and on live it is: each nightly read then applies its `not_held`, `removed` and `replaced` changes with no person in the loop. Migration 0056 rebuilds the check constraint without it.
- **Why it is safe.** САЗ's mark is authoritative; the apply only sets enrollments to `DROPPED` and deletes nothing; and every applied decision can be reverted, which gives each enrollment its old status back.
- **Checks kept.** The auto path runs the same stale pre-pass and handler as a person's apply: a count that changed since the read makes the change stale, and a `replaced` change is still re-checked under the row locks, so it is skipped once a student no longer attends a linked offering of the course.
- **Ratings and plans (D13).** A plan no longer holds a `cancelled_offering` back from `auto`: the change writes only enrollments, and a plan is no sign the course ran. A rating on the offering still leaves the change for a person, as a sign the course ran after all.
- **Drops stay with a person elsewhere.** Dropping enrollments no longer makes a kind never-auto by itself; `SyncKind.drops_enrollments` is gone, and `dropped_enrollment` is never-auto through `never_auto`, for the partial-crawl reason in ADR-0027.
- **Own approval.** The nightly apply puts cancellations in an approval of their own, after the other `auto` kinds. A revert is refused whole when its approval holds a kind it cannot undo (`new_*`), so sharing one would break the promise above.
- **Revert.** A reverted change comes back with the next read and would apply again; set the kind to `needs_approval` first, as for every `auto` kind.
