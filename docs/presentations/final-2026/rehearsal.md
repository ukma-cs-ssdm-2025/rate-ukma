# Rehearsal

Talk limit 10:00 (DistEdu), team cap 9:15. Spoken notes 5:17 at 125 words a minute (662 words, the demo slide's 0:08 included), plus 3:51 in the browser (3:40 of script, 0:11 to switch), total 9:09 with the demo slot rounded to 4:00, 0:06 under 9:15.
So the demo slot can stretch only from 4:00 to 4:06 and the talk still ends by 9:15.
Recount after every notes edit: `node build.mjs --md`, then `notes.py` from Andrii's slides skill (words in the HTML comments before `[[d]]`, 125 a minute). Then recheck the table «Time per person» below.

## Time per person

The rule: everyone presents their own feature with fair time. Timing is fixed by trimming Андрій Валеня's intro first, never by cutting a teammate's part.
Speaker order is the team's from the 08.12 rehearsal, each track in one block: intro, Milana's reach and analytics, MVP, demo, parser pair, AI and conclusions.

| Person | What they present | Slides | Time |
|---|---|---|---|
| Катерина Братюк (drives and narrates) | Live demo of the ІНП, UI → server → database | 8 + browser | 4:00 |
| Анастасія Двойленко | MVP of this semester; AI: how we work, one win, one miss; closing call to action | 7, 12, 13, 14 | 1:41 |
| Андрій Валеня | Intro: problem, what the site does; parser: daily data from САЗ and smart.ukma | 1, 2, 3, 9 | 1:20 |
| Мілана Горалевич | Who already uses it (537 courses lit, reach by faculty); product analytics she built (events, views, Grafana, first funnel) | 4, 5, 6 | 1:11 |
| Анастасія Алексєєнко | Parser infrastructure and monitoring, her titles and notes | 10, 11 | 0:57 |

## Order and clock

| Start | Slide | Who | Time | Key phrase |
|---|---|---|---|---|
| 0:00 | 1 Обирай курси за відгуками студентів | Андрій Валеня | 0:13 | «з 2025 року… обирають уже не навмання, а за відгуками» |
| 0:13 | 2 3 008 дисциплін | Андрій Валеня | 0:13 | «результати бачать викладачі, а не студенти» |
| 0:26 | 3 screenshots, no title: map, course, review, rating form | Андрій Валеня | 0:23 | «праворуч корисніші, вище складніші», «звіряємо з даними САЗ», «…розкаже Мілана» |
| 0:49 | 4 537: the same dots, lit | Мілана Горалевич | 0:09 | «ті самі три тисячі… кольорові вже мають відгук» |
| 0:58 | 5 Хто вже користується | Мілана Горалевич | 0:27 | «кожен п'ятий», «двісті шістнадцять… тисячу сімсот сорок», «на інформатиці більше ніж у половини» |
| 1:25 | 6 Аналітика продукту | Мілана Горалевич | 0:35 | «зі ста тридцяти сесій до форми дійшли вісімнадцять», «…розкаже Анастасія Двойленко» |
| 2:00 | 7 MVP цього семестру | Анастасія Двойленко | 0:21 | «головне – ІНП», «покаже наживо Катя» |
| 2:21 | 8 Живе демо | Катерина Братюк | 4:00 | slide 0:08, then the browser; back on slides by 6:21 with «…розкаже Андрій» |
| 6:21 | 9 Парсер: дані університету щодня | Андрій Валеня | 0:31 | «спірні віддає людині на погодження», «жодного збою за 30 днів… розкаже Анастасія Алексєєнко» |
| 6:52 | 10 Парсер: інфраструктура | Анастасія Алексєєнко | 0:27 | «злиття в main збирає образ» |
| 7:19 | 11 Парсер: моніторинг | Анастасія Алексєєнко | 0:30 | «двадцять вісім правил», «…розкаже Анастасія Двойленко» |
| 7:49 | 12 Як ми працюємо з ШІ | Анастасія Двойленко | 0:24 | «що дорожча помилка, то більше вирішує людина» |
| 8:13 | 13 ШІ: виграш і помилка | Анастасія Двойленко | 0:42 | «п'ять неперевірених випадків», «помітила людина» |
| 8:55 | 14 rateukma.com | Анастасія Двойленко | 0:14 | «почитайте відгуки… Дякуємо» |
| 9:09 | end, questions | all | 8:00 | different people answer |

Per grading part: context, reach, analytics and MVP, slides 1–7, 2:21 (criterion 1); demo 4:00 (criterion 2); parser, slides 9–11, 1:28; AI and conclusions, slides 12–14, 1:20 (criterion 3).

Changed on 10.12 (round 11, Andrii's notes measured aloud, the team chat's demo call): Катерина Братюк presents the live demo (Анастасія Двойленко keeps the MVP, AI and close). Андрій Валеня's notes are reworded as he says them: slide 1 says what students do on the site, slide 3 says why only real students rate (corporate sign-in, checked against САЗ) instead of the rating form line, slide 9 says what the parser does with ordinary and disputed changes. By the count: slides 1, 2, 3, 9 take 0:13, 0:13, 0:23, 0:31 (Andrii measured 0:12, 0:11, 0:24, 0:31 aloud). Andrii's share goes from 1:08 to 1:20; total 9:09, 0:06 under the team cap, so the demo has only 0:06 of slack and the fallback starts at 6:27.

Changed on 09.12 (round 10, the team's order from the 08.12 rehearsal): Milana's analytics moves from slide 11 to slide 6, right after her reach slides, so every track is one block. Parts are renumbered to the order (`03-analytics.md`, `04-mvp.md`, `05-demo.md`, `06-data.md`, `06-infra.md`, `07-ai.md`). Handoffs follow: slide 5 no longer hands over, slide 6 hands to Анастасія Двойленко's MVP, slide 11 hands to her AI part. Slide 4 groups the 537 blue dots in a block at the top, so the share reads at a glance. Total 8:57.

Changed on 08.12 (round 9, after the team rehearsal): no names on the slide faces any more (the speaker footers are gone; speakers stay in the notes, here and in README); every speaker's notes end with one line that hands over to the next («…розкаже Мілана», «…покаже наживо Катя», «…розкаже Андрій», «…розкаже Анастасія Алексєєнко», «…покаже Мілана», «…розкаже Анастасія Двойленко»); slide 6 no longer claims «11 з 12 готові», the hero is ІНП and the count moved to [[d]]; Андрій Валеня's slides 2 and 3 are trimmed by 9 words to pay for the handoffs. Q&A slides cut from 9 to 7: the second «Новий інтерфейс» screen (ІНП screens, the live demo shows ІНП) and «Покриття: 537 з 3 008» (repeats slide 4). Total 9:00.

Changed on 08.12 (round 8, merged with Milana's layout from #999): slides 2, 4, 5 and 11 take her layout (2 and 4 put the 3 008 dots right of the text, 5 drops the 537 card for 1 334 accounts, 216 who rated and their 1 740 ratings, 11 drops the minus on the 112-session drop); chart data from `charts/data.json` `ratings_this_year`. Slide 5's notes now say the new card numbers, +3 s for Milana, total 8:50.

Changed on 08.12 (round 7, Milana's correction): her analytics slide goes back to its #996 place, slide 11, as her second appearance after the parser; the whole AI part and the conclusions are Анастасія Двойленко's (`parts/07-ai.md`, slides 12–14). Parts are renumbered to the order. Same 14 talk slides as #996. The demo speaker is not decided yet: Катерина Братюк or Анастасія Двойленко. If Анастасія Двойленко takes it, she speaks 5:43 in total, so the team may move the MVP slide to someone else.

Changed on 08.12 (round 6, speaker order): the parts follow Мілана Горалевич's order. Андрій Валеня opens (intro trimmed from 0:56 to 0:44); Milana's analytics moves up next to her reach slides; Анастасія Двойленко takes the MVP, the AI win and miss and the close; Катерина Братюк drives and narrates the demo alone; the parser stays a pair, Андрій Валеня then Анастасія Алексєєнко; Milana returns for «Як ми працюємо з ШІ». The AI part is split into `parts/07-ai.md` (Milana) and `parts/08-ai-close.md` (Анастасія Двойленко). Slide numbers in the older entries below are from before this round.

Changed on 08.12 (round 5, cinematic pass, checked with Fable, Opus and Neon): slide 3 swaps the dark phone tile for the real rating form, open over a blurred course page (stars and a comment filled in, nothing submitted; the course page tile is a tighter crop with the «Оцінити дисципліну» banner); a new slide 4 repeats slide 2's 3 008 dots with the 537 reviewed courses in blue (Milana, one sentence); analytics shows the funnel as large bars with the 112-session drop called out, the Grafana panel shrinks to proof under the steps; the AI win and miss are one large line each; the parser slide shows the 104 runs as 104 dots. All three models named the old AI slide the weakest and the lit dots the strongest new moment.

Changed on 08.12 (round 4): the title shows the full, real home page (all courses), with only rateukma.com and «команда Rate UKMA» under the heading; slide 3 has no title and fills the screen with four real screenshots (the full-screen map with a course hovered, a course page and the home page in dark theme at phone width, a whole anonymous review); the parser slide shows both sources, САЗ and smart.ukma; Milana gets her own slide 10 on the analytics she built, with a real Grafana dashboard and the first funnel (130 sessions, 18 reached the rating form, 11 rated); the AI miss is in plain words; MVP names the unfinished story; wording follows a native-speaker pass by three models (Fable, Opus, Neon).

Fallback: slides 9–14 take 2:48, so the demo must be back on slides by 6:27. If it is later, slide 9 (Андрій Валеня) shrinks first to its short version, 0:12 instead of 0:31: «Парсер сам щодня збирає дані з САЗ і smart.ukma, а людина погоджує зміни; за 30 днів жодного збою. Як він живе на сервері, розкаже Анастасія Алексєєнко.» Then slide 10 (Анастасія Алексєєнко) keeps its first two sentences, and slide 11 its short version, 0:13 instead of 0:30: «Збій парсера тихий, тому метрики й логи йдуть у Grafana Cloud, а двадцять вісім правил шлють сповіщення в Telegram. А як ми працювали з ШІ, розкаже Анастасія Двойленко.» Both short versions keep the result and the handoff, and save 0:36 together; they are also in each slide's [[d]]. The AI part (criterion 3) stays whole.
If the live site fails: switch to the local stack (`./scripts/demo.sh --app-only`), and play `demo-video/rate-ukma-demo.mp4` (1:39, captions) only while it comes up. The course scores slides or static pictures 0 of 6, and a video is not a live demo either.

## Five numbers to know without the slide

1. 1 334 students with an account, about one in five (roster 6 177 is an estimate).
2. 216 of them rated, 1 740 ratings, 833 with text.
3. 537 of 3 008 courses this year have a review, 18%.
4. 553 merged PRs, about 2 360 tests, 408 releases.
5. 104 successful parser runs in total (not a daily streak), 0 failed in the last 30 days (07.12; recheck before the defense).

## What a skeptical teacher or guest asks, and where the answer is

| Question | Answer | In the deck |
|---|---|---|
| Is the ІНП live for students, or only in the demo? | On production it sits behind `fe_personal_plan`; for a guest it is off. Who has it on: check the admin before the defense. | appendix «Що вже ввімкнено» |
| 22% of whom? | 1 334 accounts among 6 177 students enrolled in courses this academic year. The 1 465 in the appendix also counts graduates who once had a course to rate. | slide 5 notes |
| Where does САЗ data come from, and is it allowed? Student data? | The parser signs in with a university account and crawls daily; student data stays in our database and is never printed in logs or CI; `cases` commands run only through `kubectl exec`. Whether the university formally allowed it: the team has to answer (see open questions). | slides 9, 10 |
| How do you stop fake or toxic reviews? | Microsoft sign-in, students only, and only for a course you were enrolled in. Anonymous by default. Moderation of toxic text is not built: an open question from the first semester's reflections. | not on a slide: say it |
| If AI writes the frontend, do you understand the code? | Rules in `AGENTS.md`, every PR reviewed by a person and by CodeRabbit or Greptile, about 2 360 tests, tests checked by breaking the code on purpose. Anyone on the team can open a file and explain it: show it. | slides 12, 13 |
| Why only 18% of courses covered? | 3 008 is every course of every faculty; 55% of informatics students have an account, law 7%. Next: reach other faculties; events since 03.12 show where people drop off: 18 of 130 sessions reach the rating form. | slides 4, 5, 6 |
| What if САЗ changes its pages? | A failed run alerts the team in Telegram; a run that would remove over 5% of a year's offerings is held for a person. | slides 9, 11 |
| Why should we trust a funnel of 130 sessions? | It is five days of data; the dashboard itself says not to act on a share with fewer than about 20 in the numerator. The point is that the measurement now exists. | slide 6 notes |
| Do the events track students personally? | Each event has the account, the page pattern (no full URL) and the time; it stays in our database, Grafana reads only aggregate views through a read-only role; the staging copy drops the table (ADR-0026). | slide 6 notes |
| The database has a replica: what if the server dies? | Both copies sit on one cx23 node, so the replica covers a crashed database process, not a lost server. The nightly backup to Object Storage (7 days) covers the server; the outside /health check alerts within 2 minutes. | slide 10 notes |
| Why fewer PRs this semester than the first? | First semester 244, this one 197 by 06.12; this semester also built a separate service and its infrastructure. Commits are not compared: early PRs were not squashed. | appendix «П'ятеро людей» notes |
| What did each of you do? | Each speaker answers for their part; Q&A is graded on different people answering. | speaker table |
| Will it live after the course? | Live since 2025; 228 people active in the last 30 days (a quiet month, outside registration), README says about 300 a month on average; the same team keeps it. | slide 5, appendix «Хто пише» |
| Was the demo data real? | Live demo: yes, if run on rateukma.com. Local demo: seeded test data. Decide before the defense. | open question |
