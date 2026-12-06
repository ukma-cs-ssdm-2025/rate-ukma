<!-- [part] 03 UKMA Data і надійність. Говорять: Андрій Валеня (дані), Анастасія Алексєєнко (інфраструктура й алерти). Бюджет 0:29. -->

## Дані оновлюються самі, а людина бачить кожну зміну

<svg class="dg" viewBox="0 0 1000 250" role="img" aria-label="Як дані з САЗ потрапляють у Rate UKMA">
<defs><marker id="ar" viewBox="0 0 8 8" refX="7.5" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0 L8 4 L0 8 z" class="hd ac"/></marker></defs>
<rect class="bd" x="0" y="30" width="180" height="76" rx="14"/>
<text x="20" y="64">САЗ</text><text class="mu" x="20" y="90">курси, записи</text>
<rect class="bd" x="0" y="140" width="180" height="76" rx="14"/>
<text x="20" y="174">smart.ukma</text><text class="mu" x="20" y="200">списки, викладачі</text>
<path class="ln ac" d="M180 68 H226" marker-end="url(#ar)"/>
<path class="ln ac" d="M180 178 H226" marker-end="url(#ar)"/>
<rect class="bd ac" x="230" y="30" width="220" height="186" rx="14"/>
<text x="252" y="70">UKMA Data</text>
<text class="mu" x="252" y="100">парсер щодоби</text>
<text class="mu" x="252" y="124">власне API з ключами</text>
<text class="acc" x="252" y="178" style="font-size:30px">96 / 0</text>
<text class="mu" x="252" y="202">успішних / збійних запусків</text>
<path class="ln ac" d="M450 123 H496" marker-end="url(#ar)"/>
<rect class="bd" x="500" y="50" width="220" height="146" rx="14"/>
<text x="522" y="90">Черга змін</text>
<text class="mu" x="522" y="120">нове, змінене, зникле</text>
<text class="mu" x="522" y="144">співробітник погоджує</text>
<text class="mu" x="522" y="168">на сторінці /data</text>
<path class="ln ac" d="M720 123 H766" marker-end="url(#ar)"/>
<rect class="bd soft" x="770" y="50" width="230" height="146" rx="14"/>
<text x="792" y="90">Rate UKMA</text>
<text class="mu" x="792" y="120">6 177 студентів</text>
<text class="mu" x="792" y="144">3 008 дисциплін року</text>
<text class="mu" x="792" y="168">хто що може оцінити</text>
</svg>

<p class="big" style="font-size:26px">Було: 2–3 години розробника на кожне оновлення вручну. Стало: щодня, з алертом, якщо запуск зламався.</p>

<!--
Щоб оцінювати міг лише той, хто справді мав курс, нам потрібні дані з САЗ. Раніше кожне оновлення забирало дві-три години розробника. Тепер сервіс UKMA Data щодня сам збирає дані з САЗ і smart.ukma. Зміни стають у чергу, і співробітник бачить нове, змінене й зникле, перш ніж погодити. Дев'яносто шість запусків, жодного збійного. А якщо запуск упаде, Grafana одразу напише в Telegram команди.
[[d]] Джерела: Grafana Cloud, метрика cnpg_parser_runs_total, 06.12.2026; analytics.student_reach і analytics.coverage на проді. Алерти: docs/runbooks/parser-alerts.md, ADR 0014 і 0024. «2–3 години» з історії US-E.1 у docs/requirements/story_mapping_scope.md. Запуски зі статусом running зараз три, це варто перевірити до захисту.
-->
