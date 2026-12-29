# UKMA Data conventions

UKMA Data collects NaUKMA data from САЗ and smart.ukma on a schedule and serves it over a keyed HTTP API; Rate UKMA is its first reader. Read [spec.md](../../docs/parser-service/spec.md) for scope and [deployment-infrastructure.md](../../docs/parser-service/deployment-infrastructure.md) for how it runs.

## Run

- Node 24 runs `src/*.ts` directly by type stripping, so dev needs no build: `pnpm api`, `pnpm worker`, `pnpm migrate`, `pnpm reparse`, `pnpm crawl-smart`, `pnpm create-key`, `pnpm revoke-key`, `pnpm list-keys`.
- Docker: `docker compose --profile dev` in `src` starts `parser-api` and `parser-worker`; before the worker, `parser-db-init` creates the `ukma_data` database and role on `parser-db` and `parser-migrate` applies migrations. `parser-db` is the parser's own Postgres 18 with its own volume, on `127.0.0.1:${PARSER_POSTGRES_PORT:-5433}`, as live runs; the Django app keeps `db-rateukma` on Postgres 15.
- Settings: `DATABASE_URL` (every command), `PORT` (api, default 8080), `CORPORATE_EMAIL` and `CORPORATE_PASSWORD` (the university account, for the worker's САЗ crawl and `crawl-smart`), `SAZ_REQUEST_GAP` and `SMART_REQUEST_GAP` (default 1 second), `SAZ_REQUEST_TIMEOUT` and `SMART_REQUEST_TIMEOUT` (default 30 seconds, covering the response body), `CRAWL_INTERVAL` (from the start of one САЗ crawl to the start of the next, default 24 hours, at least 1 hour; the api reads it too, for the next crawl in `/v1/stats`), `OTEL_EXPORTER_OTLP_ENDPOINT` (api and worker, and the `reparse`, `crawl-smart` and key commands as `parser-cli`: export spans over OTLP/HTTP; unset, nothing leaves the process) and `REMOVAL_THRESHOLD` (the share of a year's offerings one run may remove before the removals are held, default 0.05).

## Layout

- `src/main.ts`: the `api`, `worker`, `migrate`, `reparse` and `crawl-smart` commands. `reparse` rebuilds the parsed tables from stored snapshots and sends nothing to САЗ; `crawl-smart` stores the smart.ukma lists once.
- `src/keys/`: API keys, their scopes, and the `create-key`, `revoke-key` and `list-keys` commands. `src/audit/Audit.ts` writes the audit log.
- `src/students/commands.ts` and `src/courses/commands.ts`: the `cases list|show|decide` and `courses merge|unmerge` commands, on the services the review endpoints use. A write command is a dry run unless `--yes`: `ChangeLog.rehearse` runs the same write and rolls it back, and the command prints what it would change. Its audit row has no key, as for every command-line action.
- `src/api/Api.ts` is the endpoint definition; `src/api/http.ts` holds the handlers and the server layer; `src/api/auth.ts` checks the key and scopes and writes one audit row per request whose key exists, a refused one with its reason.
- A permission is a route's `RequiredScopes` (every listed scope) or `RequiredAnyScopes` (any one of them, e.g. `review:read` or `review:decide` to read cases); handlers never branch on the caller's scopes. Data a scope guards gets its own route.
- `src/cli/output.ts`: shared output helpers for the command-line commands (one-line errors, relative times).
- `src/lists/`: the read side of every list: wire schemas in camelCase, the `?after=&limit=` page and the SQL that reads it in change-number order.
- `src/stats/`: the totals behind `/v1/stats`, counts only, never rows.
- `docs/parser-service/openapi.json` is generated from `Api.ts` by `pnpm openapi`; `src/api/openapi.test.ts` fails when the committed file is stale.
- `src/worker/`: the background loop (`crawlLoop.ts`), every `CRAWL_INTERVAL`: crawl (the two latest years and the older year crawled longest ago, `yearsToCrawl`), parse offerings and group them into courses (`src/courses/`), parse students (`src/students/`), then removals (`src/offerings/removals.ts`). Beside it, once a day from the start of the last smart.ukma run, the same loop runs `crawl-smart` and parses the stored lists into `instructors` and `smart_disciplines` (`src/smart/parse.ts`), which `reparse` rebuilds too, then links teachers to САЗ offerings (`src/smart/matching.ts`, `offering_instructors`).
- `src/changes/ChangeLog.ts`: the writers' turn, change numbers and the `changes` trail.
- `src/microsoft/`: the cookie session and Microsoft password sign-in both clients use.
- `src/smart/`: the smart.ukma client and its crawl. The sign-in redirect chain ends on `/get-user?accessToken=…&refreshToken=…`, read from the `Location` header and never requested so no span or log holds the tokens; the API on `smart.ukma.edu.ua` takes `Authorization: Bearer`, the access token lives 5 minutes, longer than a crawl of the four lists, and a held token that gets a 401 or 403 makes the client sign in again once.
- `src/telemetry/telemetry.ts`: the OTLP trace export, server span names by route template, and the tracer wrapper that keeps URL paths and queries out of span attributes, events and exceptions; exports time out after 10 seconds, reply included.
- `src/db/database.ts`: the Postgres layer and the migration list; migrations live in `src/db/migrations/`.

