# Ko Kyaw Gyi MVP Roadmap

This file tracks the product work needed to turn the current Ko Kyaw Gyi prototype into a real Myanmar futsal matchmaking MVP.

Status key:

- `[ ]` Not started
- `[~]` Partially implemented
- `[x]` Done

## Current Foundation

- `[x]` Next.js app deployed on Vercel
- `[x]` GitHub repository connected to Vercel deployments
- `[x]` Supabase project connected
- `[~]` English and Myanmar language support
- `[~]` Real map view using OpenStreetMap
- `[~]` Match discovery UI
- `[x]` Supabase Auth sign-in/sign-up
- `[~]` Supabase-backed public match loading

## Recommended MVP Navigation

- `[x]` Home
- `[x]` Find Matches
- `[~]` Create Match
- `[~]` My Matches
- `[~]` Teams
- `[~]` Profile

Primary home-screen action: **Find a match near you.**

## Core MVP

### 1. Accounts And Profiles

- `[~]` Phone or email sign-up
- `[x]` Every player can join matches and organize/captain when needed
- `[~]` Myanmar and English language support
- `[x]` Player name
- `[x]` Player photo upload
- `[x]` Upload, reposition, and zoom player photo before saving
- `[x]` Private birthday with calculated age in the signed-in profile
- `[x]` State/region, district/city, and township from MIMU v9.4 metadata
- `[x]` Preferred position
- `[x]` Skill level
- `[x]` Interactive availability slots
- `[x]` Optional emergency/contact information kept private
- `[x]` Profile setup screen after first sign-in
- `[x]` Edit profile screen
- `[x]` Public/private profile field rules

### 2. Team Management

- `[x]` Create a team with name
- `[x]` Team logo upload
- `[x]` Upload, reposition, and zoom team logo before saving
- `[x]` Public team description
- `[x]` Home township from MIMU location metadata
- `[x]` Team skill level
- `[x]` Invite players using a shareable request link
- `[x]` Search active teams by name or location
- `[x]` Manage team roster
- `[x]` Assign captain with recipient confirmation
- `[x]` Assign co-captain
- `[x]` Mark team as looking for players
- `[x]` Captain-only team deletion/archive with completed history preserved

### 2.1 Direct Team Challenges

- `[x]` Challenge Team action from team search results and team details
- `[x]` Select which managed team is sending the challenge
- `[x]` Propose match date, starting time, venue, township, format, duration, and cost
- `[x]` Add an optional challenge message and rules
- `[x]` Notify the challenged team captain and co-captain
- `[x]` Accept a team challenge
- `[x]` Reject a team challenge
- `[x]` Suggest changes to a challenge before accepting
- `[x]` Track sent and received challenge status
- `[x]` Automatically create the match and Match Room after acceptance
- `[x]` Notify both teams when a challenge is accepted, rejected, changed, or withdrawn

### 3. Create A Match

- `[x]` Create match UI
- `[x]` Save match to Supabase
- `[x]` Captain/co-captain match publishing
- `[x]` Match date and starting time
- `[x]` Venue and township
- `[x]` Match format, such as 5v5
- `[x]` Team or player skill level
- `[x]` Number of open player/team slots
- `[x]` Cost per player or team
- `[x]` Match duration
- `[x]` Indoor/outdoor court
- `[x]` Rules and additional notes

### 4. Discover Matches

- `[x]` Browse upcoming matches
- `[x]` Recognize your team’s matches and open their match room instead of a join request
- `[x]` Search by township or venue
- `[x]` Filter by date
- `[x]` Filter by skill level
- `[x]` Filter by cost
- `[x]` Filter by available slots
- `[x]` Map and list views in Find Matches (the separate Venues tab was merged)
- `[x]` Clear Players needed and Opponent needed labels
- `[x]` Save a match
- `[x]` Share a match

### 5. Join And Confirmation Flow

- `[x]` Request to join UI
- `[x]` Request to join as a player
- `[x]` Request to join as a team
- `[x]` Captain accepts requests
- `[x]` Captain rejects requests
- `[x]` Confirmed participant list
- `[x]` Waiting list when a match is full
- `[x]` Cancel participation
- `[x]` Automatically promote someone from the waiting list
- `[x]` Team-player pre-match RSVP: playing or not playing
- `[x]` Captain per-match roster removal and restore controls

### 6. Match Room

