# Rate UKMA

[![Deploy Staging](https://github.com/ukma-cs-ssdm-2025/rate-ukma/actions/workflows/main-pipeline.yml/badge.svg)](https://github.com/ukma-cs-ssdm-2025/rate-ukma/actions/workflows/main-pipeline.yml)
[![Deploy Live](https://github.com/ukma-cs-ssdm-2025/rate-ukma/actions/workflows/prod-pipeline.yml/badge.svg)](https://github.com/ukma-cs-ssdm-2025/rate-ukma/actions/workflows/prod-pipeline.yml)
![Backend coverage](coverage.svg)
![Webapp coverage](coverage-webapp.svg)
[![Release](https://img.shields.io/github/v/release/ukma-cs-ssdm-2025/rate-ukma?cacheSeconds=300)](https://github.com/ukma-cs-ssdm-2025/rate-ukma/releases)

**Rate. Review. Discover your best courses at NaUKMA.**

Live at <https://rateukma.com> · staging <https://staging.rateukma.com> · [releases](https://github.com/ukma-cs-ssdm-2025/rate-ukma/releases)

## About

To learn what a course is really like, a NaUKMA student has to ask around: older students, friends, course chats. The university portal shows a name, credits and an annotation, and credits don't always match the real workload. Rate UKMA puts that experience in one place: students rate the courses they took on usefulness and difficulty, write reviews, and see every course on a usefulness × difficulty map before they enrol. This semester we added the planning side: a personal study plan (ІНП) that adds up credits against the university rules.

It is for NaUKMA students, mostly 2nd to 4th year bachelors choosing electives, and sign-in is student-only through the NaUKMA Microsoft account. Rate UKMA started as a course project and has been live since 2025, with about 300 students a month and a peak in the spring registration window.

## Final MVP

Story ids link to the [story map](docs/requirements/story_mapping_scope.md); the full list is in [user stories](docs/requirements/user-stories.md).

**Works now**

| Area | What a student can do | Stories |
| --- | --- | --- |
| Find | Search courses by name, filter by speciality, type, year, semester, credits, scores and teacher | US-2.1, US-2.2, US-2.3 |
| Compare | See courses on the usefulness × difficulty map that follows the filters, click a point to open the course | US-3.1, US-3.2, US-3.3 |
| Decide | Course page with average scores, number of reviews, teachers, most helpful reviews first, votes on reviews | US-4.1, US-4.2, US-4.3, US-1.4 |
| Rate | Rate a taken course from «Мої оцінки» or the course page, 1 to 5 on difficulty and usefulness, optional comment, anonymous by default; then a suggestion of what to rate next | US-1.1 |
| Plan (ІНП) | Plan by year and semester: add courses from the catalog, mark backups, promote or remove them; picks are saved on the server | US-5.1, US-5.2, US-5.9, US-5.10 |
| Plan limits | Credits for the whole programme, profession-oriented and free-choice credits against their limits, a warning when a year is outside the norm | US-6.1, US-6.3 |
| Keep up | Feed of new reviews and announcements, notifications about votes and comments | |
| Team | Course data from the university portal refreshed by a scheduled parser, staff review of each run's changes at `/data` before they reach students, alerts when a run fails, product events and analytics views (needs the parser and Grafana, so not in the local demo) | US-E.1, US-E.2, US-E.3, US-E.5, US-E.6 |

**Postponed**

- A warning when weekly hours go over the limit (US-6.2): hours are shown per course and semester, the warning is not built yet.
- Course recommendations, side-by-side comparison, seats left (US-2.6, US-3.6, US-2.7).
- Ratings inside the plan, backups linked to the course they replace, several plan variants, export for registration day (US-5.3, US-5.4, US-5.11, US-6.5).
- Reminders to rate and to register (US-1.2, US-4.8, US-6.6).
- Staff tool to merge or split courses the parser can't match (US-E.4).

The rest is in the [out of scope list](docs/requirements/story_mapping_scope.md#out-of-scope-post-mvp).

## Run it locally

One command starts a separate database, the API and the web app with demo data, and can show the main scenario in a browser.

**You need**

| Tool | Version | Check |
| --- | --- | --- |
| Git | any | `git --version` |
| Docker with Compose | Docker 24+ | `docker --version` |
| Node.js | 22.18+ | `node --version` |
| pnpm | 11.20+ (`corepack enable`) | `pnpm --version` |
| uv | recent, installs Python 3.12+ itself ([install](https://docs.astral.sh/uv/getting-started/installation/)) | `uv --version` |

macOS or Linux. On Windows, run it inside WSL 2 with Docker Desktop's WSL integration on. The first run also downloads Chromium for the browser modes (about 150 MB).

**Start**

```bash
git clone https://github.com/ukma-cs-ssdm-2025/rate-ukma.git
cd rate-ukma
./scripts/demo.sh
```

The script asks three questions: language (Ukrainian or English), mode, and whether to sign in automatically. The modes are:

1. **Demo**: Chromium opens and walks through the main scenario with captions and highlighted clicks. Press «Взяти керування» (Take control) at any moment to stop it and continue yourself.
2. **Self**: Chromium opens with a checklist in the corner that ticks itself as you go.
3. **App only**: just the app at <http://localhost:3100>, use your own browser.

Flags skip the questions: `./scripts/demo.sh --app-only`, `--auto`, `--self`, `--no-autologin`, `--lang en`, `--auto --record` (saves `demo-video/rate-ukma-demo.mp4`). `./scripts/demo.sh --help` lists them all.

The first run takes a few minutes for dependencies. The script uses its own containers and ports (database 5442, Redis 6390, API 8100, web 3100), so it doesn't touch a running dev stack, and Ctrl+C stops and removes everything. Logs are in `.demo-logs/3100/`.

**Demo data.** [`seed_demo`](src/backend/rating_app/management/commands/seed_demo.py) fills a fresh database with the mock catalogue (courses, teachers, several hundred ratings), a student who took 7 courses and rated 4 of them, an admin, and turns on the feature flags. The script runs it for you; it refuses to run outside a local database.

## How to check it works (Як перевірити роботу програми)

Open <http://localhost:3100> after `./scripts/demo.sh`.

| Account | Login / password | Where |
| --- | --- | --- |
| Student | `student` / `student` | <http://localhost:3100/login> |
| Admin | `admin` / `admin` | <http://localhost:8100/admin/> |

The live site signs in with Microsoft only. Locally, press **Ctrl+Shift+D** on the sign-in page to show the password form.

1. **Sign in.** On `/login` press Ctrl+Shift+D and sign in as `student` / `student`. The home page opens with the feed of reviews on top.
2. **Find a course.** Type «програмування» in the search. The table and the map show only matching courses.
3. **Open it.** Click «Функціональне програмування». The page shows average usefulness and difficulty, the number of reviews, teachers and reviews you can vote on.
4. **Rate a course.** Open «Мої оцінки»: 4 of 7 are rated. Click «Оцінити» on «Логічне програмування», pick both scores, add a comment, save. The counter becomes 5 of 7 and the review appears in the feed on the home page.
5. **Plan.** Open «Мій ІНП». In the 4th year, click «Додати дисципліну» in a semester, pick a course «Як запасну», then press ↑ to make it a main pick. The semester credits go up, and the pick stays after a reload.

The deeper ІНП scenario with checks in the admin is in [how to test the personal plan](docs/how-to-test-first-scenario.md).

## Repository map

| Path | What is there |
| --- | --- |
| [`src/backend/`](src/backend/) | Django + DRF API: [`rating_app/`](src/backend/rating_app/) is the product, [`rateukma/`](src/backend/rateukma/) settings and plumbing, management commands for seeding |
| [`src/webapp/`](src/webapp/) | React + TypeScript app: pages in `src/routes/`, feature slices in `src/features/`, Playwright tests and the demo in `tests/` |
| [`src/parser/`](src/parser/) | UKMA Data: the scheduled parser of the university portal |
| [`src/docker-compose.yml`](src/docker-compose.yml), [`src/.env.example`](src/.env.example) | Dev stack and its environment template |
| [`scripts/demo.sh`](scripts/demo.sh) | One-command local run and demo |
| [`infra/`](infra/) | Deployment of staging, live and the parser |
| [`docs/product-discovery/`](docs/product-discovery/) | Audience analysis, value proposition, critical analysis, the first [project description](docs/product-discovery/project-description.md) |
| [`docs/requirements/`](docs/requirements/) | User journey, user stories, story map and MVP cut, acceptance criteria, requirements |
| [`docs/architecture/`](docs/architecture/) | [High-level design](docs/architecture/high-level-design.md), [ADRs](docs/architecture/decisions/INDEX.md), UML |
| [`docs/api/`](docs/api/) | API design and the [OpenAPI contract](docs/api/openapi-generated.yaml) |
| [`docs/testing/`](docs/testing/), [`docs/validation/`](docs/validation/) | Testing strategy and test plan |
| [`docs/prompts/`](docs/prompts/) | The AI prompts we used at each stage, from audience analysis to test generation |
| [`docs/`](docs/) | Also: [onboarding](docs/onboarding.md), [team charter](docs/team-charter.md), [feature flags](docs/feature-flags.md), runbooks, meeting notes, presentations |
| [`labs/`](labs/) | Weekly lab reports from the first semester and the [final report](labs/final-report.md) |

## Development setup

For working on the code, run the full dev stack with hot reload instead of the demo script:

```bash
cp src/.env.example src/.env      # placeholders are enough to run locally
cd src
docker compose --profile dev up -d --build
# the backend migrates on start; wait up to 2 minutes, see `docker compose logs backend-dev` if it never finishes
for _ in $(seq 60); do docker compose exec -T backend-dev python manage.py migrate --check >/dev/null 2>&1 && break; sleep 2; done
docker compose exec backend-dev python manage.py seed_demo
```

The web app is on <http://localhost:3000>, the API and `/admin` on <http://localhost:8000>. Microsoft sign-in needs real `MICROSOFT_*` values in `.env`; without them use the password form (Ctrl+Shift+D) and the seeded accounts.

Where to go next:

- [Developer onboarding](docs/onboarding.md): repo tour, one request through the backend, one page through the frontend, conventions.
- [Backend README](src/backend/README.md) and [webapp README](src/webapp/README.md): local dependencies for the IDE, tests, linters.
- [Team charter](docs/team-charter.md): commits `type(#issue): message`, reviews, code style. [Contributing](CONTRIBUTING.md): license headers. Pre-commit hooks: `uv sync --extra dev && pre-commit install`.

## Team

| Name | GitHub |
| --- | --- |
| Anastasiia Aleksieienko | [@stasiaaleks](https://github.com/stasiaaleks) |
| Kateryna Bratiuk | [@katerynabratiuk](https://github.com/katerynabratiuk) |
| Andrii Valenia | [@Fybex](https://github.com/Fybex) |
| Milana Horalevych | [@miqdok](https://github.com/miqdok) |
| Anastasiia Dvoilenko | [@anastasiaaq](https://github.com/anastasiaaq) |

All five are product engineers: everyone writes and reviews code, and the semester tracks are split across the team. Stack: Django, DRF, React, TypeScript, TanStack, Tailwind, PostgreSQL, Redis, Docker, Hetzner, GitHub Actions, Sentry, Grafana.

## License

Copyright (C) 2025-present Anastasiia Aleksieienko, Kateryna Bratiuk, Andrii Valenia, Milana Horalevych

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details.

You should have received a copy of the GNU General Public License along with this program. If not, see <https://www.gnu.org/licenses/>.
