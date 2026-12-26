#!/usr/bin/env bash
# Use fresh, disposable volumes. Never operate on the laptop project's data.
set -euo pipefail
cd "$(dirname "$0")/.."
export COMPOSE_PROJECT_NAME="lens-ci-$(date +%s)-$$"
export COMPOSE_FILE=compose.yaml
base=http://127.0.0.1:8080
sso=(docker compose -f compose.yaml -f compose.sso.yaml)

cleanup() {
  local result=$?
  trap - EXIT
  if ((result)); then
    "${sso[@]}" ps -a || true
    "${sso[@]}" logs --no-color --tail 30 database dashboard simulator ollama || true
  fi
  "${sso[@]}" down --volumes --remove-orphans || result=1
  exit "$result"
}
trap cleanup EXIT

echo '::group::Validate Compose and run the Node tests'
docker compose version
docker compose config --quiet
"${sso[@]}" config --quiet
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/project" -w /project node:24-bookworm-slim \
  sh -ec 'node src/build.mjs && node --test'
echo '::endgroup::'

echo '::group::Build and start the default Docker lab'
docker compose up -d --build
curl -fsS --retry 30 --retry-delay 2 --retry-all-errors --max-time 5 "$base/health"
curl -fsS "$base/" | grep -F 'BTP Incident Lens'
docker compose exec -T dashboard node lab/smoke.mjs
echo '::endgroup::'

echo '::group::Check the model installer and local inference'
installer="$(docker compose ps -a -q model)"
test -n "$installer"
code="$(timeout 720 docker wait "$installer")"
if [[ "$code" != 0 ]]; then
  docker compose logs --no-color model | tr '\r' '\n' | tail -10
  exit 1
fi
docker compose exec -T dashboard node lab/smoke.mjs --all-ai
echo '::endgroup::'

echo '::group::Verify saved history and optional Keycloak login'
case_id="$(curl -fsS "$base/api/history" | python3 -c 'import json,sys; print(json.load(sys.stdin)[0]["id"])')"
export LENS_CASE_ID="$case_id"
"${sso[@]}" up -d --no-build dashboard
curl -fsS --retry 60 --retry-delay 2 --retry-all-errors --max-time 5 \
  http://localhost:8081/realms/lens/.well-known/openid-configuration -o /dev/null
curl -fsS --retry 15 --retry-delay 2 --retry-all-errors --max-time 5 "$base/health"
python3 lab/check-sso.py
echo '::endgroup::'
