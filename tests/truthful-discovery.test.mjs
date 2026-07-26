import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
const migration = await readFile(new URL("../supabase/migrations/20260726110000_truthful_public_discovery.sql", import.meta.url), "utf8");

test("empty discovery results never resurrect starter matches or venues", () => {
  assert.doesNotMatch(page, /const starterMatches/);
  assert.doesNotMatch(page, /const fallbackVenues/);
  assert.doesNotMatch(page, /setMatches\(starterMatches\)/);
  assert.match(page, /if \(error \|\| !data\) \{\s*setMatches\(\[\]\)/);
  assert.match(page, /setVenues\(\[\]\)/);
});

test("public discovery uses active database records and aggregate live metrics", () => {
  assert.match(page, /\.eq\("visibility", "public"\)/);
  assert.match(page, /\.eq\("home_team\.status", "active"\)/);
  assert.match(page, /rpc_get_public_discovery_stats/);
  assert.match(page, /gamesThisWeekCount/);
  assert.doesNotMatch(page, /<b>380\+<\/b>/);
  assert.match(migration, /home_team\.status = 'active'/);
  assert.match(migration, /moderation\.status = 'suspended'/);
  assert.match(migration, /venue\.status = 'active'/);
  assert.match(migration, /set search_path = public/);
  assert.match(migration, /grant execute on function public\.rpc_get_public_discovery_stats\(\) to anon, authenticated/);
});

