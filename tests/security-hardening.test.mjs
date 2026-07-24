import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function filesUnder(relativeDirectory, extension) {
  const directory = new URL(`${relativeDirectory}/`, root);
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(extension))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

test("browser policy is restricted to configured services", async () => {
  const config = await readFile(new URL("next.config.ts", root), "utf8");

  assert.doesNotMatch(config, /https:\/\/\*\.supabase\.co/);
  assert.doesNotMatch(config, /wss:\/\/\*\.supabase\.co/);
  assert.match(config, /script-src-attr 'none'/);
  assert.match(config, /frame-src 'none'/);
  assert.match(config, /upgrade-insecure-requests/);
  assert.match(config, /block-all-mixed-content/);
  assert.match(config, /Cross-Origin-Resource-Policy[^\n]+same-origin/);
  assert.match(config, /Origin-Agent-Cluster[^\n]+\?1/);
  assert.match(config, /X-Permitted-Cross-Domain-Policies[^\n]+none/);
});

test("authentication limits inputs and does not expose provider errors", async () => {
  const page = await readFile(new URL("app/page.tsx", root), "utf8");

  assert.match(page, /type="email" required maxLength=\{254\}/);
  assert.match(page, /type="password" required minLength=\{8\} maxLength=\{128\}/);
  assert.match(page, /authEmail\.trim\(\)\.toLowerCase\(\)/);
  assert.doesNotMatch(page, /setAuthError\(result\.error\.message\)/);
});

test("internal authorization helpers are not API-callable", async () => {
  const primaryMigration = await readFile(
    new URL("supabase/migrations/20260724120000_pentest_hardening.sql", root),
    "utf8",
  );
  const helperMigration = await readFile(
    new URL("supabase/migrations/20260724123000_pentest_helper_hardening.sql", root),
    "utf8",
  );
  const migration = `${primaryMigration}\n${helperMigration}`;

  for (const signature of [
    "public.can_view_match(uuid, uuid)",
    "public.is_match_captain(uuid, uuid)",
    "public.user_captains_active_team(uuid)",
    "public._rpc_get_match_room_state_unchecked(uuid)",
    "public._rpc_get_match_room_details_unchecked(uuid)",
    "public.rpc_create_team(text, text)",
    "public.rpc_create_team_v2(text, uuid, text, boolean)",
    "public.rpc_update_team(uuid, text, uuid, text, boolean, text)",
    "public.rpc_post_challenge(uuid, text, timestamptz, text)",
    "public.rpc_accept_challenge(uuid, uuid)",
  ]) {
    assert.match(
      migration,
      new RegExp(`revoke all on function ${signature.replace(/[().]/g, "\\$&")}\\s+from public, anon, authenticated`, "i"),
    );
  }
});

test("every SECURITY DEFINER function fixes its search path", async () => {
  const migrations = await filesUnder("supabase/migrations", ".sql");
  let checked = 0;

  for (const migrationPath of migrations) {
    const sql = await readFile(migrationPath, "utf8");
    const functionBlocks = sql
      .split(/(?=create(?: or replace)? function)/i)
      .filter((block) => /^create(?: or replace)? function/i.test(block));

    for (const block of functionBlocks.filter((candidate) => /security definer/i.test(candidate))) {
      checked += 1;
      assert.match(
        block,
        /security definer\s+set search_path\s*=\s*(?:public|''|pg_catalog)/i,
        `${path.basename(migrationPath)} contains a SECURITY DEFINER function without a fixed search_path`,
      );
    }
  }

  assert.ok(checked > 0, "expected to inspect at least one SECURITY DEFINER function");
});

test("application source avoids executable HTML and JavaScript sinks", async () => {
  const sourceFiles = await filesUnder("app", ".tsx");
  const forbidden = /dangerouslySetInnerHTML|\.innerHTML\s*=|document\.write\s*\(|\beval\s*\(|new Function\s*\(|\bsrcDoc\s*=|javascript:/;

  for (const sourcePath of sourceFiles) {
    const source = await readFile(sourcePath, "utf8");
    assert.doesNotMatch(source, forbidden, `${sourcePath} contains a high-risk browser sink`);
  }
});
