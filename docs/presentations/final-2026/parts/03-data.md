<!-- [part] 03 UKMA Data і надійність. Говорить: Андрій Валеня. Бюджет 0:18. Інфраструктуру й алерти розповідає Анастасія Алексєєнко на двох наступних слайдах, parts/03-infra.md. -->

## UKMA Data: дані з САЗ щодня, зміни погоджує людина

<svg class="dg" viewBox="0 0 1000 250" role="img" aria-label="Як дані з САЗ потрапляють у Rate UKMA">
<defs><marker id="ar" viewBox="0 0 8 8" refX="7.5" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0 L8 4 L0 8 z" class="hd ac"/></marker></defs>
<rect class="bd" x="0" y="30" width="180" height="76" rx="21"/>
<text x="20" y="64">САЗ</text><text class="mu" x="20" y="90">курси, записи</text>
<rect class="bd" x="0" y="140" width="180" height="76" rx="21"/>
<text x="20" y="174">smart.ukma</text><text class="mu" x="20" y="200">списки, викладачі</text>
<path class="ln ac" d="M180 68 H226" marker-end="url(#ar)"/>
<path class="ln ac" d="M180 178 H226" marker-end="url(#ar)"/>
<rect class="bd ac" x="230" y="30" width="220" height="186" rx="21"/>
<text x="252" y="70">UKMA Data</text>
<text class="mu" x="252" y="100">парсер щодоби</text>
<text class="mu" x="252" y="124">власне API з ключами</text>
<text class="acc" x="252" y="178" style="font-size:30px">104 / 0</text>
<text class="mu" x="252" y="202">успішних / збійних, на 07.12</text>
<path class="ln ac" d="M450 123 H496" marker-end="url(#ar)"/>
<rect class="bd" x="500" y="50" width="220" height="146" rx="21"/>
<text x="522" y="90">Черга змін</text>
<text class="mu" x="522" y="120">нове, змінене, зникле</text>
<text class="mu" x="522" y="144">співробітник погоджує</text>
<text class="mu" x="522" y="168">на сторінці /data</text>
<path class="ln ac" d="M720 123 H766" marker-end="url(#ar)"/>
<rect class="bd soft" x="770" y="50" width="230" height="146" rx="21"/>
<text x="792" y="90">Rate UKMA</text>
<text class="mu" x="792" y="120">6 177 студентів</text>
<text class="mu" x="792" y="144">3 008 дисциплін року</text>
<text class="mu" x="792" y="168">хто що може оцінити</text>
</svg>

<p class="big" style="font-size:26px">Було: 2–3 години розробника на кожне оновлення вручну. Стало: щодня, з алертом, якщо запуск зламався.</p>

<!--
_ Говорить Андрій · на екрані схема САЗ → UKMA Data → черга змін → Rate UKMA
-->

<!--
Оцінювати курс може лише той, хто його мав, тому нам потрібні дані з САЗ. Раніше кожне оновлення забирало дві-три години розробника. Тепер UKMA Data збирає їх щодня, а людина погоджує кожну зміну. Понад сто запусків, жодного збійного.
[[d]] Запуски: Grafana Cloud, cnpg_parser_runs_total{cluster="parser-live"}, 07.12.2026: 104 зі статусом succeeded (САЗ 87 по роках 2018–2027, smart.ukma 17 щоденних), рядків зі статусом failed за 30 днів немає жодного. Метрика рахує рядки таблиці runs. Три запуски «running» 06.12 були не зависли: це обходи, що йшли в момент зняття; status=running з'являється на час обходу і зникає, станом на 07.12 таких 0. Перед захистом перезняти число. «2–3 години» з історії US-E.1 у docs/requirements/story_mapping_scope.md. Студенти й дисципліни: analytics.student_reach і analytics.coverage на проді. Алерти: docs/runbooks/parser-alerts.md, ADR 0014 і 0024.
-->
