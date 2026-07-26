import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("birthday stays private and profile photos use an adjustable crop before upload", async () => {
  const page = await readFile(new URL("app/page.tsx", root), "utf8");
  const migration = await readFile(new URL("supabase/migrations/20260724150000_beta_roster_and_profiles.sql", root), "utf8");

  assert.match(migration, /alter table public\.profile_private_contacts[\s\S]*add column if not exists date_of_birth date/i);
  assert.doesNotMatch(migration, /alter table public\.profiles[\s\S]*date_of_birth/i);
  assert.match(page, /type="date"[\s\S]*profileForm\.date_of_birth/);
  assert.match(page, /stageProfilePhoto/);
  assert.match(page, /createCroppedSquareImage\(profilePhotoFile/);
  assert.match(page, /profile-photo-crop-frame/);
});

test("team deletion is captain-only and preserves historical records", async () => {
  const page = await readFile(new URL("app/page.tsx", root), "utf8");
  const teams = await readFile(new URL("components/teams-panel.tsx", root), "utf8");
  const migration = await readFile(new URL("supabase/migrations/20260724150000_beta_roster_and_profiles.sql", root), "utf8");

  assert.match(migration, /create or replace function public\.rpc_delete_my_team/);
  assert.match(migration, /team_row\.captain_id <> viewer_id/);
  assert.match(migration, /set status = 'archived'/);
  assert.match(migration, /active_match_exists/);
  assert.match(teams, /isSelectedTeamCaptain[\s\S]*deleteSelectedTeam/);
  assert.match(page, /rpc_delete_my_team/);
});

test("upcoming team members choose availability and managers can plan the roster", async () => {
  const room = await readFile(new URL("app/matches/[id]/page.tsx", root), "utf8");
  const migration = await readFile(new URL("supabase/migrations/20260724150000_beta_roster_and_profiles.sql", root), "utf8");

  assert.match(migration, /create table if not exists public\.match_roster_responses/);
  assert.match(migration, /status text not null[\s\S]*'attending'[\s\S]*'not_attending'[\s\S]*'excluded'/);
  assert.match(migration, /create or replace function public\.rpc_set_my_match_availability/);
  assert.match(migration, /create or replace function public\.rpc_manage_match_roster_player/);
  assert.match(migration, /create or replace function public\.rpc_update_match_player_slots/);
  assert.equal((migration.match(/if public\.is_user_suspended\(viewer_id\) then raise exception 'account_suspended'/g) ?? []).length, 4);
  assert.match(room, /I'M PLAYING/);
  assert.match(room, /I CAN'T PLAY/);
  assert.match(room, /OPEN PLAYER SPOTS/);
  assert.match(room, /REMOVE FROM THIS MATCH/);
});

test("team search clears unrelated team-form errors", async () => {
  const page = await readFile(new URL("app/page.tsx", root), "utf8");
  assert.match(page, /async function searchTeams[\s\S]*setTeamError\(""\)/);
});
