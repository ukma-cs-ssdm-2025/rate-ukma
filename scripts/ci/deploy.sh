#!/usr/bin/env bash

# Remote deployment script. Runs on the deployment server via SSH. Handles backup, deploy, health check, and rollback.


set -euo pipefail

: "${PROJECT_DIR:?PROJECT_DIR is required}"
: "${SOURCE_CODE:?SOURCE_CODE is required}"
: "${TMP_DIR:?TMP_DIR is required}"
: "${BACKUP_DIR:?BACKUP_DIR is required}"
: "${STATIC_ROOT:?STATIC_ROOT is required}"
: "${ARCHIVE:?ARCHIVE is required}"
: "${MAX_ATTEMPTS:?MAX_ATTEMPTS is required}"
: "${HEALTHCHECK_TIMEOUT:?HEALTHCHECK_TIMEOUT is required}"
: "${SSH_USER:?SSH_USER is required}"
: "${GITHUB_TOKEN:?GITHUB_TOKEN is required}"
: "${GITHUB_ACTOR:?GITHUB_ACTOR is required}"
: "${WEBAPP_IMAGE_TAG:?WEBAPP_IMAGE_TAG is required}"
: "${BACKEND_IMAGE_TAG:?BACKEND_IMAGE_TAG is required}"
: "${SERVER_NAME:?SERVER_NAME is required}"

PREV_WEBAPP_TAG=""
PREV_BACKEND_TAG=""

# Services the web deploy does not wait for: a failing one is reported, never rolled back.
NON_BLOCKING_SERVICES='["scheduler", "pdc-agent"]'

compose_cmd() {
  sudo WEBAPP_IMAGE_TAG="$1" BACKEND_IMAGE_TAG="$2" docker compose --profile prod "${@:3}"
}

web_services() {
  compose_cmd "$1" "$2" config --services \
    | jq -R . | jq -s -r --argjson skip "$NON_BLOCKING_SERVICES" '.[] | select(. as $s | $skip | index($s) | not)'
}

# Pulls the web images, then each non-blocking one on its own, so an image that
# cannot be pulled for a non-blocking service never stops the deploy or its rollback.
pull_images() {
  local web non_blocking
  mapfile -t web < <(web_services "$1" "$2")
  if [[ "${#web[@]}" -eq 0 ]]; then
    echo "Error: could not list the web services"
    return 1
  fi
  compose_cmd "$1" "$2" pull "${web[@]}"

  for non_blocking in $(echo "$NON_BLOCKING_SERVICES" | jq -r '.[]'); do
    compose_cmd "$1" "$2" pull "$non_blocking" \
      || echo "Warning: could not pull $non_blocking; the web deploy goes on"
  done
}

# Starts the web services, then each non-blocking one on its own, so a
# non-blocking service that cannot start never stops the deploy or its rollback.
start_services() {
  local web non_blocking
  mapfile -t web < <(web_services "$1" "$2")
  if [[ "${#web[@]}" -eq 0 ]]; then
    echo "Error: could not list the web services"
    return 1
  fi
  compose_cmd "$1" "$2" up -d "${web[@]}"

  for non_blocking in $(echo "$NON_BLOCKING_SERVICES" | jq -r '.[]'); do
    compose_cmd "$1" "$2" up -d --no-deps "$non_blocking" \
      || echo "Warning: $non_blocking failed to start; the web deploy goes on"
  done
}

setup_permissions() {
  echo "Setting up directory permissions..."
  sudo chown -R "$SSH_USER:$SSH_USER" "$PROJECT_DIR"
  sudo chmod -R 755 "$PROJECT_DIR"
  sudo chown -R "$SSH_USER:$SSH_USER" "$TMP_DIR"
  sudo chmod -R 755 "$TMP_DIR"
}

backup_current_version() {
  echo "Creating backup of current version..."
  mkdir -p "$TMP_DIR" "$BACKUP_DIR"

  if [[ ! -d "$SOURCE_CODE" ]]; then
    return
  fi

  cp -r "$SOURCE_CODE" "$BACKUP_DIR/"
  echo "Backup created at $BACKUP_DIR"

  echo "Saving current image tags for potential rollback..."
  cd "$SOURCE_CODE"
  PREV_WEBAPP_TAG=$(sudo docker ps --format "{{.Image}}" | grep "webapp" | awk -F: '{print $2}' || echo "")
  # The scheduler runs the backend image too, so read the backend service's own container.
  PREV_BACKEND_TAG=$(sudo docker ps --filter "label=com.docker.compose.service=backend" --format "{{.Image}}" | head -n1 | awk -F: '{print $2}' || echo "")

  echo "Previous WEBAPP_IMAGE_TAG: $PREV_WEBAPP_TAG"
  echo "Previous BACKEND_IMAGE_TAG: $PREV_BACKEND_TAG"

  if [[ -n "$PREV_WEBAPP_TAG" && -n "$PREV_BACKEND_TAG" ]]; then
    echo "PREV_WEBAPP_TAG=$PREV_WEBAPP_TAG" > "$TMP_DIR/prev_tags.env"
    echo "PREV_BACKEND_TAG=$PREV_BACKEND_TAG" >> "$TMP_DIR/prev_tags.env"
  else
    echo "Warning: Could not capture both previous image tags, rollback to previous version will not be available"
  fi
}

