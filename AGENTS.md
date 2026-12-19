# Rate UKMA

Course reviews for NaUKMA students: difficulty and usefulness ratings, written reviews, a course map. Live at rateukma.com, staging at staging.rateukma.com. The repo is public.

This semester has three tracks: the ІНП planner, САЗ data (UKMA Data) and analytics. Scope: `README.md` (MVP), `docs/requirements/story_mapping_scope.md`.

## Apps

Each app has its own `AGENTS.md`. Read it before you edit in that app.

- `src/backend`: Django REST API
- `src/webapp`: React SPA
- `src/parser`: UKMA Data, collects САЗ and smart.ukma data behind its own API (Effect, TypeScript)

Run it: `docs/onboarding.md`, section 3.

## Rules across apps

- The САЗ sync (UKMA Data → Rate UKMA catalog and enrollments): read `src/backend/AGENTS.md`, section "Catalog sync decisions", before you change it.
- The API contract is `docs/api/openapi-generated.yaml`. Backend serializers generate it, and the webapp generates its types from it on `pnpm install`. A backend API change commits the regenerated spec in the same PR.
- Unfinished user-facing behaviour ships behind a feature flag: `docs/feature-flags.md`.
- No real student or teacher data (names, emails, ids) in code, fixtures, logs, issues or PRs.
- A decision that shapes the schema or the API gets an ADR in `docs/architecture/decisions/`, listed in its `INDEX.md`.
- User-facing text is Ukrainian; code, commits and PRs are English.

## Git and release

- Commit and PR title: `<type>(#<issue>): <subject>`. `semantic-commit.sh` checks the type and format; the issue scope is our convention. PRs squash-merge, so the PR title becomes the commit on main.
- Every push to main that changes the web app (`src/backend`, `src/webapp`, `infra/nginx`, or `.github/` outside the parser workflows) deploys it to staging once tests and the build pass, whatever the commit type. If it also changes `src/backend`, `src/webapp` or `infra/nginx`, it cuts a version (`vX.Y.Z`: `feat!` major, `feat` minor, any other type patch, `docs`, `chore` and `ci` included) and deploys that version to live.
- The parser has its own pipeline. A push that changes `src/parser` or `infra/deploy/parser/k8s/app` cuts a parser version (`parser-vX.Y.Z`, from parser commits only) and deploys it to UKMA Data's only environment, live. Parser-only pushes don't run the web app's pipeline.
- Open a PR with its assignee set to the person responsible for it (`gh pr create --assignee @me`). Body: `.github/pull_request_template.md`. One feature per PR, one code-owner approval.
