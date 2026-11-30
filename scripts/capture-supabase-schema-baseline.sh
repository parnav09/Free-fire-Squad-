#!/usr/bin/env bash
set -Eeuo pipefail

: "${SUPABASE_DB_URL:?Set SUPABASE_DB_URL to the protected Supabase Session pooler (port 5432) or direct PostgreSQL URL}"
command -v supabase >/dev/null 2>&1 || {
  printf '%s\n' "Supabase CLI is required." >&2
  exit 1
}

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${1:-$ROOT/docs/evolution/baselines/current-remote-public-schema.sql}"
mkdir -p "$(dirname "$OUT")"

# This command exports schema definitions only; it does not export table rows.
supabase db dump --db-url "$SUPABASE_DB_URL" -f "$OUT"

if [[ ! -s "$OUT" ]]; then
  printf '%s\n' "Schema export is empty; refusing to accept a baseline." >&2
  exit 1
fi

if ! grep -Eq 'CREATE (TABLE|TYPE|FUNCTION|VIEW|SEQUENCE)' "$OUT"; then
  printf '%s\n' "Schema export contains no recognizable public schema objects." >&2
  exit 1
fi

printf 'Schema-only baseline captured at %s\n' "$OUT"
printf '%s\n' "No production data was exported or modified."
