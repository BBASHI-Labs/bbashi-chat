#!/bin/sh
# Sets up and starts BBASHI Chat on this server. Safe to run again: after changing .env, or after an update (git pull).
set -eu
cd "$(dirname "$0")"
say() { printf '%s\n' "$*"; }
stop() { printf '\n%s\n' "$*" >&2; exit 1; }
rand() { od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'; }
# ask VARIABLE "question" default
ask() {
  eval "v=\${$1:-}"
  if [ -z "$v" ] && [ -t 0 ]; then
    printf '%s%s: ' "$2" "${3:+ [$3]}"; IFS= read -r v || v=""
  fi
  eval "$1=\${v:-\$3}"
}
# set NAME VALUE in .env, quoted so spaces, quotes and $ stay as they are
put() {
  Q=$(printf '%s' "$2" | sed "s/'/\\\\'/g") awk -v n="$1" 'index($0, n "=") == 1 { print n "=\047" ENVIRON["Q"] "\047"; next } { print }' .env.new > .env.tmp
  mv .env.tmp .env.new
}

command -v docker >/dev/null 2>&1 || stop "Docker isn't installed. See https://docs.docker.com/engine/install/ and run this again."
docker compose version >/dev/null 2>&1 || stop "This needs Docker Compose version 2 (the \"docker compose\" command)."
docker info >/dev/null 2>&1 || stop "Docker isn't running, or you may not use it. Try: sudo ./setup.sh"

if [ ! -f .env ]; then
  say "A few questions, then it starts. Press Enter to take what's in [brackets]."
  DOMAIN=${DOMAIN:-}
  ask DOMAIN "The web address for your chat, already pointing to this server (like chat.example.com)" ""
  DOMAIN=$(printf '%s' "$DOMAIN" | sed 's|^https*://||; s|/.*$||' | tr 'A-Z' 'a-z')
  printf '%s' "$DOMAIN" | grep -Eq '^([a-z0-9-]+\.)+[a-z0-9-]+$|^localhost$' || stop "That doesn't look like a web address: \"$DOMAIN\""
  ask SITE_NAME "What your chat is called" "BBASHI Chat"
  ask SITE_OPERATOR "Who runs it, shown on the privacy page (your name, or leave empty)" ""
  ask SITE_CONTACT "Email address for questions and reports (or leave empty)" ""
  ask ACCESS_PASSWORD "Password your friends type to get in" "$(rand 6)"
  while [ ${#ACCESS_PASSWORD} -lt 8 ]; do
    echo "That's too short to be safe on the internet: use at least 8 characters."
    ACCESS_PASSWORD=; ask ACCESS_PASSWORD "Password your friends type to get in" "$(rand 6)"
  done
  umask 077
  cp .env.example .env.new
  for n in DOMAIN SITE_NAME SITE_OPERATOR SITE_CONTACT ACCESS_PASSWORD; do eval "v=\$$n"; put "$n" "$v"; done
  for n in LIVEKIT_API_SECRET LIVEKIT_WEBHOOK_SECRET; do put "$n" "$(rand 32)"; done
  mv .env.new .env
  umask 022
fi

APP_VERSION=$(git describe --tags --always 2>/dev/null || true); export APP_VERSION
say "Building and starting (the first time takes a few minutes)..."
docker compose up -d --build --remove-orphans || stop "It couldn't start: the reason is just above.
\"address already in use\" means another program on this server, often a web server, has that port: stop it, then run this again."
say "Waiting for it to answer..."
n=0
until docker compose exec -T app node -e 'fetch("http://127.0.0.1:8080/api/health").then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))' 2>/dev/null; do
  n=$((n + 1)); [ $n -lt 60 ] || stop "It didn't start properly. See why with: docker compose logs"
  sleep 2
done
url=$(docker compose exec -T app printenv PUBLIC_URL)
say ""
say "Your chat is running: $url"
say "Password to get in:   $(docker compose exec -T app printenv ACCESS_PASSWORD)"
say ""
say "Make your own account first: the first account becomes the site owner."
say "Your settings are in the file .env here. Keep it to yourself."