stop_services() {
  echo "Stopping existing services..."
  cd "$SOURCE_CODE"
  if [[ -n "$PREV_WEBAPP_TAG" && -n "$PREV_BACKEND_TAG" ]]; then
    compose_cmd "$PREV_WEBAPP_TAG" "$PREV_BACKEND_TAG" down || true
  else
    sudo docker compose --profile prod down || true
  fi
}

deploy_new_version() {
  echo "Cleaning project directory..."
  sudo rm -rf "${SOURCE_CODE:?}"/*

  echo "Extracting new version..."
  cd "$PROJECT_DIR"
  if ! tar xzf "$TMP_DIR/$ARCHIVE"; then
    echo "Failed to extract archive"
    return 1
  fi
  rm "$TMP_DIR/$ARCHIVE"

  echo "Installing environment file from CI..."
  if [[ ! -f "$TMP_DIR/.deploy_env" ]]; then
    echo "ERROR: $TMP_DIR/.deploy_env not found (rendered .env was not uploaded)" >&2
    return 1
  fi

  install -m 600 "$TMP_DIR/.deploy_env" "$SOURCE_CODE/.env"
  rm -f "$TMP_DIR/.deploy_env"

  echo "Logging in to GitHub Container Registry..."
  if ! echo "$GITHUB_TOKEN" | sudo docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin; then
    echo "Docker login failed"
    return 1
  fi

  echo "Pulling docker images..."
  echo "Using WEBAPP_IMAGE_TAG: $WEBAPP_IMAGE_TAG"
  echo "Using BACKEND_IMAGE_TAG: $BACKEND_IMAGE_TAG"
  cd "$SOURCE_CODE"
  pull_images "$WEBAPP_IMAGE_TAG" "$BACKEND_IMAGE_TAG"

  echo "Starting services..."
  start_services "$WEBAPP_IMAGE_TAG" "$BACKEND_IMAGE_TAG"
}

health_check() {
  echo "Waiting for services to be up and running..."
  local attempt=1

  EXPECTED_SERVICES=$(sudo docker compose --profile prod config --services | jq -R . | jq -s --argjson skip "$NON_BLOCKING_SERVICES" '[.[] | select(. as $s | $skip | index($s) | not)] | length')
  echo "Expecting $EXPECTED_SERVICES services"

  while [[ "$attempt" -le "$MAX_ATTEMPTS" ]]; do
    echo "Health check attempt $attempt/$MAX_ATTEMPTS..."

    # services that are running or exited successfully (e.g. one-shot build containers)
    ALL_SERVICES_JSON=$(sudo docker compose ps -a --format json | jq -s --argjson skip "$NON_BLOCKING_SERVICES" '[.[] | select(.Service as $s | $skip | index($s) | not)]')
    HEALTHY_SERVICES=$(echo "$ALL_SERVICES_JSON" | jq '[.[] | select(.State == "running" or (.State == "exited" and .ExitCode == 0))] | length')

    if [[ "$HEALTHY_SERVICES" -eq "$EXPECTED_SERVICES" && -f "$STATIC_ROOT/index.html" ]]; then
      return 0
    fi

    echo "Services not ready yet ($HEALTHY_SERVICES/$EXPECTED_SERVICES healthy), waiting..."
    echo "$ALL_SERVICES_JSON" | jq -r '.[] | select(.State != "running" and (.State != "exited" or .ExitCode != 0)) | "  UNHEALTHY: \(.Service) state=\(.State) exit_code=\(.ExitCode)"'
    sleep "$HEALTHCHECK_TIMEOUT"
    attempt=$((attempt + 1))
  done

  return 1
}

nginx_config_unchanged() {
  local new_config="$1" dest="$2"
  [[ -f "$dest" ]] && diff -q <(echo "$new_config") "$dest" > /dev/null 2>&1
}

apply_nginx_config() {
  local template="$PROJECT_DIR/infra/nginx/rateukma.conf.template"
  local dest="/etc/nginx/sites-available/${SERVER_NAME}"
  local backup="/tmp/nginx-backup-${SERVER_NAME}.conf"

  if [[ ! -f "$template" ]]; then
    echo "Nginx template missing at $template" >&2
    return 1
  fi

  local new_config
  new_config=$(envsubst '${SERVER_NAME}' < "$template")

  if nginx_config_unchanged "$new_config" "$dest"; then
    echo "Nginx config unchanged, skipping reload"
    return 0
  fi

  [[ -f "$dest" ]] && sudo cp "$dest" "$backup"

  echo "$new_config" | sudo tee "$dest" > /dev/null
  sudo ln -sf "$dest" "/etc/nginx/sites-enabled/${SERVER_NAME}"

  if ! sudo nginx -t; then
    echo "Nginx config test failed. Restoring backup..."
    if [[ -f "$backup" ]]; then
      sudo cp "$backup" "$dest" && sudo nginx -s reload
    else
      sudo rm -f "$dest" "/etc/nginx/sites-enabled/${SERVER_NAME}"
    fi
    return 1
  fi

  sudo nginx -s reload
  sudo rm -f "$backup"
  echo "Nginx config applied and reloaded"
}

flush_cache() {
  echo "Flushing Redis cache"
  cd "$SOURCE_CODE"

  local backend_container
  backend_container=$(compose_cmd "$WEBAPP_IMAGE_TAG" "$BACKEND_IMAGE_TAG" ps -q backend)

  if [[ -z "$backend_container" ]]; then
    echo "Warning: prod backend container not found, skipping cache flush"
    return 0
  fi

  # clear, skip on failure - cache entries expire on their own after TTL
  if ! sudo docker exec "$backend_container" uv run python manage.py manage_cache --clear; then
    echo "Warning: cache flush failed, continuing"
  fi
}

report_non_blocking_services() {
  cd "$SOURCE_CODE"
  sudo docker compose ps -a --format json | jq -s -r --argjson skip "$NON_BLOCKING_SERVICES" \
    '.[] | select(.Service as $s | $skip | index($s)) | "\(.Service): state=\(.State) exit_code=\(.ExitCode)" + (if .State == "running" then "" else " (WARNING: not running; the web deploy goes on)" end)' \
    || echo "Warning: could not read the state of non-blocking services"
}

cleanup_on_success() {
  echo "Services are up and healthy"
  report_non_blocking_services
  apply_nginx_config
  flush_cache

  rm -rf "$BACKUP_DIR"
  rm -f "$TMP_DIR/prev_tags.env"

  echo "Cleaning up old Docker resources (older than 7 days)..."
  sudo docker image prune -a -f --filter "until=168h"
  sudo docker container prune -f --filter "until=168h"
  COMPOSE_PROJECT="$(basename "$SOURCE_CODE")"
  sudo docker network ls --filter "label=com.docker.compose.project=$COMPOSE_PROJECT" --format '{{.ID}}' \
    | xargs -r sudo docker network rm 2>/dev/null || true

  echo "Reclaimed space:"
  sudo docker system df
  echo "Deployment successful"
}

rollback() {
  echo "Services failed to start properly. Rolling back..."
  sudo docker compose --profile prod down || true

  echo "Restoring previous version from $BACKUP_DIR"
  sudo rm -rf "${SOURCE_CODE:?}"/*
  cp -r "$BACKUP_DIR/src/"* "$SOURCE_CODE/"

  cd "$SOURCE_CODE"

  if [[ -f "$TMP_DIR/prev_tags.env" ]]; then
    echo "Loading previous image tags..."
    source "$TMP_DIR/prev_tags.env"
  fi

  if [[ -n "$PREV_WEBAPP_TAG" && -n "$PREV_BACKEND_TAG" ]]; then
    echo "Rolling back to WEBAPP: $PREV_WEBAPP_TAG, BACKEND: $PREV_BACKEND_TAG"
    pull_images "$PREV_WEBAPP_TAG" "$PREV_BACKEND_TAG"
    start_services "$PREV_WEBAPP_TAG" "$PREV_BACKEND_TAG"
  else
    echo "Warning: Previous image tags not available. Cannot rollback to a previous version."
  fi

  echo "Rollback completed. Deployment failed."
  exit 1
}

echo "Deploying..."
setup_permissions
backup_current_version
stop_services
deploy_new_version

if health_check; then
  cleanup_on_success
else
  rollback
fi
