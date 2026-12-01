#!/usr/bin/env bash
# Production entrypoint for single-service deploys (Railway/Render):
# dashboard + Telegram bot in one container.
#
# 1. Applies the DB schema (idempotent — CREATE TABLE IF NOT EXISTS).
# 2. Starts the bot and the Next.js server side by side.
# 3. If either process dies, exits non-zero so the platform restarts
#    the whole service.
set -u

npm run db:push || exit 1

npx tsx scripts/bot.ts &
BOT_PID=$!

npx next start -H 0.0.0.0 -p "${PORT:-3000}" &
WEB_PID=$!

wait -n "$BOT_PID" "$WEB_PID"
STATUS=$?
kill "$BOT_PID" "$WEB_PID" 2>/dev/null
exit "$STATUS"
