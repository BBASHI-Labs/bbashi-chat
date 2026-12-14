#!/bin/sh
# Saves everything the chat keeps (accounts, messages, files, recordings) and your settings into backups/.
#   ./backup.sh                  make a backup (the chat stops for a moment)
#   ./backup.sh restore <file>   put one back: replaces everything that is there now
set -eu
umask 077
cd "$(dirname "$0")"
docker info >/dev/null 2>&1 || { echo "Docker isn't running, or you may not use it. Try: sudo ./backup.sh" >&2; exit 1; }
[ -r .env ] || { echo "The settings (.env) can't be read. Try: sudo ./backup.sh  (no .env yet? Run ./setup.sh first)" >&2; exit 1; }
trap 'docker compose start app >/dev/null 2>&1' EXIT
if [ "${1:-}" = restore ]; then
  f=${2:?which file? ./backup.sh restore backups/<file>.tar.gz}
  tar -tzf "$f" >/dev/null || { echo "That file can't be read: $f" >&2; exit 1; }
  printf 'This replaces everything in the chat now with %s. Type yes to go on: ' "$f"; read -r a; [ "$a" = yes ] || exit 1
  docker compose stop app
  docker compose run --rm --no-deps -T --entrypoint sh app -c 'find /data -mindepth 1 -delete && tar -C /data -xzf -' < "$f"
  echo "Put back: $f"
else
  mkdir -p backups; n="backups/chat-$(date +%Y-%m-%d-%H%M%S)"
  docker compose stop app
  docker compose run --rm --no-deps -T --entrypoint tar app -C /data -czf - . > "$n.tar.gz.part"
  mv "$n.tar.gz.part" "$n.tar.gz"; cp .env "$n.env"
  echo "Saved: $n.tar.gz (and your settings: $n.env). Copy both to another computer."
fi
