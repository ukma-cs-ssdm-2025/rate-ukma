# Final presentation, December 2026

Team deck for the course «Генеративний ШІ в розробці програмного забезпечення», final defense.
Course rules (DistEdu, «Фінальна презентація проєкту»): 10 minutes of talk, of which 4–5 are a
live demo, then 8 minutes of questions; 15 points: context and MVP 3, live demo 6, AI experience 3,
answers from different members 3. Slides or static pictures instead of the live demo score 0 on the demo; a recorded video is no safer.

## Edit your part, not slides.md

One file per speaker, so five people edit without merge conflicts:

| File | Part | Who | Budget |
|---|---|---|---|
| `parts/01-intro.md` | Title, the problem, what the site does | Андрій Валеня | 0:43 |
| `parts/02-reach.md` | Who already uses it: 537 courses lit, reach by faculty | Мілана Горалевич | 0:36 |
| `parts/03-analytics.md` | Product analytics: events, views, Grafana Cloud, first funnel | Мілана Горалевич | 0:35 |
| `parts/04-mvp.md` | MVP of this semester and what comes next | Анастасія Двойленко | 0:21 |
| `parts/05-demo.md` | Live demo, ІНП from search to the database | Катерина Братюк або Анастасія Двойленко (not decided), drives and narrates | 4:00 (3:40 of it in the browser) |
| `parts/06-data.md` | Parser: daily data from САЗ and smart.ukma | Андрій Валеня | 0:25 |
| `parts/06-infra.md` | Parser server and monitoring, diagrams from PR #994 | Анастасія Алексєєнко | 0:57 |
| `parts/07-ai.md` | AI: how we work, one win, one miss; conclusions and call to action | Анастасія Двойленко | 1:20 |

The order is the team's from the 08.12 rehearsal: each track in one block, analytics right after reach. Total 8:57 of 10:00, team cap 9:15 (rehearsal.md has the clock). Speaker notes are the HTML comments under each slide. Text after `[[d]]` is not spoken: sources
and answers for questions.

Анастасія Алексєєнко's diagrams stay in `../fall-2026/final-demo/parser-infra-demo/assets/` (PR #994); the parts reference them by path
and frame them in a white `.figpanel`. Both of her slides are in the talk.

The demo account `demo-student` (no real person behind it) and the commands that create it on staging and live: `demo-account/README.md`.

## Build

```sh
python3 docs/presentations/final-2026/charts/charts.py # first, after changing charts/data.json
node docs/presentations/final-2026/build.mjs           # slides.md, slides.html, slides.pdf
node docs/presentations/final-2026/build.mjs --md      # only the generated slides.md
node docs/presentations/final-2026/build.mjs --png out # one PNG per slide
# spoken time: words in the notes before [[d]], at 125 a minute (rehearsal.md has the clock)
```

## Theme

One light theme, `themes/studio.css` on top of `themes/final-base.css`: the product's own look, white
with the app's blue. Image paths in `parts/` are relative to `parts/`; `build.mjs` rebases them for `slides.md`.

## Where the numbers come from

`charts/data.json` lists every figure with its source and time: the read-only `analytics` views on
production (role `analytics_reader`, a read-only transaction), Grafana Cloud metrics for the parser (UKMA Data),
`git log` and `gh` for the repository, and the public `/api/v1/flags/` endpoint.
App screenshots are from `./scripts/demo.sh` with its seeded test data and every flag on.
