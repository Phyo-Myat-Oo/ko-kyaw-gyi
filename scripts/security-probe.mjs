import { readFileSync } from "node:fs";

function readEnvironment(path) {
  return Object.fromEntries(
    readFileSync(path, "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && line.includes("="))
      .map((line) => {
        const separator = line.indexOf("=");
        return [line.slice(0, separator), line.slice(separator + 1).replace(/^['"]|['"]$/g, "")];
      }),
  );
}

const environment = readEnvironment(".env.local");
const siteUrl = process.argv[2] ?? process.env.SECURITY_TARGET_URL ?? "https://ko-kyaw-gyi.vercel.app";
const targetHostname = new URL(siteUrl).hostname;
const isLocalTarget = targetHostname === "127.0.0.1" || targetHostname === "localhost";
const supabaseUrl = environment.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = environment.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !publishableKey) {
  throw new Error("The local Supabase URL and publishable key are required for the anonymous security probe.");
}

const failures = [];
const observations = [];

function record(name, passed, detail) {
  observations.push({ name, passed, detail });
  if (!passed) failures.push(name);
}

async function probeSiteHeaders() {
  const response = await fetch(siteUrl, { redirect: "manual" });
  const csp = response.headers.get("content-security-policy") ?? "";
  record("Site page loads securely", response.status === 200 && (isLocalTarget || siteUrl.startsWith("https://")), `HTTP ${response.status}`);
  if (!isLocalTarget) {
    record("HSTS enabled", (response.headers.get("strict-transport-security") ?? "").includes("includeSubDomains"), "HSTS includes subdomains");
  }
  record("Clickjacking blocked", response.headers.get("x-frame-options") === "DENY" && csp.includes("frame-ancestors 'none'"), "X-Frame-Options and CSP agree");
  record("MIME sniffing blocked", response.headers.get("x-content-type-options") === "nosniff", "X-Content-Type-Options is nosniff");
  record("Production eval blocked", !csp.includes("'unsafe-eval'"), "CSP excludes unsafe-eval");
  record("Object embedding blocked", csp.includes("object-src 'none'"), "CSP blocks object-src");
  record("Base URI restricted", csp.includes("base-uri 'self'"), "CSP restricts base-uri");
  record("Supabase CSP is project-scoped", !csp.includes("*.supabase.co"), "CSP has no Supabase wildcard origin");
  record("Mixed content is upgraded", csp.includes("upgrade-insecure-requests"), "CSP upgrades insecure subresources");
  record("Cross-origin resources isolated", response.headers.get("cross-origin-resource-policy") === "same-origin", "CORP is same-origin");
  record("Origin process isolation requested", response.headers.get("origin-agent-cluster") === "?1", "Origin-Agent-Cluster is enabled");
  record("Legacy cross-domain policies blocked", response.headers.get("x-permitted-cross-domain-policies") === "none", "Cross-domain policy files are disabled");
}

const sensitiveTables = [
  "profile_private_contacts",
  "saved_matches",
  "match_join_requests",
  "match_participants",
  "match_announcements",
  "notifications",
  "team_challenges",
  "team_challenge_events",
  "user_blocks",
  "user_reports",
  "user_moderation_states",
  "moderation_actions",
  "match_attendance",
  "sportsmanship_ratings",
  "match_result_rounds",
  "match_result_reports",
  "match_result_events",
  "match_mvp_votes",
  "match_roster_responses",
  "admin_entity_actions",
];

const anonymousHeaders = {
  apikey: publishableKey,
  Authorization: `Bearer ${publishableKey}`,
  Accept: "application/json",
};

async function probeSensitiveTables() {
  for (const table of sensitiveTables) {
    const response = await fetch(`${supabaseUrl}/rest/v1/${table}?select=*&limit=1`, {
      headers: anonymousHeaders,
    });
    const body = await response.text();
    let rowCount = 0;
    try {
      const value = JSON.parse(body);
      rowCount = Array.isArray(value) ? value.length : 0;
    } catch {
      rowCount = 0;
    }
    const protectedFromAnonymousRead = response.status === 401
      || response.status === 403
      || response.status === 404
      || (response.status === 200 && rowCount === 0);
    record(`Anonymous table access: ${table}`, protectedFromAnonymousRead, `HTTP ${response.status}; returned rows ${rowCount}`);
  }
}

const protectedReadRpcs = [
  { name: "_rpc_get_match_room_details_unchecked", body: { p_match_id: "00000000-0000-0000-0000-000000000000" } },
  { name: "_rpc_get_match_room_state_unchecked", body: { p_match_id: "00000000-0000-0000-0000-000000000000" } },
  { name: "can_view_match", body: { p_match_id: "00000000-0000-0000-0000-000000000000", p_user_id: "00000000-0000-0000-0000-000000000000" } },
  { name: "rpc_get_admin_overview", body: {} },
  { name: "rpc_admin_search_users", body: { p_query: "", p_status: "all", p_limit: 1, p_offset: 0 } },
  { name: "rpc_admin_search_teams", body: { p_query: "", p_status: "all", p_limit: 1, p_offset: 0 } },
  { name: "rpc_get_match_roster_plan", body: { p_match_id: "00000000-0000-0000-0000-000000000000" } },
  { name: "rpc_set_my_match_availability", body: { p_match_id: "00000000-0000-0000-0000-000000000000", p_status: "attending" } },
  { name: "rpc_manage_match_roster_player", body: { p_match_id: "00000000-0000-0000-0000-000000000000", p_user_id: "00000000-0000-0000-0000-000000000000", p_excluded: true } },
  { name: "rpc_update_match_player_slots", body: { p_match_id: "00000000-0000-0000-0000-000000000000", p_open_player_slots: 1 } },
  { name: "rpc_delete_my_team", body: { p_team_id: "00000000-0000-0000-0000-000000000000" } },
];

async function probeProtectedRpcs() {
  for (const rpc of protectedReadRpcs) {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${rpc.name}`, {
      method: "POST",
      headers: { ...anonymousHeaders, "Content-Type": "application/json" },
      body: JSON.stringify(rpc.body),
    });
    const responseBody = await response.text();
    let errorCode = "";
    try {
      errorCode = JSON.parse(responseBody)?.code ?? "";
    } catch {
      errorCode = "";
    }
    const denied = response.status === 401
      || response.status === 403
      || response.status === 404
      || errorCode === "42501";
    record(`Anonymous RPC access: ${rpc.name}`, denied, `HTTP ${response.status}; code ${errorCode || "none"}`);
  }
}

async function probeStorageListing() {
  for (const bucket of ["profile-photos", "team-logos"]) {
    const response = await fetch(`${supabaseUrl}/storage/v1/object/list/${bucket}`, {
      method: "POST",
      headers: { ...anonymousHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ prefix: "", limit: 1, offset: 0 }),
    });
    const body = await response.text();
    let objectCount = 0;
    try {
      const value = JSON.parse(body);
      objectCount = Array.isArray(value) ? value.length : 0;
    } catch {
      objectCount = 0;
    }
    record(`Anonymous storage listing: ${bucket}`, objectCount === 0, `HTTP ${response.status}; returned objects ${objectCount}`);
  }
}

await probeSiteHeaders();
await probeSensitiveTables();
await probeProtectedRpcs();
await probeStorageListing();

for (const observation of observations) {
  console.log(`${observation.passed ? "PASS" : "FAIL"} ${observation.name} — ${observation.detail}`);
}

if (failures.length) {
  console.error(`\n${failures.length} security probe(s) failed.`);
  process.exitCode = 1;
} else {
  console.log(`\nAll ${observations.length} non-destructive security probes passed.`);
}
