-- Rebuild the shared MVP test fixture without changing schema, auth users,
-- profiles, teams, rosters, uploaded media, or MIMU location metadata.
--
-- Run deliberately against the linked test database:
--   npx supabase db query --linked --file supabase/scripts/reset_initial_test_data.sql

begin;

set local lock_timeout = '10s';
set local statement_timeout = '60s';

-- Clear activity in dependency order. Match-owned records are removed by the
-- match foreign-key cascades; the explicit deletes cover non-match activity.
delete from public.moderation_actions;
delete from public.user_reports;
delete from public.user_blocks;
delete from public.user_moderation_states;
delete from public.notifications;
delete from public.team_challenge_events;
delete from public.team_challenges;
delete from public.captain_transfer_requests;
delete from public.join_requests;
delete from public.matches;

do $$
declare
  phyo_team_id uuid;
  mmdt_team_id uuid;
  su_taung_team_id uuid;
  phyo_captain_id uuid;
  mmdt_captain_id uuid;
  thingangyun_id uuid;
  hlaing_id uuid;
  sanchaung_id uuid;
  tamwe_id uuid;
  south_okkalapa_id uuid;
  mayangone_id uuid;
  yankin_id uuid;
begin
  select id, captain_id into phyo_team_id, phyo_captain_id
  from public.teams where team_code = 'TT-8815' and status = 'active';

  select id, captain_id into mmdt_team_id, mmdt_captain_id
  from public.teams where team_code = 'KKG-D4D8A18D' and status = 'active';

  select id into su_taung_team_id
  from public.teams where team_code = 'KKG-85C4AD3F' and status = 'active';

  select id into thingangyun_id from public.locations where region = 'Yangon' and township = 'Thingangyun' limit 1;
  select id into hlaing_id from public.locations where region = 'Yangon' and township = 'Hlaing' limit 1;
  select id into sanchaung_id from public.locations where region = 'Yangon' and township = 'Sanchaung' limit 1;
  select id into tamwe_id from public.locations where region = 'Yangon' and township = 'Tamwe' limit 1;
  select id into south_okkalapa_id from public.locations where region = 'Yangon' and township = 'South Okkalapa' limit 1;
  select id into mayangone_id from public.locations where region = 'Yangon' and township = 'Mayangone' limit 1;
  select id into yankin_id from public.locations where region = 'Yangon' and township = 'Yankin' limit 1;

  if phyo_team_id is null or mmdt_team_id is null or su_taung_team_id is null then
    raise exception 'reset_fixture_requires_the_three_existing_test_teams';
  end if;

  if thingangyun_id is null or hlaing_id is null or sanchaung_id is null
    or tamwe_id is null or south_okkalapa_id is null or mayangone_id is null or yankin_id is null then
    raise exception 'reset_fixture_requires_yangon_mimu_locations';
  end if;

  insert into public.matches (
    id, home_team_id, away_team_id, created_by_team_id, accepted_by_team_id,
    status, venue, starts_at, notes, location_id, area, format, level, title,
    open_player_slots, open_team_slots, cost_amount, cost_unit,
    duration_minutes, court_type, visibility
  ) values
    (
      '10000000-0000-4000-8000-000000000001', phyo_team_id, null, phyo_team_id, null,
      'open', 'Thuwunna Futsal Arena', now() + interval '3 hours',
      'Friendly open game. Arrive 15 minutes early.', thingangyun_id, 'Thingangyun',
      '5v5', 'Balanced', 'Thuwunna Open Five', 2, 0, 8000, 'per_player', 90, 'indoor', 'public'
    ),
    (
      '10000000-0000-4000-8000-000000000002', mmdt_team_id, null, mmdt_team_id, null,
      'open', 'Hlaing Indoor Court', now() + interval '27 hours',
      'Opponent team needed. Standard futsal rules.', hlaing_id, 'Hlaing',
      '5v5', 'Competitive', 'Hlaing Challengers', 0, 1, 35000, 'per_team', 60, 'indoor', 'public'
    ),
    (
      '10000000-0000-4000-8000-000000000003', su_taung_team_id, null, su_taung_team_id, null,
      'open', 'Sanchaung Sports Hub', now() + interval '2 days 5 hours',
      'Beginner-friendly game. Goalkeeper especially welcome.', sanchaung_id, 'Sanchaung',
      '5v5', 'Casual', 'Weekend Kickabout', 3, 0, 7000, 'per_player', 90, 'indoor', 'public'
    ),
    (
      '10000000-0000-4000-8000-000000000004', phyo_team_id, null, phyo_team_id, null,
      'open', 'Tamwe Futsal Center', now() + interval '3 days 4 hours',
      'Competitive six-a-side challenge.', tamwe_id, 'Tamwe',
      '6v6', 'Competitive', 'Tamwe After Work', 0, 1, 45000, 'per_team', 75, 'indoor', 'public'
    ),
    (
      '10000000-0000-4000-8000-000000000005', mmdt_team_id, null, mmdt_team_id, null,
      'open', 'South Okkalapa Arena', now() + interval '4 days 6 hours',
      'Balanced outdoor game with rolling substitutions.', south_okkalapa_id, 'South Okkalapa',
      '7v7', 'Balanced', 'South Okkalapa Social', 4, 0, 5000, 'per_player', 90, 'outdoor', 'public'
    ),
    (
      '10000000-0000-4000-8000-000000000006', su_taung_team_id, null, su_taung_team_id, null,
      'open', 'Mayangone Community Court', now() + interval '5 days 3 hours',
      'Free community game. Bring a dark and a light shirt.', mayangone_id, 'Mayangone',
      '5v5', 'Casual', 'Mayangone Community Five', 5, 0, 0, 'free', 60, 'outdoor', 'public'
    ),
    (
      '10000000-0000-4000-8000-000000000007', phyo_team_id, su_taung_team_id, phyo_team_id, su_taung_team_id,
      'scheduled', 'Yankin Indoor Futsal', now() + interval '6 days 5 hours',
      'Private accepted team fixture.', yankin_id, 'Yankin',
      '5v5', 'Balanced', 'Yankin Team Derby', 0, 0, 40000, 'per_team', 75, 'indoor', 'teams'
    ),
    (
      '10000000-0000-4000-8000-000000000008', phyo_team_id, mmdt_team_id, phyo_team_id, mmdt_team_id,
      'scheduled', 'Thuwunna Futsal Arena', now() - interval '3 hours',
      'Ended fixture reserved for score, attendance, rating, and history testing.', thingangyun_id, 'Thingangyun',
      '5v5', 'Balanced', 'Post-Match Test Fixture', 0, 0, 30000, 'per_team', 60, 'indoor', 'teams'
    );

  -- Prepare attendance rows for the ended fixture without pre-filling results.
  perform public._ensure_match_attendance('10000000-0000-4000-8000-000000000008'::uuid);
end
$$;

commit;
