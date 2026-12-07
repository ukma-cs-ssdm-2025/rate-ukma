# Final presentation, December 2026

Team deck for the course «Генеративний ШІ в розробці програмного забезпечення», final defense.
Course rules (DistEdu, «Фінальна презентація проєкту»): 10 minutes of talk, of which 4–5 are a
live demo, then 8 minutes of questions; 15 points: context and MVP 3, live demo 6, AI experience 3,
answers from different members 3. Slides or static pictures instead of the live demo score 0 on the demo; a recorded video is no safer.

## Edit your part, not slides.md

One file per speaker, so five people edit without merge conflicts:

| File | Part | Who (proposed, confirm at the rehearsal) | Budget |
|---|---|---|---|
| `parts/01-intro.md` | What Rate UKMA is, MVP scope, traction | open: the teammate who offered the intro | 1:47 |
| `parts/02-demo.md` | Live demo, ІНП as the main stop | Kateryna Bratiuk drives, Anastasiia Dvoilenko narrates | 4:26 (4:15 of it in the browser) |
| `parts/03-data.md` | UKMA Data: daily data, change queue | Andrii Valenia | 0:24 |
| `parts/03-infra.md` | UKMA Data monitoring, diagram from PR #994 | Anastasiia Aleksieienko | 0:22 |
| `parts/04-analytics.md` | What the data shows | Milana Horalevych | 0:21 |
| `parts/05-ai.md` | Scale, AI wins and misses, close | open: conclusions and AI reflection | 2:27 |
| `parts/99-appendix.md` | Backup slides for questions, not timed | whoever owns the topic | |

Total 9:45 of 10:00. Speaker notes are the HTML comments under each slide. Text after `[[d]]` is not spoken: sources
and answers for questions.

Anastasiia's diagrams stay in `../fall-2026/final-demo/parser-infra-demo/assets/` (PR #994); the parts reference them by path
and frame them in a white `.figpanel` so they read on every look. Her infrastructure slide is in the appendix.

## Build

```sh
node docs/presentations/final-2026/build.mjs           # all three looks: slides*.md, .html, .pdf
node docs/presentations/final-2026/build.mjs studio    # one look
node docs/presentations/final-2026/build.mjs --md      # only the generated slides*.md
python3 docs/presentations/final-2026/charts/charts.py # after changing charts/data.json
# spoken time: words in the notes before [[d]], at 125 a minute (rehearsal.md has the clock)
```

## Three visual directions

Same content, three themes in `themes/`: `studio` (the product's own light look, `slides.html`),
`night` (cinematic dark, app shots in dark mode, `slides.night.html`), `paper` (editorial, serif,
terracotta, `slides.paper.html`). Pick one, then delete the other two outputs.

## Where the numbers come from

`charts/data.json` lists every figure with its source and time: the read-only `analytics` views on
production (role `analytics_reader`, a read-only transaction), Grafana Cloud metrics for UKMA Data,
`git log` and `gh` for the repository, and the public `/api/v1/flags/` endpoint.
App screenshots are from `./scripts/demo.sh` with its seeded test data and every flag on.
