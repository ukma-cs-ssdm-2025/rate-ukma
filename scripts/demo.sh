#!/usr/bin/env bash
# Rate UKMA from a clean clone in one command: a fresh seeded database, the API,
# the webapp and, if you like, Chromium that walks through the main scenario.
#
#   ./scripts/demo.sh                 asks what to start (a short menu)
#   ./scripts/demo.sh --auto          Chromium shows the scenario by itself, with captions
#   ./scripts/demo.sh --self          Chromium opens for you, with a checklist of the steps
#   ./scripts/demo.sh --app-only      just the seeded app, open it in any browser
#   --autologin / --no-autologin      sign in as student automatically (default: yes)
#   --record                          with --auto: save demo-video/rate-ukma-demo.mp4 and exit
#   --lang uk | --lang en             language of the menu, captions and checklist (default: uk)
#
# Needs Docker, uv (Python 3.12+) and Node 22 with pnpm. Uses its own containers and
# ports (DB 5442, Redis 6390, API 8100, web 3100), so a running dev stack is not touched.
# Ctrl+C stops everything and removes the demo containers.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND="$ROOT/src/backend"
WEBAPP="$ROOT/src/webapp"

MODE=""
AUTOLOGIN=""
RECORD=0
LANG_CHOICE="${DEMO_LANG:-}"
NEXT_IS_LANG=0
for arg in "$@"; do
	if [ "$NEXT_IS_LANG" = "1" ]; then
		LANG_CHOICE="$arg"
		NEXT_IS_LANG=0
		continue
	fi
	case "$arg" in
	--lang) NEXT_IS_LANG=1 ;;
	--lang=*) LANG_CHOICE="${arg#--lang=}" ;;
	--auto) MODE="auto" ;;
	--self) MODE="self" ;;
	--app-only) MODE="app" ;;
	--autologin) AUTOLOGIN=1 ;;
	--no-autologin) AUTOLOGIN=0 ;;
	--record) RECORD=1 ;;
	-h | --help)
		sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
		exit 0
		;;
	*)
		echo "Unknown option: $arg (see --help)" >&2
		exit 2
		;;
	esac
done

# Ukrainian unless English was asked for: msg "український текст" "English text".
msg() { if [ "${LANG_CHOICE:-uk}" = "en" ]; then printf '%s' "$2"; else printf '%s' "$1"; fi; }

if [ -z "$MODE" ] && [ -t 0 ]; then
	printf '\n\033[1mRate UKMA\033[0m\n\n'
	if [ -z "$LANG_CHOICE" ]; then
		printf '  1  Українська\n  2  English\n\n'
		read -r -p "Мова / Language [1]: " lang_answer
		case "${lang_answer:-1}" in
		2 | en | EN) LANG_CHOICE="en" ;;
		*) LANG_CHOICE="uk" ;;
		esac
		echo
	fi
	printf '  1  %s\n' "$(msg "Автодемо: браузер сам показує основний сценарій з підписами" "Auto demo: the browser plays the main scenario with captions")"
	printf '  2  %s\n' "$(msg "Сам: браузер відкривається для вас, у кутку список кроків" "On your own: the browser opens for you, with a checklist of steps")"
	printf '  3  %s\n\n' "$(msg "Лише застосунок: відкриєте у своєму браузері" "App only: open it in your own browser")"
	read -r -p "$(msg "Режим" "Mode") [1]: " choice
	case "${choice:-1}" in
	2) MODE="self" ;;
	3) MODE="app" ;;
	*) MODE="auto" ;;
	esac
	if [ "$MODE" != "app" ] && [ -z "$AUTOLOGIN" ]; then
		read -r -p "$(msg "Увійти автоматично як student? [Т/н]" "Sign in as student automatically? [Y/n]"): " answer
		case "${answer:-y}" in
		[нНnN]*) AUTOLOGIN=0 ;;
		*) AUTOLOGIN=1 ;;
		esac
	fi
fi
LANG_CHOICE="${LANG_CHOICE:-uk}"
[ "$LANG_CHOICE" = "uk" ] || [ "$LANG_CHOICE" = "en" ] || {
	echo "--lang takes uk or en" >&2
	exit 2
}
MODE="${MODE:-auto}"
AUTOLOGIN="${AUTOLOGIN:-1}"
[ "$RECORD" = "1" ] && [ "$MODE" != "auto" ] && {
	echo "$(msg "--record працює лише з --auto" "--record works only with --auto")" >&2
	exit 2
}