## Rules

- Every write to a numbered table (one with `change_no`) runs inside `ChangeLog.withTurn` and takes `nextval('change_no_seq')` only for rows whose content changed; `ChangeLog.track` adds their `changes` rows. `track` requires the `Turn` service, which only `withTurn` provides, and the `require_turn` trigger fails a statement that writes `change_no` without the turn's lock.
- A new migration is added by hand to the `migrations` record in `src/db/database.ts`; `database.test.ts` checks that its keys are `NNNN_name`, unique by number and in order. Its number only grows: an id at or below the highest applied one is skipped silently.
- The image ships one esbuild bundle (`dist/main.js`), so no code reads files or folders under `src` at runtime.
- `/health` stays keyless and unlogged; Kubernetes probes call it every few seconds.
- Every other endpoint sits in a group with `.middleware(ApiKeyAuth)` and is annotated with `RequiredScopes` or `RequiredAnyScopes`; without one it refuses every key. A list handler calls `Caller.countRows`, so the audit row has the count and never the values.
- A list endpoint takes `PageQuery` and returns `Page(item)`: rows above `after` ordered by `change_no`, removed rows included, so readers apply removals. Never page by time or offset (spec rule 5).
- A write endpoint (start a run, decide a case) records its audit row inside its own transaction, so a failed audit write cannot leave work done behind a 500.
- A token is a `Redacted` value everywhere but the one `create-key` print; never log it.
- The container contract (one image, commands `api`/`worker`/`migrate`/`reparse`/`crawl-smart`/`create-key`/`revoke-key`/`list-keys`/`cases`/`courses`, `DATABASE_URL`, `PORT`, the university account, `/health`) is shared with infra. A change to it updates `deployment-infrastructure.md` in the same PR.
- Review cases are decided from the console, not from Rate UKMA's /data page, which only counts them: [docs/runbooks/catalog-sync-console.md](../../docs/runbooks/catalog-sync-console.md).

## Conventions

Some older code predates these rules. Follow the rule, not the neighbouring file, and name the contradiction in the PR.

Files:

- `PascalCase.ts` when the file defines a class or `Context.Service` and is named after it, as `CrawlStore.ts`; `camelCase.ts` for a module of functions, as `snapshot.ts`.
- `<file>.test.ts` sits beside the file it tests, and `<file>.fixture.ts` holds invented data for it.
- `test` appears in a name only for test files; test helpers go in a `testing` module.

Services and errors:

