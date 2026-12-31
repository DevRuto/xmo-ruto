#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$(readlink -f "$0")")"

git pull --ff-only

docker compose -f webapp/docker-compose.prod.yml up -d --build --remove-orphans
docker image prune -f
