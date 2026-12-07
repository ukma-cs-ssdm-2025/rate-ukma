<!-- [part] 05 Парсер: дані з САЗ. Говорить: Андрій Валеня. Бюджет 0:18. На слайдах і в нотатках це «парсер», не «UKMA Data». Інфраструктуру й алерти розповідає Анастасія Алексєєнко на двох наступних слайдах, parts/05-infra.md. -->

## Парсер: дані університету щодня

<div class="flow">
<div class="srcs"><div class="node"><b>САЗ</b><span>курси і хто на них записаний</span></div><div class="node"><b>smart.ukma</b><span>хто викладає курс</span></div></div>
<div class="arrow"></div>
<div class="node main"><b>Парсер</b><span>щодня, зміни погоджує людина</span></div>
<div class="arrow"></div>
<div class="node"><b>rateukma.com</b><span>оцінює лише той, хто курс проходив</span></div>
</div>

<div class="flowstat">
<div class="stat runs"><div class="big">104</div><div class="dots"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><p>щоденні запуски поспіль</p></div>
<div class="stat"><div class="big">0</div><p>збоїв</p></div>
<div class="stat was"><div class="big">2–3 год</div><p>раніше: ручна робота на кожне оновлення</p></div>
</div>

<!--
_ Говорить Андрій · на екрані САЗ і smart.ukma → парсер → сайт і 104 запуски без збоїв
-->

<!--
Оцінювати курс може лише той, хто його проходив, тому нам потрібні дані з САЗ, а викладачів беремо зі smart.ukma. Раніше оновлення забирало дві-три години розробника. Тепер парсер сам збирає дані щодня, а людина погоджує зміни. Понад сто запусків, жодного збою.
[[d]] Парсер у коді й інфраструктурі зветься UKMA Data. Запуски: Grafana Cloud, cnpg_parser_runs_total{cluster="parser-live"}, 07.12.2026: 104 зі статусом succeeded (САЗ 87 по роках 2018–2027, smart.ukma 17 щоденних), рядків зі статусом failed за 30 днів немає жодного. Метрика рахує рядки таблиці runs. Три запуски «running» 06.12 були не зависли: це обходи, що йшли в момент зняття; status=running з'являється на час обходу і зникає, станом на 07.12 таких 0. Перед захистом перезняти число. «2–3 години» з історії US-E.1 у docs/requirements/story_mapping_scope.md. Студенти й дисципліни: analytics.student_reach і analytics.coverage на проді. Алерти: docs/runbooks/parser-alerts.md, ADR 0014 і 0024.
-->