- A service is a `Context.Service` with the id `ukma-data/<module>/<Name>` and a `static readonly layer`. Split out `layerNoDeps` (Effect's name for the layer that still needs its dependencies) only when `layer` wires one beyond `SqlClient`, as `SazClient` does with its HTTP client.
- A failure the caller acts on is a `Schema.TaggedError` in the error channel. A store turns SQL and decode errors into defects with `Effect.orDie`, so its signatures carry only domain errors. A signature keeps `SqlError` only when a caller recovers from it.
- Queries use the `sql` template with `SqlSchema` or a `Schema` decode, and alias snake_case columns to camelCase. A raw string passed to `connection.execute` skips both; only the session lock below needs it.

Database:

- Number a new migration with the next free number at the top of the stack, and renumber it whenever a base branch adds one. Never change a merged migration. Two files with one number make the second one a silent skip on every database that ran the first.
- A migration must work with the image that is still running. Add tables and columns first; drop or rename them in a later PR, after no deployed code reads them (expand, then contract).
- Advisory-lock keys go in `src/db/locks.ts` as named constants. A migration or test that needs a key interpolates the constant, never repeats the number. Prefer `pg_advisory_xact_lock`, which commit releases, as `ChangeLog.withTurn` does. A lock that spans transactions, such as the crawl's, is a session lock: take and release it on one reserved connection, since a pooled query may run on another session.
- A worker step is safe to run twice: queue inserts use `ON CONFLICT`, snapshots dedupe by hash, a crashed run resumes instead of restarting, and `reparse` rebuilds from snapshots. A crash between two statements must not need a manual fix.
- Every request to another system has a timeout and a capped, spaced retry, as `SazClient` and `SmartClient` have (`SAZ_REQUEST_TIMEOUT`, `SAZ_REQUEST_GAP`, `SMART_REQUEST_TIMEOUT`, `SMART_REQUEST_GAP`). Retry each request step, not a multi-step sign-in around it, and never retry a failed sign-in: each try sends the password again. A failed sign-in stops that source until the worker restarts, except a 5xx from the app itself after Microsoft accepted the account (`passing`): like a 5xx to the first request after a sign-in, it is tried again every hour for a day, then once a day. A `passing` failure mid-crawl leaves the САЗ runs open to resume; any other failed sign-in closes them as failed. After a restart an open or failed crawl goes on at once, but not within 10 minutes of the last page it asked for.

Tests:

- Test store SQL against real Postgres with `TestDatabase` (`src/db/testing.ts`), one migrated database per test file. A `Layer.succeed` fake of a store passes with broken SQL, so use one only to test logic above a store that has its own Postgres suite.
- A missing `TEST_DATABASE_URL` always fails the Postgres suites, locally and in CI; they never skip. A green run with skipped suites proves nothing.
- Postgres suites run with `excludeTestServices: true`: under `TestClock` a `Schedule` that polls the database never advances and the test times out. Use `TestClock` for code without a database, as `SazClient.test.ts` does.
- A new test must fail when the code it covers breaks. Break the line, see the test fail, restore it, and say so in the PR. An assertion on a value the fake hard-codes proves nothing.
- The no-real-data rule covers courses and teachers too: names, emails and codes in `<name>.fixture.ts` files are invented, never copied from САЗ or smart.ukma, even trimmed.

Logs and PRs:

- Log annotation keys and fields are snake_case (`run_id`, `source_part`), the same as the columns, so one key finds a run across records. Log a report object under one key instead of spreading its fields.
- Span names are `<Module>.<function>` (PascalCase module, then the camelCase name the code uses, equal to the variable for `const x = Effect.fn("Module.x")`), such as `Crawl.finishRun` or `MicrosoftSession.signIn`; server spans keep their route, as `GET /v1/courses/:id`. They are fixed strings; span attributes hold only ids, counts, routes, hosts and outcomes, never names, emails or full URLs. A named function that only returns `Effect.gen` is `Effect.fn("name")` (`Effect.fnUntraced` only in a `*Store.ts`, test file or `testing.ts` helper, whose SQL spans cover it; elsewhere it needs an `oxlint-disable-next-line` with a reason); the `require-named-effect-fn` lint rule enforces the names and this.
- Errors and logs carry ids, keys and counts, never personal data. A `CoursePageError` has a short stable `reason` to group by and the page label in `detail`.
- One feature per PR, about 400 changed lines of code at most, not counting tests, fixtures and generated files. Tests ship in the same PR. Split a larger change by layer, such as the pure parser before its persistence.

## Effect

This repository uses the Effect Typescript library.

Before writing any Effect code, first read `src/parser/node_modules/effect/AGENTS.md` **completely**, and follow the links in the file when required. It and `node_modules/effect/ai-docs` exist only after `pnpm install` in `src/parser`.

If you need to learn more about particular Effect apis and concepts that the guide doesn't cover, search through the source code in `src/parser/node_modules/effect/src`. Effect 4 renamed many v3 APIs, so check names there, not from memory or blog posts.

The personal `effect-ts` and `install-anti-slop` skills are not needed: everything they set up is already in this package.

## Checks

`pnpm check:all` (oxlint, oxfmt, tsc, vitest) is the gate CI runs. The Postgres tests always need `TEST_DATABASE_URL`, a server where they may create and drop databases (CI's Postgres 18 service, or locally the compose `parser-db` as the `postgres` user); without it they fail, locally too. The anti-slop lint rules are vendored in `tools/oxlint/anti-slop`; `UPSTREAM.md` there lists the update steps.
