#!/bin/sh
# Apply committed migrations before the API starts. `migrate deploy` never resets or
# prompts. If it fails, stop here so the deploy fails visibly instead of running the
# API against a database that does not match the code.
set -e
echo "[startup] applying database migrations..."
npx prisma migrate deploy
echo "[startup] database is up to date"
exec node dist/main
