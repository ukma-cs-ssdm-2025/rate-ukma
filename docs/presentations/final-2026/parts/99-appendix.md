<!-- [part] 99 Запасні слайди для питань. Не входять у 10 хвилин. Відповідає той, чия тема. -->

<!-- _class: appendix -->

## Новий інтерфейс з усіма прапорцями, 1 з 2

<div class="shots3">
<figure><img class="shot" src="assets/shots/01-home-light.png" alt=""><figcaption>Головна: стрічка, пошук, карта, таблиця</figcaption></figure>
<figure><img class="shot" src="assets/shots/02-explore-light.png" alt=""><figcaption>Карта на весь екран</figcaption></figure>
<figure><img class="shot" src="assets/shots/04-course-light.png" alt=""><figcaption>Курс: оцінки, викладачі, історія</figcaption></figure>
<figure><img class="shot" src="assets/shots/05-course-reviews-light.png" alt=""><figcaption>Відгуки з голосами</figcaption></figure>
<figure><img class="shot" src="assets/shots/06-my-ratings-light.png" alt=""><figcaption>Мої оцінки: що ще оцінити</figcaption></figure>
<figure><img class="shot" src="assets/shots/07-rate-modal-light.png" alt=""><figcaption>Нова форма оцінки</figcaption></figure>
</div>

<!--
[[d]] Знімки з локального ./scripts/demo.sh: тестові дані з seed_demo, усі прапорці ввімкнені, 1600×900. Імена викладачів і студентів вигадані генератором тестових даних.
-->

---

<!-- _class: appendix -->

## Новий інтерфейс з усіма прапорцями, 2 з 2

<div class="shots2">
<figure><img class="shot" src="assets/shots/08-plan-light.png" alt=""><figcaption>Мій ІНП: кредити проти норм</figcaption></figure>
<figure><img class="shot" src="assets/shots/09-plan-scrolled-light.png" alt=""><figcaption>Семестри, основні й запасні</figcaption></figure>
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
<div class="stat"><div class="n">241</div><div class="k">автор відгуку з 1 463 акаунтів, що можуть оцінювати, 16%</div></div>
<div class="stat"><div class="n">25%</div><div class="k">авторів написали знову в наступному періоді</div></div>
<div class="stat"><div class="n">228</div><div class="k">активних за 30 днів, 182 з них повернулися</div></div>
<div class="stat"><div class="n">47%</div><div class="k">відгуків з текстом, медіана 153 символи</div></div>
</div>

<!--
[[d]] Джерело: analytics.authors, analytics.habit, analytics.return_active_30d, analytics.substance на проді, 06.12.2026. Активних треба порівнювати з тим самим моментом іншого року: число росте після кожного вікна оцінювання. Частка анонімних відгуків по місяцях від 17% до 84%, у листопаді 78%: analytics.anonymous_share.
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

## UKMA Data: свій сервер, своя база, свій реліз

<div class="figpanel"><img src="../fall-2026/final-demo/parser-infra-demo/assets/dg-parser-infra.svg" alt="Сервер Hetzner з k3s: parser-api, parser-worker, parser-db з реплікою, Traefik, Alloy"></div>

<!--
[[d]] Слайд Анастасії Алексєєнко з PR #994, для питань «де це живе». Злиття в main саме випускає версію парсера і деплоїть її на live. Репліка бази живе на тому самому сервері cx23: вона рятує від падіння процесу бази, а не від втрати сервера; від втрати сервера рятує нічний бекап в Object Storage на 7 днів.
-->
