# Ko Kyaw Gyi Release Readiness

This is the release gate for the MVP. The target is WCAG 2.1 AA on the supported web experience, a clean production dependency audit, a warning-free lint run, a successful production build, and manual verification of protected workflows in both English and Myanmar.

## Automated gate

Use Node 22 and run:

```powershell
$env:PLAYWRIGHT_EXECUTABLE_PATH='C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe'
npm ci
npm run test:release
```

On CI, Playwright installs Chromium and does not need `PLAYWRIGHT_EXECUTABLE_PATH`. The gate runs:

- ESLint with zero warnings or errors.
- Contract tests for protected logistics and scheduled reminders.
- A production-only dependency audit that blocks high or critical findings.
- A complete Next.js production build.
- Axe WCAG 2.1 A/AA checks and horizontal-overflow checks at 1440px, 768px, and 320px.
- Keyboard access, document-language switching, the public Match Room, and the public Safety shell.

GitHub Actions requires repository secrets named `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. These values are public browser configuration, but storing them as secrets keeps environments easy to rotate.

## Manual bilingual release matrix

Run each journey once in English and once in Myanmar. Repeat the primary path at desktop width and 320px mobile width.

| Area | Required check |
| --- | --- |
| Account | Sign up/sign in, verification state, first profile setup, photo upload, edit profile, sign out |
| Teams | Create/edit team, reposition logo, roster permissions, invite link, player request, captain/co-captain controls, team search |
| Challenges | Send, counter, accept, reject, withdraw, notifications, one generated teams-only Match Room |
| Match creation | Valid MIMU location, verified venue, time, format, slots, cost, rules, publish validation |
| Discovery | Search/filter, list/map parity, coordinate-bound pins, save/share, own-team handling |
| Joining | Player/team request, accept/reject, full-match waiting list, cancellation, automatic promotion |
| Match Room | Roster, directions, contact, announcement, countdown, share link, venue/time change, cancellation |
| Notifications | Join decisions, challenge changes, logistics changes, cancellation, reminders, click destination, read state |
| Trust & Safety | Report, block, attendance, no-show/excused status, sportsmanship, reliability, moderator action |
| Post-match | Played/no-contest proposal, dispute, confirmation, correction, MVP eligibility/vote/close, public and personal history |
| Admin | User, team, match, venue, and MIMU management; safeguards, reasons, notifications, and audit history |

For each view also verify visible focus, keyboard-only completion, Escape/close behavior for dialogs, readable error and success states, no overlapping Myanmar text, no clipped controls, and 200% browser zoom.

## Database and security checks

Before production deployment:

1. Confirm the repository migration is present in the linked Supabase project and no unapplied migration is being introduced accidentally.
2. Run the reset script only against the intended test project. Never reset production data.
3. Verify anonymous users cannot load private profiles, private Match Rooms, teams-only matches, reports, raw votes, or admin RPCs.
4. Verify an ordinary authenticated user cannot call captain, co-captain, moderator, or admin actions.
5. Verify repeated/concurrent acceptance and result-confirmation requests remain idempotent.
6. Confirm reminder scheduling and notification deduplication are healthy.

The app sends these browser response headers on every route: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and `Cross-Origin-Opener-Policy`.

## Deployment

1. Confirm the GitHub quality gate is green for the exact commit.
2. Confirm Vercel Preview uses the intended Supabase project and that required environment variables exist for Preview and Production.
3. Smoke test `/`, `/safety`, one public `/matches/[id]`, and one protected teams-only Match Room on Preview.
4. Promote the exact verified commit to Production.
5. Repeat Home, Find Matches, authentication, Match Room, notifications, and one admin read-only check on Production.
6. Watch Vercel function logs, Supabase database/auth logs, notification generation, and error reporting during the first release window.

## Rollback

- App regression: redeploy the last known-good Vercel deployment. Do not rewrite Git history.
- Additive database regression: disable the affected UI/action first, then ship a forward-only corrective migration. Do not delete migration history or destructively roll back production tables.
- Authentication or permission regression: revoke the affected RPC grant or narrow its RLS policy immediately, then deploy a corrective migration and rerun role-based access checks.
- Data incident: stop mutations, preserve audit evidence, export affected rows, and restore only from a verified Supabase backup after impact is understood.

Record the commit, Vercel deployment URL, migration version, tester, test project, completed matrix rows, known exceptions, and rollback target in the release notes.
