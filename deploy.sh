#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$(readlink -f "$0")")"

git pull --ff-only

sudo docker compose -f webapp/docker-compose.prod.yml up -d --build --remove-orphans
sudo docker image prune -f