- `[x]` Match room UI
- `[x]` Dedicated route for every match: `/matches/[id]`
- `[x]` SPA route overlay that preserves Find Matches filters, map state, and browser Back behavior
- `[x]` Match details
- `[x]` Teams and player roster
- `[x]` Venue directions
- `[x]` Organizer contact for confirmed participants and match managers
- `[x]` Captain announcements
- `[x]` Participation status
- `[x]` Match countdown
- `[x]` Shareable match link
- `[x]` Captain controls for venue, township, date, time, and notes
- `[x]` Two-step captain match cancellation control
- `[x]` Captain control to reopen public player capacity in Open Games

### 7. Notifications

- `[x]` In-app notification center
- `[x]` Join-request alerts for matches and team membership
- `[x]` Acceptance notifications
- `[x]` Rejection notifications
- `[x]` Scheduled 24-hour match reminders (production Cron runs every 15 minutes)
- `[x]` Venue-change alerts through captain Match Room controls and the protected logistics API
- `[x]` Schedule-change alerts through captain Match Room controls and the protected logistics API
- `[x]` Cancellation notifications through a two-step captain control and the protected cancellation API
- `[ ]` Push notifications later

### 8. Trust And Safety

- `[~]` Phone/email verification
- `[x]` Report users privately from confirmed Match Room rosters
- `[x]` Block and unblock users, enforced on new team, match, rating, and challenge interactions
- `[x]` Player self-confirmation and captain attendance confirmation after a match
- `[x]` No-show and excused tracking with required captain finalization
- `[x]` Post-match sportsmanship rating between eligible participants
- `[x]` Organizer reliability score based on completed versus cancelled matches
- `[x]` Admin-only report queue, resolution, dismissal, suspension, and append-only audit history

### 9. Post-Match Experience

- `[x]` Record and mutually confirm final scores with audited corrections
- `[x]` Confirm whether the match was played or was a No contest
- `[x]` Rate and finalize attendance
- `[x]` Rate sportsmanship
- `[x]` Match history for players in My Matches and Profile
- `[x]` Public match history and win/draw/loss totals for teams
- `[x]` 48-hour attended-player MVP voting with joint winners

### 10. Admin Dashboard

- `[x]` Protected admin-only dashboard access
- `[x]` Bilingual operational overview
- `[x]` Search and filter users with safe account summaries
- `[x]` Suspend and reactivate accounts with required reasons and audit history
- `[x]` Manage teams with search, archive/restore safeguards, reasons, and audit history
- `[x]` Manage matches with search, protected cancellation, participant notifications, and audit history
- `[x]` Manage verified venues with exact coordinates, public visibility controls, and audit history
- `[x]` Review reports
- `[x]` Suspend abusive accounts
- `[x]` Manage MIMU township display metadata while preserving immutable PCodes and source attribution
- `[x]` Manage venue data with create, edit, archive, restore, search, and filters
- `[x]` View activity metrics
- `[x]` View completed match metrics
- `[x]` View cancellation metrics
- `[x]` View no-show metrics

## Phase 2

- `[ ]` Smart opponent recommendations
- `[ ]` Smart player recommendations
- `[ ]` Real-time match chat
- `[ ]` Venue-owner accounts
- `[ ]` Court availability
- `[ ]` Online venue reservations
- `[ ]` Deposits
- `[ ]` Digital payments
- `[ ]` Tournaments
- `[ ]` Leagues
- `[ ]` Team rankings
- `[ ]` Player statistics
- `[ ]` Recurring weekly matches
- `[ ]` Push reminders
- `[ ]` SMS reminders
- `[ ]` Messaging-app reminders
- `[ ]` Private invitation-only matches
- `[ ]` PWA installation
- `[ ]` Limited offline support

## Suggested Build Order

1. Accounts and profiles
2. Team management
3. Create match
4. Discover matches
5. Join and confirmation flow
6. Match room
7. Notifications
8. Trust and safety
9. Post-match experience
10. Admin dashboard

## Next Slice

Complete the **Admin Dashboard** data-management slice:

- `[x]` Add team and match moderation controls
- `[x]` Add venue and MIMU township-data management

Next, run an **MVP-wide hardening and release-readiness pass**:

- `[~]` Exercise every core workflow end to end in English and Myanmar (public flows automated; protected role-based matrix documented for credentialed release testing)
- `[x]` Verify responsive layouts and WCAG 2.1 AA accessibility on desktop, tablet, and 320px mobile
- `[x]` Resolve remaining lint warnings and document production operations
