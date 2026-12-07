# Rehearsal

Talk limit 10:00 (DistEdu), team cap 9:15. Spoken notes 4:48 at 125 words a minute (600 words, the demo slide's 0:09 included), plus 3:51 in the browser (3:40 of script, 0:11 to switch), total 8:39, 0:36 under 9:15.
So the demo slot can stretch from 4:00 to 4:36 and the talk still ends by 9:15.
Recount after every notes edit: `node build.mjs --md`, then `notes.py` from Andrii's slides skill (words in the HTML comments before `[[d]]`, 125 a minute). Then recheck the table «Time per person» below.

## Time per person

The rule: everyone presents their own feature with fair time. Timing is fixed by trimming the shared intro and AI parts, never by cutting a teammate's part.

| Person | What they present | Slides | Time |
|---|---|---|---|
| Kateryna B. (drives) and Anastasiia D. (narrates) | Live demo of the ІНП, UI → server → database | 6 + browser | 4:00 |
| ? (team decides) | Intro: problem, what the site does, MVP | 1, 2, 3, 5 | 1:12 |
| ? (team decides) | AI: how we work, one win, one miss, call to action | 11, 12, 13 | 1:20 |
| Milana | Who already uses it; product analytics she built (events, views, Grafana) | 4, 10 | 0:56 |
| Anastasiia A. | Parser infrastructure and monitoring, her titles and notes | 8, 9 | 0:52 |
| Andrii | Parser: daily data from САЗ and smart.ukma | 7 | 0:19 |

If Andrii also takes the intro or the AI part, his total is 1:31 or 1:39.

## Order and clock

| Start | Slide | Who | Time | Key phrase |
|---|---|---|---|---|
| 0:00 | 1 Обирай курси за відгуками студентів | ? | 0:15 | «працює з 2025 року, цього семестру ми його розширили» |
| 0:15 | 2 3 008 дисциплін | ? | 0:18 | «результати бачать викладачі, не студенти» |
| 0:33 | 3 screenshots, no title | ? | 0:18 | «праворуч корисніші, вище складніші» |
| 0:51 | 4 Хто вже користується | Milana | 0:27 | «кожен п'ятий», «кожна шоста» |
| 1:18 | 5 MVP цього семестру | ? | 0:20 | «одинадцять готові, не встигли лише попередження» |
| 1:38 | 6 Живе демо | Kateryna B., Anastasiia D. | 4:00 | slide 0:09, then the browser; back on slides by 5:38 |
| 5:38 | 7 Парсер: дані університету щодня | Andrii | 0:19 | «понад сто запусків, жодного збою» |
| 5:57 | 8 Парсер: інфраструктура | Anastasiia A. | 0:27 | «злиття в main збирає образ» |
| 6:24 | 9 Парсер: моніторинг | Anastasiia A. | 0:26 | «двадцять вісім правил» |
| 6:50 | 10 Аналітика продукту | Milana | 0:29 | «зі ста тридцяти сесій до форми дійшли вісімнадцять» |
| 7:19 | 11 Як ми працюємо з ШІ | ? | 0:24 | «що дорожча помилка, то більше вирішує людина» |
| 7:43 | 12 ШІ: виграш і помилка | ? | 0:42 | «п'ять неперевірених випадків», «помітила людина» |
| 8:25 | 13 rateukma.com | ? | 0:14 | «почитайте відгуки… Дякуємо» |
| 8:39 | end, questions | all | 8:00 | different people answer |

Per grading part: context and MVP, slides 1–5, 1:38 (criterion 1); demo 4:00 (criterion 2); parser and analytics 1:41; AI and close 1:20 (criterion 3).

Changed on 08.12 (round 4): the title shows the full, real home page (all courses), with only rateukma.com and «команда Rate UKMA» under the heading; slide 3 has no title and fills the screen with four real screenshots (the full-screen map with a course hovered, a course page and the home page in dark theme at phone width, a whole anonymous review); the parser slide shows both sources, САЗ and smart.ukma; Milana gets her own slide 10 on the analytics she built, with a real Grafana dashboard and the first funnel (130 sessions, 18 reached the rating form, 11 rated); the AI miss is in plain words; MVP names the unfinished story; wording follows a native-speaker pass by three models (Fable, Opus, Neon).

Fallback: if the demo is not back on slides by 6:00, Anastasiia A. and Milana keep their slides but say only the first two sentences each; the intro and AI speakers cut first.
If the live site fails: switch to the local stack (`./scripts/demo.sh --app-only`), and play `demo-video/rate-ukma-demo.mp4` (1:39, captions) only while it comes up. The course scores slides or static pictures 0 of 6, and a video is not a live demo either.

## Five numbers to know without the slide

1. 1 334 students with an account, about one in five (roster 6 177 is an estimate).
2. 1 997 ratings, 949 with text.
3. 537 of 3 008 courses this year have a review, 18%.
4. 553 merged PRs, about 2 360 tests, 408 releases.
5. 104 parser runs, 0 failed (07.12; recheck before the defense).

## What a skeptical teacher or guest asks, and where the answer is

| Question | Answer | In the deck |
|---|---|---|
| Is the ІНП live for students, or only in the demo? | On production it sits behind `fe_personal_plan`; for a guest it is off. Who has it on: check the admin before the defense. | appendix «Що вже ввімкнено» |
| 22% of whom? | 1 332 accounts among 6 177 students enrolled in courses this academic year. The appendix's 1 463 also counts graduates who once had a course to rate. | slide 4 notes |
| Where does САЗ data come from, and is it allowed? Student data? | The parser signs in with a university account and crawls daily; student data stays in our database and is never printed in logs or CI; `cases` commands run only through `kubectl exec`. Whether the university formally allowed it: the team has to answer (see open questions). | slides 7, 8 |
| How do you stop fake or toxic reviews? | Microsoft sign-in, students only, and only for a course you were enrolled in. Anonymous by default. Moderation of toxic text is not built: an open question from the first semester's reflections. | not on a slide: say it |
| If AI writes the frontend, do you understand the code? | Rules in `AGENTS.md`, every PR reviewed by a person and by CodeRabbit or Greptile, about 2 360 tests, tests checked by breaking the code on purpose. Anyone on the team can open a file and explain it: show it. | slides 10, 11 |
| Why only 18% of courses covered? | 3 008 is every course of every faculty; 55% of informatics students have an account, law 7%. Next: reach other faculties; events since 03.12 show where people drop off: 18 of 130 sessions reach the rating form. | slides 4, 10 |
| What if САЗ changes its pages? | A failed run alerts the team in Telegram; a run that would remove over 5% of a year's offerings is held for a person. | slides 7, 9 |
| Why should we trust a funnel of 130 sessions? | It is five days of data; the dashboard itself says not to act on a share with fewer than about 20 in the numerator. The point is that the measurement now exists. | slide 10 notes |
| Do the events track students personally? | Each event has the account, the page pattern (no full URL) and the time; it stays in our database, Grafana reads only aggregate views through a read-only role; the staging copy drops the table (ADR-0026). | slide 10 notes |
| The database has a replica: what if the server dies? | Both copies sit on one cx23 node, so the replica covers a crashed database process, not a lost server. The nightly backup to Object Storage (7 days) covers the server; the outside /health check alerts within 2 minutes. | slide 8 notes |
| Why fewer PRs this semester than the first? | First semester 244, this one 197 by 06.12; this semester also built a separate service and its infrastructure. Commits are not compared: early PRs were not squashed. | appendix «П'ятеро людей» notes |
| What did each of you do? | Each speaker answers for their part; Q&A is graded on different people answering. | speaker table |
| Will it live after the course? | Live since 2025; 228 people active in the last 30 days (a quiet month, outside registration), README says about 300 a month on average; the same team keeps it. | slide 4, appendix «Хто пише» |
| Was the demo data real? | Live demo: yes, if run on rateukma.com. Local demo: seeded test data. Decide before the defense. | open question |