DB_PORT="${DEMO_DB_PORT:-5442}"
REDIS_PORT="${DEMO_REDIS_PORT:-6390}"
API_PORT="${DEMO_API_PORT:-8100}"
WEB_PORT="${DEMO_WEB_PORT:-3100}"
DB_NAME="rateukma_demo"
# Named after the web port, so a second demo on other DEMO_*_PORT values leaves the first alone.
DB_CONTAINER="rateukma-demo-db-$WEB_PORT"
REDIS_CONTAINER="rateukma-demo-redis-$WEB_PORT"
# Logs and the built web app live per web port, so a second demo never rebuilds
# the page the first one serves (the API port is baked into the build).
LOGS="$ROOT/.demo-logs/$WEB_PORT"
mkdir -p "$LOGS"

say() { printf '\n\033[1;34m▸ %s\033[0m\n' "$*"; }
fail() {
	printf '\n\033[1;31m✗ %s\033[0m\n' "$*" >&2
	exit 1
}
need() { command -v "$1" >/dev/null 2>&1 || fail "$(msg "Потрібна програма" "Missing program") «$1»: $2"; }

PIDS=()
# pnpm and uv start the real server as a child, so stop the whole tree.
kill_tree() {
	local child
	for child in $(pgrep -P "$1" 2>/dev/null); do
		kill_tree "$child"
	done
	kill "$1" 2>/dev/null || true
}
cleanup() {
	trap - EXIT INT TERM
	say "$(msg "Зупиняю демо" "Stopping the demo")"
	for pid in "${PIDS[@]:-}"; do
		[ -n "$pid" ] && kill_tree "$pid"
	done
	if [ "${DEMO_NO_DOCKER:-0}" != "1" ]; then
		docker rm -f "$DB_CONTAINER" "$REDIS_CONTAINER" >/dev/null 2>&1 || true
	fi
}
trap cleanup EXIT
trap 'cleanup; exit 130' INT TERM

wait_for() {
	local url="$1" name="$2"
	for _ in $(seq 1 120); do
		curl -fsS -o /dev/null "$url" 2>/dev/null && return 0
		sleep 1
	done
	fail "$name: $(msg "немає відповіді 2 хвилини, див." "no answer for 2 minutes, see") $LOGS"
}

need uv "https://docs.astral.sh/uv/"
need node "Node.js 22+"
need pnpm "corepack enable (npm i -g pnpm)"
need curl "curl"

# Every setting the API needs, so the developer's own src/.env is never used here.
export POSTGRES_DB="$DB_NAME" POSTGRES_USER="${DEMO_DB_USER:-postgres}" POSTGRES_PASSWORD="${DEMO_DB_PASSWORD:-demo}"
export POSTGRES_HOST="${DEMO_DB_HOST:-127.0.0.1}" POSTGRES_PORT="$DB_PORT"
export REDIS_HOST="127.0.0.1" REDIS_PORT="$REDIS_PORT"
export DJANGO_SETTINGS_MODULE="rateukma.settings.dev" DJANGO_SECRET_KEY="local-demo-only" DJANGO_DEBUG="True"
export ALLOWED_HOSTS="localhost,127.0.0.1"
export CSRF_TRUSTED_ORIGINS="http://localhost:$WEB_PORT" CORS_ALLOWED_ORIGINS="http://localhost:$WEB_PORT"
export MICROSOFT_CLIENT_ID="local-demo" MICROSOFT_CLIENT_SECRET="local-demo" MICROSOFT_TENANT_ID="common"
export LOGIN_REDIRECT_URL="http://localhost:$WEB_PORT/" LOGOUT_REDIRECT_URL="http://localhost:$WEB_PORT/"
export LOGIN_ERROR_URL="http://localhost:$WEB_PORT/auth/failed"
export ADMINS_ONLY_ACCESS="False" UKMA_DATA_URL="" UKMA_DATA_API_KEY="" SENTRY_DSN_BACKEND=""
export ENVIRONMENT="development" MEDIA_ROOT="$LOGS/media" STATIC_ROOT="$LOGS/static"

