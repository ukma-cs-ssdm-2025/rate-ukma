# Rehearsal

Talk limit 10:00 (DistEdu). Spoken notes 5:13 at 125 words a minute, live demo 4:15, margin 0:32.
Recount after every notes edit: words in the HTML comments before `[[d]]` divided by 125 a minute (Andrii runs `notes.py` from his slides skill).

## Order and clock

| Start | Slide | Who | Key phrase |
|---|---|---|---|
| 0:00 | 1 Обирай курси | intro | «допомагає обирати курси за досвідом тих, хто їх уже пройшов» |
| 0:18 | 2 3 008 дисциплін | intro | «кожна точка це одна дисципліна» |
| 0:45 | 3 Що робить для студента | intro | «шість кроків» |
| 1:06 | 4 MVP | intro | «одинадцять з дванадцяти» |
| 1:30 | 5 Живе з 2025 | intro | «кожен п'ятий» |
| 1:47 | 6 Живе демо | ІНП track | handover to the browser |
| 6:13 | 7 UKMA Data | Andrii, Anastasiia A. | «дев'яносто шість запусків, жодного збійного» |
| 6:42 | 8 535 | Milana | «кожна шоста» |
| 6:53 | 9 Де нас знають | Milana | «на правничому сім відсотків» |
| 7:03 | 10 Масштаб | conclusions | «у вересні триста шістдесят вісім» |
| 7:29 | 11 Агент і CLI | conclusions | «п'ятдесят дев'ять з вісімдесяти трьох» |
| 8:13 | 12 ШІ: так і ні | conclusions | «перше, тести» |
| 9:18 | 13 Спробуйте самі | conclusions | «Дякуємо» |

Fallback: if the demo is not back on slide 7 by 6:30, skip slide 9 (Де нас знають) and say its one line on slide 8.
If the live site fails: switch to the local stack (`./scripts/demo.sh --app-only`), then to `demo-video/rate-ukma-demo.mp4` (1:39, captions). The course scores a show of slides or static pictures 0 of 6; a recorded video is not a live demo, so expect the same. Use it only to keep talking while the live app comes back.

## Five numbers to know without the slide

1. 1 332 students with an account, about one in five (roster 6 177 is an estimate).
2. 1 988 ratings, 940 with text.
3. 535 of 3 008 courses this year have a review, 18%.
4. 553 merged PRs, about 2 360 tests, 408 releases.
5. 96 parser runs, 0 failed.

## What a skeptical teacher or guest asks, and where the answer is

| Question | Answer | In the deck |
|---|---|---|
| Is the ІНП live for students, or only in the demo? | On production it sits behind `fe_personal_plan`; for a guest it is off. Who has it on: check the admin before the defense. | appendix «Що вже ввімкнено» |
| 22% of whom? | 1 332 accounts among 6 177 students enrolled in courses this academic year. The appendix's 1 463 also counts graduates who once had a course to rate. | slide 5 notes |
| Where does САЗ data come from, and is it allowed? Student data? | UKMA Data signs in with a university account and crawls daily; student data stays in our database and is never printed in logs or CI; `cases` commands run only through `kubectl exec`. Whether the university formally allowed it: the team has to answer (see open questions). | slide 7, partly |
| How do you stop fake or toxic reviews? | Microsoft sign-in, students only, and only for a course you were enrolled in. Anonymous by default. Moderation of toxic text is not built: an open question from the first semester's reflections. | not on a slide: say it |
| If AI writes the frontend, do you understand the code? | Rules in `AGENTS.md`, every PR reviewed by a person and by CodeRabbit or Greptile, about 2 360 tests, tests checked by breaking the code on purpose. Anyone on the team can open a file and explain it: show it. | slides 11, 12 |
| Why only 18% of courses covered? | 3 008 is every course of every faculty; 55% of informatics students have an account, law 7%. Next: reach other faculties; events since 03.12 show where people drop off. | slides 8, 9 |
| What if САЗ changes its pages? | A failed run alerts the team in Telegram; a run that would remove over 5% of a year's offerings is held for a person. | slide 7 notes |
| Why fewer PRs this semester than the first? | First semester 244, this one 197 by 06.12; this semester also built a separate service and its infrastructure. Commits are not compared: early PRs were not squashed. | slide 10 notes |
| What did each of you do? | Each speaker answers for their part; Q&A is graded on different people answering. | speaker table |
| Will it live after the course? | Live since 2025; 228 people active in the last 30 days (a quiet month, outside registration), README says about 300 a month on average; the same team keeps it. | slide 5 |
| Was the demo data real? | Live demo: yes, if run on rateukma.com. Local demo: seeded test data. Decide before the defense. | open question |
