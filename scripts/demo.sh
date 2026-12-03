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
#
# Needs Docker, uv (Python 3.13) and Node 22 with pnpm. Uses its own containers and
# ports (DB 5442, Redis 6390, API 8100, web 3100), so a running dev stack is not touched.
# Ctrl+C stops everything and removes the demo containers.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND="$ROOT/src/backend"
WEBAPP="$ROOT/src/webapp"

MODE=""
AUTOLOGIN=""
RECORD=0
for arg in "$@"; do
	case "$arg" in
	--auto) MODE="auto" ;;
	--self) MODE="self" ;;
	--app-only) MODE="app" ;;
	--autologin) AUTOLOGIN=1 ;;
	--no-autologin) AUTOLOGIN=0 ;;
	--record) RECORD=1 ;;
	-h | --help)
		sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'
		exit 0
		;;
	*)
		echo "Невідома опція: $arg (див. --help)" >&2
		exit 2
		;;
	esac
done

if [ -z "$MODE" ] && [ -t 0 ]; then
	printf '\n\033[1mRate UKMA · локальне демо\033[0m\n\n'
	printf '  1  Автодемо: браузер сам показує основний сценарій з підписами\n'
	printf '  2  Сам: браузер відкривається для вас, у кутку список кроків\n'
	printf '  3  Лише застосунок: відкриєте у своєму браузері\n\n'
	read -r -p "Режим [1]: " choice
	case "${choice:-1}" in
	2) MODE="self" ;;
	3) MODE="app" ;;
	*) MODE="auto" ;;
	esac
	if [ "$MODE" != "app" ] && [ -z "$AUTOLOGIN" ]; then
		read -r -p "Увійти автоматично як student? [Т/н]: " answer
		case "${answer:-т}" in
		[нНnN]*) AUTOLOGIN=0 ;;
		*) AUTOLOGIN=1 ;;
		esac
	fi
fi
MODE="${MODE:-auto}"
AUTOLOGIN="${AUTOLOGIN:-1}"
[ "$RECORD" = "1" ] && [ "$MODE" != "auto" ] && {
	echo "--record працює лише з --auto" >&2
	exit 2
}

DB_PORT="${DEMO_DB_PORT:-5442}"
REDIS_PORT="${DEMO_REDIS_PORT:-6390}"
API_PORT="${DEMO_API_PORT:-8100}"
WEB_PORT="${DEMO_WEB_PORT:-3100}"
DB_NAME="rateukma_demo"
DB_CONTAINER="rateukma-demo-db"
REDIS_CONTAINER="rateukma-demo-redis"
LOGS="$ROOT/.demo-logs"
mkdir -p "$LOGS"

say() { printf '\n\033[1;34m▸ %s\033[0m\n' "$*"; }
fail() {
	printf '\n\033[1;31m✗ %s\033[0m\n' "$*" >&2
	exit 1
}
need() { command -v "$1" >/dev/null 2>&1 || fail "Потрібна програма «$1»: $2"; }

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
	say "Зупиняю демо"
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
	fail "$name не відповів за 2 хвилини, див. $LOGS"
}

need uv "https://docs.astral.sh/uv/"
need node "Node.js 22 або новіший"
need pnpm "corepack enable (або npm i -g pnpm)"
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

say "1/5 База даних і Redis"
if [ "${DEMO_NO_DOCKER:-0}" = "1" ]; then
	# Your own Postgres and Redis: the demo database is dropped and created again.
	need psql "клієнт PostgreSQL"
	PGPASSWORD="$POSTGRES_PASSWORD" psql -h "$POSTGRES_HOST" -p "$DB_PORT" -U "$POSTGRES_USER" -d postgres -qc "DROP DATABASE IF EXISTS $DB_NAME" -c "CREATE DATABASE $DB_NAME"
else
	need docker "https://docs.docker.com/get-docker/"
	docker info >/dev/null 2>&1 || fail "Docker не запущений. Відкрийте Docker Desktop і спробуйте ще раз."
	docker rm -f "$DB_CONTAINER" "$REDIS_CONTAINER" >/dev/null 2>&1 || true
	docker run -d --name "$DB_CONTAINER" -e POSTGRES_PASSWORD="$POSTGRES_PASSWORD" -e POSTGRES_DB="$DB_NAME" \
		-p "127.0.0.1:$DB_PORT:5432" postgres:15 >/dev/null
	docker run -d --name "$REDIS_CONTAINER" -p "127.0.0.1:$REDIS_PORT:6379" redis:8.4-alpine >/dev/null
	for _ in $(seq 1 60); do
		docker exec "$DB_CONTAINER" pg_isready -U postgres -d "$DB_NAME" >/dev/null 2>&1 && break
		sleep 1
	done
	docker exec "$DB_CONTAINER" pg_isready -U postgres -d "$DB_NAME" >/dev/null || fail "Postgres не запустився"
