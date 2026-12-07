# Rehearsal

Talk limit 10:00 (DistEdu). Spoken notes 4:47 at 125 words a minute (599 words, the demo slide's 0:09 included), plus 3:51 in the browser (3:40 of script, 0:11 to switch), total 8:38, margin 1:22 to 10:00.
The plan is 37 s under 9:15, so the demo slot can stretch from 4:00 to 4:37 and the talk still ends by 9:15.
Recount after every notes edit: words in the HTML comments before `[[d]]` divided by 125 a minute (Andrii runs `notes.py` from his slides skill).

## Order and clock

| Start | Slide | Who | Time | Key phrase |
|---|---|---|---|---|
| 0:00 | 1 Обирай курси | Андрій? | 0:20 | «обирають курси за досвідом тих, хто їх уже пройшов» |
| 0:20 | 2 3 008 дисциплін | Андрій? | 0:24 | «збирають відповідь по шматочках» |
| 0:44 | 3 Що робить для студента | Андрій? | 0:21 | «дві позначені картки» |
| 1:05 | 4 MVP | Андрій? | 0:35 | «одинадцять із них готові», «свідомо відклали» |
| 1:40 | 5 Живе демо | Kateryna B., Anastasiia D. | 4:00 | handover to the browser; back on slides by 5:40 |
| 5:40 | 6 UKMA Data | Andrii | 0:18 | «понад сто запусків, жодного збійного» |
| 5:58 | 7 Свій сервер | Anastasiia A. | 0:17 | «злиття в main саме випускає версію» |
| 6:15 | 8 Збій не мовчить | Anastasiia A. | 0:15 | «двадцять вісім правил» |
| 6:30 | 9 Хто вже користується | Milana | 0:25 | «кожен п'ятий», «кожна шоста» |
| 6:55 | 10 Агент і CLI | ? | 0:30 | «п'ятдесят дев'ять з вісімдесяти трьох» |
| 7:25 | 11 ШІ: виграш і помилка | ? | 1:02 | «навмисно ламав код», «StatusC33Enum» |
| 8:27 | 12 Спробуйте самі | ? | 0:11 | «Дякуємо» |
| 8:38 | end, questions | all | 8:00 | different people answer |

Per part: intro 1:40 (criterion 1), demo 4:00 (criterion 2), UKMA Data and infrastructure 0:50, analytics 0:25, AI and close 1:43 (criterion 3).

Moved out of the talk on 07.12: «Масштаб» (PRs, tests, releases), «Оцінки по місяцях» and «Покриття 535» are appendix slides; «Живе з 2025» and «Де нас знають» became one slide, «Хто вже користується»; Anastasiia A.'s «Свій сервер» came back from the appendix.

Fallback: if the demo is not back on slides by 6:05, Anastasiia A. skips slide 7 (server) with one sentence and goes to alerts; past 6:20 Milana says only the first two numbers.
If the live site fails: switch to the local stack (`./scripts/demo.sh --app-only`), and play `demo-video/rate-ukma-demo.mp4` (1:39, captions) only while it comes up. The course scores slides or static pictures 0 of 6, and a video is not a live demo either.

Each slide's notes open with a line «_ Говорить … · на екрані …»: who speaks and what is on screen. It is not counted as speech (the word count skips notes that start with «_»).

Draft slides for Milana are at the end of the appendix («Від візиту до відгуку»), with fresh numbers from the Grafana dashboard Product metrics (07.12) and a suggested text in its notes.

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
| 22% of whom? | 1 332 accounts among 6 177 students enrolled in courses this academic year. The appendix's 1 463 also counts graduates who once had a course to rate. | slide 9 notes |
| Where does САЗ data come from, and is it allowed? Student data? | UKMA Data signs in with a university account and crawls daily; student data stays in our database and is never printed in logs or CI; `cases` commands run only through `kubectl exec`. Whether the university formally allowed it: the team has to answer (see open questions). | slides 6, 7 |
| How do you stop fake or toxic reviews? | Microsoft sign-in, students only, and only for a course you were enrolled in. Anonymous by default. Moderation of toxic text is not built: an open question from the first semester's reflections. | not on a slide: say it |
| If AI writes the frontend, do you understand the code? | Rules in `AGENTS.md`, every PR reviewed by a person and by CodeRabbit or Greptile, about 2 360 tests, tests checked by breaking the code on purpose. Anyone on the team can open a file and explain it: show it. | slides 10, 11 |
| Why only 18% of courses covered? | 3 008 is every course of every faculty; 55% of informatics students have an account, law 7%. Next: reach other faculties; events since 03.12 show where people drop off. | slide 9 |
| What if САЗ changes its pages? | A failed run alerts the team in Telegram; a run that would remove over 5% of a year's offerings is held for a person. | slides 6, 8 |
| The database has a replica: what if the server dies? | Both copies sit on one cx23 node, so the replica covers a crashed database process, not a lost server. The nightly backup to Object Storage (7 days) covers the server; the outside /health check alerts within 2 minutes. | slide 7 notes |
| Why fewer PRs this semester than the first? | First semester 244, this one 197 by 06.12; this semester also built a separate service and its infrastructure. Commits are not compared: early PRs were not squashed. | appendix «П'ятеро людей» notes |
| What did each of you do? | Each speaker answers for their part; Q&A is graded on different people answering. | speaker table |
| Will it live after the course? | Live since 2025; 228 people active in the last 30 days (a quiet month, outside registration), README says about 300 a month on average; the same team keeps it. | slide 9, appendix «Хто пише» |
| Was the demo data real? | Live demo: yes, if run on rateukma.com. Local demo: seeded test data. Decide before the defense. | open question |
