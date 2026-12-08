<!-- [part] 99 Запасні слайди для питань. Не входять у 10 хвилин. Відповідає той, чия тема. -->

<!-- footer: "" -->
<!-- _class: appendix -->

## Новий інтерфейс з усіма прапорцями, 1 з 2

<div class="shots3">
<figure><img class="shot" src="../assets/shots/01-home-light.png" alt=""><figcaption>Головна: стрічка, пошук, карта, таблиця</figcaption></figure>
<figure><img class="shot" src="../assets/shots/02-explore-light.png" alt=""><figcaption>Карта на весь екран</figcaption></figure>
<figure><img class="shot" src="../assets/shots/04-course-light.png" alt=""><figcaption>Курс: оцінки, викладачі, історія</figcaption></figure>
<figure><img class="shot" src="../assets/shots/05-course-reviews-light.png" alt=""><figcaption>Відгуки з голосами</figcaption></figure>
<figure><img class="shot" src="../assets/shots/06-my-ratings-light.png" alt=""><figcaption>Мої оцінки: що ще оцінити</figcaption></figure>
<figure><img class="shot" src="../assets/shots/07-rate-modal-light.png" alt=""><figcaption>Нова форма оцінки</figcaption></figure>
</div>

<!--
[[d]] Знімки з локального ./scripts/demo.sh: тестові дані з seed_demo, усі прапорці ввімкнені, 1600×900. Імена викладачів і студентів вигадані генератором тестових даних.
-->

---

<!-- _class: appendix -->

## Новий інтерфейс з усіма прапорцями, 2 з 2

<div class="shots2">
<figure><img class="shot" src="../assets/shots/08-plan-light.png" alt=""><figcaption>Мій ІНП: кредити проти норм</figcaption></figure>
<figure><img class="shot" src="../assets/shots/09-plan-scrolled-light.png" alt=""><figcaption>Семестри, основні й запасні</figcaption></figure>
</div>

<!--
[[d]] Сторінка /data для співробітників у локальному демо недоступна: їй потрібен запущений парсер. Знімок зі стейджингу можна зробити окремо, але там справжні дані студентів, тож лише з прихованими іменами.
-->

---

<!-- _class: appendix -->

## Що вже ввімкнено для всіх на rateukma.com

| Можливість | Прапорець | Для гостя на проді |
|---|---|---|
| Стрічка оновлень | `fe_feed` | увімкнено |
| Нова форма оцінки | `fe_rate_flow` | вимкнено |
| Викладачі на сторінці курсу | `fe_course_instructors` | вимкнено |
| Мій ІНП | `fe_personal_plan` | вимкнено |
| Сторінка /data для співробітників | `fe_ukma_data` | вимкнено |

<p class="cap">GET rateukma.com/api/v1/flags/ без входу, 06.12.2026. Прапорець вмикається для окремих акаунтів, тож «вимкнено для гостя» не означає «ніхто не бачить».</p>

<!--
[[d]] Незавершена поведінка за правилами репозиторію ховається за прапорцем: docs/feature-flags.md і ADR 0009. Хто зараз бачить ІНП на проді, видно лише в адмінці, ми туди не дивилися.
-->

---

<!-- _class: appendix -->

## Хто пише і хто повертається

<div class="stats four">
<div class="stat"><div class="n">242</div><div class="k">автори відгуків з 1 465 акаунтів, що можуть оцінювати, 17%</div></div>
<div class="stat"><div class="n">25%</div><div class="k">авторів написали знову в наступному періоді</div></div>
<div class="stat"><div class="n">226</div><div class="k">активних за 30 днів, 179 з них повернулися</div></div>
<div class="stat"><div class="n">48%</div><div class="k">відгуків з текстом, медіана 153 символи</div></div>
</div>

<!--
[[d]] Джерело: analytics.authors, analytics.return_active_30d, analytics.substance через Grafana, дашборд Product metrics, 07.12.2026; «написали знову» з analytics.habit, 06.12.2026. Активних треба порівнювати з тим самим моментом іншого року: число росте після кожного вікна оцінювання.
-->

---

<!-- _class: appendix -->

## Як це побудовано

<div class="cols">
<div>

- **Вебзастосунок:** React, TypeScript, TanStack, типи генеруються з OpenAPI
- **API:** Django REST, Postgres, Redis, на Hetzner
- **UKMA Data:** TypeScript на Effect, k3s, Postgres через CloudNativePG
- **Нагляд:** Grafana Cloud, Sentry, алерти в Telegram

</div>
<div>

- **27 ADR** на рішення про схему й API
- **CI на кожен PR:** лінт, типи, тести, e2e на Playwright
- **Реліз:** кожен merge у застосунок ріже версію й іде на стейджинг, потім на прод
- **Прапорці функцій** для всього незавершеного