say "1/5 $(msg "База даних і Redis" "Database and Redis")"
if [ "${DEMO_NO_DOCKER:-0}" = "1" ]; then
	# Your own Postgres and Redis: the demo database is dropped and created again.
	need psql "PostgreSQL client"
	PGPASSWORD="$POSTGRES_PASSWORD" psql -h "$POSTGRES_HOST" -p "$DB_PORT" -U "$POSTGRES_USER" -d postgres -qc "DROP DATABASE IF EXISTS $DB_NAME" -c "CREATE DATABASE $DB_NAME"
else
	need docker "https://docs.docker.com/get-docker/"
	docker info >/dev/null 2>&1 || fail "$(msg "Docker не запущений. Відкрийте Docker Desktop і спробуйте ще раз." "Docker is not running. Start Docker Desktop and try again.")"
	docker rm -f "$DB_CONTAINER" "$REDIS_CONTAINER" >/dev/null 2>&1 || true
	docker run -d --name "$DB_CONTAINER" -e POSTGRES_PASSWORD="$POSTGRES_PASSWORD" -e POSTGRES_DB="$DB_NAME" -e POSTGRES_USER="$POSTGRES_USER" \
		-p "127.0.0.1:$DB_PORT:5432" postgres:15 >/dev/null
	docker run -d --name "$REDIS_CONTAINER" -p "127.0.0.1:$REDIS_PORT:6379" redis:8.4-alpine >/dev/null
	for _ in $(seq 1 60); do
		docker exec "$DB_CONTAINER" pg_isready -U "$POSTGRES_USER" -d "$DB_NAME" >/dev/null 2>&1 && break
		sleep 1
	done
	if ! docker exec "$DB_CONTAINER" pg_isready -U "$POSTGRES_USER" -d "$DB_NAME" >/dev/null 2>&1; then
		docker logs --tail 15 "$DB_CONTAINER" >&2 || true
		fail "$(msg "Postgres не запустився (журнал вище; часто це повний диск Docker: docker system df)" "Postgres did not start (log above; often a full Docker disk: docker system df)")"
	fi
fi

say "2/5 $(msg "API: залежності, міграції, тестові дані" "API: dependencies, migrations, seed data")"
cd "$BACKEND"
uv sync --frozen --quiet
uv run --quiet python manage.py migrate --no-input >"$LOGS/migrate.log" 2>&1 || fail "$(msg "Міграції впали, див." "Migrations failed, see") $LOGS/migrate.log"
uv run --quiet python manage.py seed_demo 2>"$LOGS/seed.log" | grep -vE '^$|^To |^  python manage.py|^Демо готове|^  Студент|^  Адмін' || fail "$(msg "Сід впав, див." "Seeding failed, see") $LOGS/seed.log"
uv run --quiet python manage.py runserver "127.0.0.1:$API_PORT" --noreload >"$LOGS/api.log" 2>&1 &
PIDS+=("$!")

say "3/5 $(msg "Вебзастосунок" "Web app")"
cd "$WEBAPP"
pnpm install --frozen-lockfile --silent >"$LOGS/pnpm.log" 2>&1 || fail "pnpm install: $(msg "помилка, див." "failed, see") $LOGS/pnpm.log"
VITE_API_BASE_URL="http://localhost:$API_PORT" VITE_ENVIRONMENT="development" \
	pnpm exec vite build --outDir "$LOGS/web" --emptyOutDir --logLevel error >"$LOGS/build.log" 2>&1 || fail "$(msg "Збірка впала, див." "Build failed, see") $LOGS/build.log"
pnpm exec vite preview --outDir "$LOGS/web" --port "$WEB_PORT" --strictPort --host localhost >"$LOGS/web.log" 2>&1 &
PIDS+=("$!")

say "4/5 $(msg "Чекаю, поки все підніметься" "Waiting for everything to start")"
wait_for "http://127.0.0.1:$API_PORT/api/v1/flags/" "API"
wait_for "http://localhost:$WEB_PORT/" "Web app"