fi

say "2/5 API: залежності, міграції, тестові дані"
cd "$BACKEND"
uv sync --frozen --quiet
uv run --quiet python manage.py migrate --no-input >"$LOGS/migrate.log" 2>&1 || fail "Міграції впали, див. $LOGS/migrate.log"
uv run --quiet python manage.py seed_demo 2>"$LOGS/seed.log" | grep -vE '^$|^To |^  python manage.py' || fail "Сід впав, див. $LOGS/seed.log"
uv run --quiet python manage.py runserver "127.0.0.1:$API_PORT" --noreload >"$LOGS/api.log" 2>&1 &
PIDS+=("$!")

say "3/5 Вебзастосунок"
cd "$WEBAPP"
pnpm install --frozen-lockfile --silent >"$LOGS/pnpm.log" 2>&1 || fail "pnpm install впав, див. $LOGS/pnpm.log"
VITE_API_BASE_URL="http://localhost:$API_PORT" VITE_ENVIRONMENT="development" \
	pnpm exec vite build --logLevel error >"$LOGS/build.log" 2>&1 || fail "Збірка впала, див. $LOGS/build.log"
pnpm exec vite preview --port "$WEB_PORT" --strictPort --host localhost >"$LOGS/web.log" 2>&1 &
PIDS+=("$!")

say "4/5 Чекаю, поки все підніметься"
wait_for "http://127.0.0.1:$API_PORT/api/v1/flags/" "API"
wait_for "http://localhost:$WEB_PORT/" "Вебзастосунок"

cat <<EOF

  Rate UKMA працює:  http://localhost:$WEB_PORT
  Студент:           student / student
  Адмін (/admin):    admin / admin    http://localhost:$API_PORT/admin/
  Вхід паролем:      на сторінці входу натисніть Ctrl+Shift+D
EOF

if [ "$MODE" = "app" ]; then
	say "Готово. Відкрийте http://localhost:$WEB_PORT, Ctrl+C щоб зупинити."
	wait
	exit 0
fi

if [ -z "${DEMO_CHROMIUM:-}" ]; then
	pnpm exec playwright install chromium >"$LOGS/playwright.log" 2>&1 || fail "Не вдалося встановити Chromium, див. $LOGS/playwright.log"
fi
export DEMO_BASE_URL="http://localhost:$WEB_PORT" DEMO_AUTOLOGIN="$AUTOLOGIN"

if [ "$MODE" = "self" ]; then
	say "5/5 Відкриваю Chromium. Закрийте вікно, коли закінчите."
	pnpm exec playwright test -c playwright.demo.config.ts tests/demo/explore.spec.ts --reporter=dot >/dev/null 2>&1 || true
	say "Браузер закрито. Застосунок ще працює на http://localhost:$WEB_PORT, Ctrl+C щоб зупинити."
	wait
	exit 0
fi

say "5/5 Показ основного сценарію в Chromium"
VIDEO_DIR="$ROOT/demo-video"
if [ "$RECORD" = "1" ]; then
	rm -rf "$VIDEO_DIR/raw"
	export DEMO_VIDEO_DIR="$VIDEO_DIR/raw"
fi
pnpm exec playwright test -c playwright.demo.config.ts tests/demo/walkthrough.spec.ts

if [ "$RECORD" = "1" ]; then
	webm="$(find "$VIDEO_DIR/raw" -name '*.webm' | head -n 1)"
	[ -n "$webm" ] || fail "Відео не записалось"
	if command -v ffmpeg >/dev/null 2>&1; then
		ffmpeg -y -loglevel error -i "$webm" -c:v libx264 -pix_fmt yuv420p -crf 22 -movflags +faststart "$VIDEO_DIR/rate-ukma-demo.mp4"
		say "Відео: $VIDEO_DIR/rate-ukma-demo.mp4"
	else
		cp "$webm" "$VIDEO_DIR/rate-ukma-demo.webm"
		say "Відео: $VIDEO_DIR/rate-ukma-demo.webm (встановіть ffmpeg, щоб отримати mp4)"
	fi
	exit 0
fi

say "Показ завершено. Застосунок ще працює на http://localhost:$WEB_PORT, Ctrl+C щоб зупинити."
wait