</div>
</div>

<!--
[[d]] Джерела: AGENTS.md у корені, docs/architecture/decisions/INDEX.md, docs/presentations/deployment-infra/slides.pdf для деталей деплою.
-->

---

<!-- _class: appendix -->

## Оцінки по місяцях

<!-- chart:reviews-by-month -->

<p class="cap">Оцінки по місяцях, листопад 2025 – грудень 2026. Піки збігаються з вікнами реєстрації на курси.</p>

<!--
[[d]] Джерело: схема analytics на проді, роль analytics_reader, 06.12.2026. 1 332 це акаунти студентів, записаних на курси цього навчального року, з 6 177 таких студентів (analytics.student_reach); 1 463 у запасному слайді рахує всіх, хто колись мав курс з відкритим оцінюванням, разом із випускниками (analytics.authors). Збіг піків із реєстрацією це збіг у часі, не доказ.
-->

---

<!-- _class: appendix -->

## Покриття: 537 з 3 008 дисциплін мають відгук

<!-- chart:courses-lit -->

<p class="legend"><i></i>є відгук<i class="off"></i>ще немає</p>

<!--
[[d]] Джерело: analytics.coverage на проді через Grafana, 07.12.2026. Розташування підсвічених точок випадкове, рахується лише їхня кількість.
-->

---

<!-- _class: appendix -->

## Репозиторій за 15 місяців

<!-- chart:prs-cumulative -->

<div class="stats four" style="margin-top:22px">
<div class="stat"><div class="n">553</div><div class="k">змерджені PR</div><div class="was">у вересні було 368</div></div>
<div class="stat"><div class="n">2 360</div><div class="k">автотестів</div><div class="was">у вересні було 844</div></div>
<div class="stat"><div class="n">121</div><div class="k">PR за листопад 2026, рекорд</div><div class="was">попередній: жовтень 2025, 98</div></div>
<div class="stat"><div class="n">408</div><div class="k">релізів у прод</div><div class="was">версія на кожну зміну застосунку</div></div>
</div>

<!--
[[d]] Було в доповіді до 07.12, винесено для питань «скільки ви зробили». Джерела: gh pr list і git log origin/main, 06.12.2026. Чесне порівняння: за перший семестр, вересень–грудень 2025, змерджили 244 PR, за цей семестр до 06.12 це 197. Коміти не порівнюємо: до 2026 року PR не завжди сквошились. Тести: 1 366 у бекенді, 685 у вебзастосунку, 309 у парсері, порахували за def test_ та it/test/it.effect у файлах тестів. Релізи: теги vX.Y.Z, кожен push у main, що змінює застосунок, ріже версію.
-->

---

<!-- _class: appendix -->

## Від візиту до відгуку

<div class="funnel">
<div><span>Сесії</span><i style="width:100%"></i><b>130</b></div>
<div><span>Відкрили форму оцінки</span><i style="width:14%"></i><b>18</b></div>
<div><span>Залишили оцінку</span><i style="width:8.5%"></i><b>11</b></div>
</div>

<div class="stats" style="margin-top:34px">
<div class="stat"><div class="n">56 з 59</div><div class="k">тих, хто заходив, відкрили курс, де вже є відгук</div></div>
<div class="stat"><div class="n">63%</div><div class="k">відгуків залишили анонімно</div></div>
<div class="stat"><div class="n">24% і 9%</div><div class="k">бакалаврів і магістрів мають акаунт</div></div>
</div>

<p class="cap">Події з 03.12.2026, п'ять днів. Деталі до слайда «Аналітика продукту»: Grafana, дашборд Product metrics, 08.12.2026.</p>

<!--
[[d]] Запасний до слайда 11 Мілани Горалевич, на питання. Можливий текст: «Події ми збираємо лише з третього грудня. За п'ять днів було сто тридцять сесій. Форму оцінки відкрили у вісімнадцяти, відгук залишили одинадцять. Майже всі, хто заходив, відкривали курс, де вже є відгук. Тож читають багато, а пишуть мало, і це наш наступний фокус.» Сесія це активність одного акаунта, що закінчується після 30 хвилин без подій; відкриття форми для редагування старого відгуку не рахується (analytics.visit_to_review). 56 з 59: analytics.reach, користувачі з переглядом сторінки з 03.12. 63%: 1 256 з 1 997 відгуків анонімні за весь час (analytics.anonymous_share), по місяцях від 17% до 84%. Бакалаври 1 240 з 5 122, магістри 94 з 1 055 (analytics.student_reach, split degree). П'ять днів поза вікном реєстрації: висновків про конверсію не робимо.
-->
