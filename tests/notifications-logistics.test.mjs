import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("scheduled reminders are secured and idempotent", async () => {
  const migration = await readFile(new URL("supabase/migrations/20260719090000_scheduled_match_reminders.sql", root), "utf8");

  assert.match(migration, /create or replace function public\._generate_scheduled_match_reminders\(\)/i);
  assert.match(migration, /security definer\s+set search_path = public/i);
  assert.match(migration, /match_row\.status in \('open', 'scheduled'\)/i);
  assert.match(migration, /match_row\.starts_at <= now\(\) \+ interval '24 hours'/i);
  assert.match(migration, /on conflict do nothing/i);
  assert.match(migration, /extract\(epoch from upcoming\.starts_at\)::bigint::text/i);
  assert.match(migration, /revoke all on function public\._generate_scheduled_match_reminders\(\)\s+from public, anon, authenticated/i);
  assert.match(migration, /cron\.schedule\(\s*'ko-kyaw-gyi-match-reminders',\s*'\*\/15 \* \* \* \*'/i);
});

test("match room exposes protected captain logistics controls", async () => {
  const page = await readFile(new URL("app/matches/[id]/page.tsx", root), "utf8");

  assert.match(page, /rpc_update_match_logistics/);
  assert.match(page, /rpc_cancel_match/);
  assert.match(page, /CAPTAIN CONTROLS/);
  assert.match(page, /STATE \/ REGION/);
  assert.match(page, /DISTRICT \/ CITY/);
  assert.match(page, /TOWNSHIP/);
  assert.match(page, /SAVE & NOTIFY/);
  assert.match(page, /role="alert"/);
  assert.match(page, /ko-kyaw-gyi-matches-changed/);
});