if [ "$LANG_CHOICE" = "en" ]; then
	cat <<EOF

  Rate UKMA is up:   http://localhost:$WEB_PORT
  Student:           student / student
  Admin (/admin):    admin / admin    http://localhost:$API_PORT/admin/
  Password sign-in:  press Ctrl+Shift+D on the sign-in page
EOF
else
	cat <<EOF

  Rate UKMA працює:  http://localhost:$WEB_PORT
  Студент:           student / student
  Адмін (/admin):    admin / admin    http://localhost:$API_PORT/admin/
  Вхід паролем:      на сторінці входу натисніть Ctrl+Shift+D
EOF
fi

if [ "$MODE" = "app" ]; then
	say "$(msg "Готово. Відкрийте" "Ready. Open") http://localhost:$WEB_PORT, $(msg "Ctrl+C щоб зупинити." "Ctrl+C to stop.")"
	wait
	exit 0
fi

if [ -z "${DEMO_CHROMIUM:-}" ]; then
	pnpm exec playwright install chromium >"$LOGS/playwright.log" 2>&1 || fail "$(msg "Не вдалося встановити Chromium, див." "Could not install Chromium, see") $LOGS/playwright.log"
fi
# A closed window counts as a failure in Playwright; anything else is a real error.
check_browser() {
	if grep -q "Error:" "$1" && ! grep -q "has been closed" "$1"; then
		fail "$(msg "Браузер завершився з помилкою, див." "The browser run failed, see") $1"
	fi
}
export DEMO_BASE_URL="http://localhost:$WEB_PORT" DEMO_AUTOLOGIN="$AUTOLOGIN" DEMO_LANG="$LANG_CHOICE"

if [ "$MODE" = "self" ]; then
	say "5/5 $(msg "Відкриваю Chromium. Закрийте вікно, коли закінчите." "Opening Chromium. Close the window when you are done.")"
	pnpm exec playwright test -c playwright.demo.config.ts tests/demo/explore.spec.ts --reporter=line >"$LOGS/browser.log" 2>&1 || true
	check_browser "$LOGS/browser.log"
	say "$(msg "Браузер закрито. Застосунок ще працює на" "Browser closed. The app is still running at") http://localhost:$WEB_PORT, $(msg "Ctrl+C щоб зупинити." "Ctrl+C to stop.")"
	wait
	exit 0
fi

say "5/5 $(msg "Показ основного сценарію в Chromium" "Playing the main scenario in Chromium")"
VIDEO_DIR="$ROOT/demo-video"
if [ "$RECORD" = "1" ]; then
	rm -rf "$VIDEO_DIR/raw"
	export DEMO_VIDEO_DIR="$VIDEO_DIR/raw"
fi
if [ "$RECORD" = "1" ]; then
	pnpm exec playwright test -c playwright.demo.config.ts tests/demo/walkthrough.spec.ts
else
	# Closing the window ends the run; Playwright calls that a failure, so keep its report in the log.
	pnpm exec playwright test -c playwright.demo.config.ts tests/demo/walkthrough.spec.ts >"$LOGS/browser.log" 2>&1 || true
	check_browser "$LOGS/browser.log"
fi

if [ "$RECORD" = "1" ]; then
	webm="$(find "$VIDEO_DIR/raw" -name '*.webm' | head -n 1)"
	[ -n "$webm" ] || fail "$(msg "Відео не записалось" "No video was recorded")"
	if command -v ffmpeg >/dev/null 2>&1; then
		ffmpeg -y -loglevel error -i "$webm" -c:v libx264 -pix_fmt yuv420p -crf 22 -movflags +faststart "$VIDEO_DIR/rate-ukma-demo.mp4"
		say "$(msg "Відео" "Video"): $VIDEO_DIR/rate-ukma-demo.mp4"
	else
		cp "$webm" "$VIDEO_DIR/rate-ukma-demo.webm"
		say "$(msg "Відео" "Video"): $VIDEO_DIR/rate-ukma-demo.webm ($(msg "встановіть ffmpeg, щоб отримати mp4" "install ffmpeg to get an mp4"))"
	fi
	exit 0
fi

say "$(msg "Браузер закрито. Застосунок ще працює на" "Browser closed. The app is still running at") http://localhost:$WEB_PORT, $(msg "Ctrl+C щоб зупинити." "Ctrl+C to stop.")"
wait
