# Testing

How we test Rate UKMA, for every app. App-specific traps live in each app's `AGENTS.md`. The ІНП planner's scenario map: [testing-strategy-planner.md](testing-strategy-planner.md).

## What a test is for

A test earns its place when it fails on a bug a user or a caller would notice, and keeps passing through a refactor that changes nothing they see. Before you add one, name the bug it catches that no other test catches. If you can't, don't add it.

- **Break it to prove it.** Break the line the test covers, watch it fail, restore it. A test that stays green proves nothing.
- **Test through the public surface.** Backend: the HTTP endpoint against a real database. Webapp: the component as a user drives it (roles, labels, text, URL). Pure logic: the function. A lower-level test is worth adding only for logic the surface can't reach cheaply (a parser, a sort rule, a boundary).
- **One test per behaviour, not per layer.** When the endpoint test pins a rule, a repository or service test of the same rule is a duplicate. Keep the one closest to the user.
- **Mock only what leaves the process:** HTTP to other systems, the clock, redis, Microsoft sign-in. Never mock our own modules to assert they were called: that test pins the implementation and passes when the result is wrong.
- **Assert what a consumer sees:** response JSON and status, rows in the database, rendered text and roles, the URL. Not call counts of our own code, CSS classes, internal state, `hasattr`, `len(x) > 0` or `is not None` alone.
- **Exact values.** One status code, not `in (401, 403)`. A broad exception (a built-in, `IntegrityError`, `CommandError`) gets `pytest.raises(..., match=)` with a piece of the real message; our own exception classes are specific enough alone.
- **Parametrize one rule with many inputs** instead of copying the test. Different rules get different tests.
- **Invented data only.** No real students, teachers, emails or course codes, even trimmed.

Not worth a test: a framework or library doing its job (DRF field types, Django `__str__`, TanStack defaults), constants and config wiring, a component rendering its props unchanged, a mock returning what it was given.

## Backend (pytest, `src/backend`)

- Endpoint tests use `token_client` (signed in) and `api_client` (anonymous), with `reverse()` and the route name from `rating_app/ioc_container/web.py`.
- Every endpoint has a test for its main success path (status **and** the body a client reads) and one for each access rule it adds: anonymous, wrong owner, not enrolled, not a student. A missing decorator is a security bug, and only these tests catch it.
- Test validation rules we wrote (a range, a uniqueness, a cross-field rule), not DRF's type checks on every field.
- Lists: prove the order with rows inserted out of order, and prove the second page.
- Data comes from factory fixtures (`course_factory`, …); `grep -n '^register(' conftest.py` lists them. Raw `objects.create` only for third-party models.
- Markers: `@pytest.mark.django_db` and `@pytest.mark.integration` on every database test; `@pytest.mark.postgres` for Postgres-only SQL.
- Name: `test_<what>_<expected>_when_<condition>`, or a sentence when that reads better. The name is the failure message.

## Webapp unit and component (Vitest, `src/webapp/src`)

- Pure logic lives in plain `.ts` modules and is tested without React.
- Components: render with the real providers and drive them with `userEvent`, querying by role, label or text. Feed data at the HTTP edge: mock `authorizedFetcher` (`lib/api/apiClient.ts`) with `fakeApi` from `test-utils/api.ts` so the generated client stays under test, or stub the generated query hook for a page that only displays data. Sign a user in with `render(ui, { auth: { isStudent: true } })`, not by mocking `useAuth`.
- Don't `vi.mock` our own components or feature hooks to assert they were called. Stub a child only when it does network or animation the test can't run.
- No snapshot tests, no class-name assertions unless the class is the behaviour (a tone that encodes meaning).

## E2E (Playwright, `src/webapp/tests/e2e`)

- Only cross-page journeys a unit test can't prove: sign-in, rating a course end to end, links that survive a reload.
- A spec that writes data owns it: create it through fixtures in `framework/fixtures.ts`, delete it in fixture teardown.
- Locate in-app elements by `testIds` (`src/lib/test-ids.ts`, kebab-case `feature-element-type`), pages we don't own (Microsoft sign-in) by role.
- No assertions on request shapes; that belongs in a Vitest test.

## Parser (`src/parser`)

Store SQL is tested against real Postgres; see `src/parser/AGENTS.md`.

## Deleting tests

Delete a test when another test already fails on every bug it catches, or when it tests a library. A test written with a bug fix stays: it pins a bug that already happened once. So does a test of what mutation testing can't see: security settings (CSRF, who may sign in), concurrency and locks, idempotent retries, query counts and caching, database cascades, timeouts, an unresolved feature flag, reduced motion and accessible names. When in doubt, mutation testing decides: run Stryker (webapp) or mutmut (backend) on the module with and without the test; if no mutant escapes, the test goes.

## Running

```bash
cd src/backend && uv run pytest -q              # ~20 s
cd src/webapp && pnpm test                       # ~40 s
cd src/webapp && pnpm test:e2e                   # see below
```

E2E runs against `BASE_URL` (default `http://localhost:3000`) and signs in with Microsoft: set `CORPORATE_EMAIL` and `CORPORATE_PASSWORD` in `src/.env`, which `pnpm test:e2e` loads. The `login` project stores the session in `playwright/.auth/microsoft.json` for the `chromium-auth*` projects. A spec that changes account data goes in `writingSpecs` in `playwright.config.ts`: those run one at a time, after the parallel ones. Pick a spec with `pnpm test:e2e -- tests/e2e/courses/search.spec.ts`, the smoke subset with `-- --grep @smoke`, a visible browser with `-- --headed`.

CI enforces what a linter can: ruff `PT` on the backend (including `match=` on the broad exceptions listed in `raises-extend-require-match-for` in `pyproject.toml`) and the webapp rule `rate-ukma-tests/no-mock-own-modules`. `match=` on other built-ins, `reverse()` and single status codes are left to review: ruff has no custom rules, and a separate script for two rules wasn't worth its upkeep.

Coverage is reported in CI, not gated. A drop on a critical path (auth, ratings, the plan) is a review objection.
