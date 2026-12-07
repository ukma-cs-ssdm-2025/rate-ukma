# Rehearsal

Talk limit 10:00 (DistEdu). Spoken notes 4:26 at 125 words a minute (553 words, the demo slide's 0:04 included), plus 3:51 in the browser (3:40 of script, 0:11 to switch), total 8:17, margin 1:43 to 10:00.
The plan is 58 s under 9:15, so the demo slot can stretch from 3:55 to 4:53 and the talk still ends by 9:15.
Recount after every notes edit: words in the HTML comments before `[[d]]` divided by 125 a minute (`notes.py` from Andrii's slides skill).

## Order and clock

Speakers marked «?» are decided at the team meeting; the intro (slides 1–3 and 5) and the AI part (10–12) each go to one person.

| Start | Slide | Who | Time | Key phrase |
|---|---|---|---|---|
| 0:00 | 1 Обирай курси за відгуками студентів | ? | 0:15 | «працює з 2025 року, цього семестру ми його розширили» |
| 0:15 | 2 3 008 дисциплін | ? | 0:19 | «результати бачать викладачі, не студенти» |
| 0:34 | 3 Що Rate UKMA робить для студента | ? | 0:19 | «праворуч унизу корисні й не надто складні» |
| 0:53 | 4 Хто вже користується | Milana | 0:26 | «кожен п'ятий», «кожна шоста» |
| 1:19 | 5 MVP цього семестру | ? | 0:19 | «дванадцять історій, одинадцять готові» |
| 1:38 | 6 Живе демо | Kateryna B., Anastasiia D. | 3:55 | slide 0:04, then the browser; back on slides by 5:33 |
| 5:33 | 7 Парсер: дані з САЗ щодня | Andrii | 0:17 | «понад сто запусків, жодного збою» |
| 5:50 | 8 Парсер: інфраструктура | Anastasiia A. | 0:26 | «злиття в main збирає образ» |
| 6:16 | 9 Парсер: моніторинг | Anastasiia A. | 0:26 | «двадцять вісім правил» |
| 6:42 | 10 Як ми працюємо з ШІ | ? | 0:33 | «що дорожча помилка, то більше рішень ухвалює людина» |
| 7:15 | 11 ШІ: виграш і помилка | ? | 0:48 | «п'ять випадків», «помітила людина» |
| 8:03 | 12 rateukma.com | ? | 0:14 | «почитайте відгуки… Дякуємо» |
| 8:17 | end, questions | all | 8:00 | different people answer |

Per grading part: context and MVP, slides 1–5, 1:38 (criterion 1); demo 3:55 (criterion 2); parser 1:09; AI and close 1:35 (criterion 3).

Changed on 08.12 (round 3): the title is «Обирай курси за відгуками студентів» with rateukma.com under it; slide 3 is three real crops (the map with a course hovered, a course page at phone width, a full anonymous review) with labels saying what the student gets; «Хто вже користується» moved before MVP, so the context part ends with the scope; the parser slide shows 104 runs, 0 failures and the 2–3 hours it replaced; AI slides name the rule (a costlier mistake means more human decisions), the 5 untested cases and the StatusC33Enum names; the last slide invites students to read 949 reviews first, then rate. Each change was put to three models (Fable, Opus, Neon) and applied where they agreed.

Fallback: if the demo is not back on slides by 5:55, Anastasiia A. says only the first sentence on slides 8 and 9.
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
| Why only 18% of courses covered? | 3 008 is every course of every faculty; 55% of informatics students have an account, law 7%. Next: reach other faculties; events since 03.12 show where people drop off. | slide 4 |
| What if САЗ changes its pages? | A failed run alerts the team in Telegram; a run that would remove over 5% of a year's offerings is held for a person. | slides 7, 9 |
| The database has a replica: what if the server dies? | Both copies sit on one cx23 node, so the replica covers a crashed database process, not a lost server. The nightly backup to Object Storage (7 days) covers the server; the outside /health check alerts within 2 minutes. | slide 8 notes |
| Why fewer PRs this semester than the first? | First semester 244, this one 197 by 06.12; this semester also built a separate service and its infrastructure. Commits are not compared: early PRs were not squashed. | appendix «П'ятеро людей» notes |
| What did each of you do? | Each speaker answers for their part; Q&A is graded on different people answering. | speaker table |
| Will it live after the course? | Live since 2025; 228 people active in the last 30 days (a quiet month, outside registration), README says about 300 a month on average; the same team keeps it. | slide 4, appendix «Хто пише» |
| Was the demo data real? | Live demo: yes, if run on rateukma.com. Local demo: seeded test data. Decide before the defense. | open question |
