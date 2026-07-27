-- Add an idempotent presentation fixture without deleting or modifying any
-- user-created teams, matches, notifications, reports, or archived records.
-- Only rows with the fixed 90/91/92-prefixed demo UUIDs are inserted/updated.
--
-- Run against the linked presentation database:
--   npx supabase db query --linked --file supabase/scripts/add_presentation_demo_data.sql

begin;

set local lock_timeout = '10s';
set local statement_timeout = '60s';

do $$
declare
  demo_captain_1 uuid;
  demo_captain_2 uuid;
  demo_captain_3 uuid;
  thingangyun_id uuid;
  hlaing_id uuid;
  sanchaung_id uuid;
  tamwe_id uuid;
  south_okkalapa_id uuid;
  mayangone_id uuid;
begin
  select id into demo_captain_1 from public.profiles order by created_at, id limit 1;
  select id into demo_captain_2 from public.profiles order by created_at, id offset 1 limit 1;
  select id into demo_captain_3 from public.profiles order by created_at, id offset 2 limit 1;

  if demo_captain_1 is null or demo_captain_2 is null or demo_captain_3 is null then
    raise exception 'presentation_fixture_requires_three_existing_profiles';
  end if;

  select id into thingangyun_id from public.locations where region = 'Yangon' and township = 'Thingangyun' limit 1;
  select id into hlaing_id from public.locations where region = 'Yangon' and township = 'Hlaing' limit 1;
  select id into sanchaung_id from public.locations where region = 'Yangon' and township = 'Sanchaung' limit 1;
  select id into tamwe_id from public.locations where region = 'Yangon' and township = 'Tamwe' limit 1;
  select id into south_okkalapa_id from public.locations where region = 'Yangon' and township = 'South Okkalapa' limit 1;
  select id into mayangone_id from public.locations where region = 'Yangon' and township = 'Mayangone' limit 1;

  if thingangyun_id is null or hlaing_id is null or sanchaung_id is null
     or tamwe_id is null or south_okkalapa_id is null or mayangone_id is null then
    raise exception 'presentation_fixture_requires_yangon_mimu_locations';
  end if;

  insert into public.teams (
    id, team_code, name, captain_id, status, city, location_id,
    skill_level, looking_for_players, description, vibe,
    needed_positions, last_active_at, archived_at
  ) values
    (
      '90000000-0000-4000-8000-000000000001', 'DEMO-YGN-01', 'Yangon Strikers',
      demo_captain_1, 'active', 'Yangon', thingangyun_id, 'Intermediate', true,
      'Friendly five-a-side team welcoming reliable local players.', 'Balanced',
      array['Goalkeeper', 'Defender'], now(), null
    ),
    (
      '90000000-0000-4000-8000-000000000002', 'DEMO-YGN-02', 'Golden Lions FC',
      demo_captain_2, 'active', 'Yangon', hlaing_id, 'Competitive', false,
      'Competitive futsal team looking for organized weekly opponents.', 'Competitive',
      array['Universal'], now(), null
    ),
    (
      '90000000-0000-4000-8000-000000000003', 'DEMO-YGN-03', 'Community United',
      demo_captain_3, 'active', 'Yangon', sanchaung_id, 'Beginner', true,
      'Beginner-friendly community team focused on fun and fair play.', 'Casual',
      array['Goalkeeper', 'Universal'], now(), null
    )
  on conflict (id) do update set
    name = excluded.name,
    captain_id = excluded.captain_id,
    status = 'active',
    city = excluded.city,
    location_id = excluded.location_id,
    skill_level = excluded.skill_level,
    looking_for_players = excluded.looking_for_players,
    description = excluded.description,
    vibe = excluded.vibe,
    needed_positions = excluded.needed_positions,
    last_active_at = now(),
    archived_at = null;

  insert into public.team_members (team_id, user_id, role, status, joined_at, removed_at)
  values
    ('90000000-0000-4000-8000-000000000001', demo_captain_1, 'captain', 'active', now(), null),
    ('90000000-0000-4000-8000-000000000002', demo_captain_2, 'captain', 'active', now(), null),
    ('90000000-0000-4000-8000-000000000003', demo_captain_3, 'captain', 'active', now(), null)
  on conflict (team_id, user_id) do update set
    role = excluded.role,
    status = 'active',
    removed_at = null;

  insert into public.venues (
    id, location_id, name, name_mm, address, address_mm,
    latitude, longitude, court_type, status, archived_at
  ) values
    (
      '92000000-0000-4000-8000-000000000001', hlaing_id,
      'Hlaing Indoor Court', 'လှိုင် မိုးလုံလေလုံကွင်း',
      'Insein Road, Hlaing Township, Yangon', 'အင်းစိန်လမ်း၊ လှိုင်မြို့နယ်၊ ရန်ကုန်',
      16.8520, 96.1300, 'indoor', 'active', null
    ),
    (
      '92000000-0000-4000-8000-000000000002', sanchaung_id,
      'Sanchaung Sports Hub', 'စမ်းချောင်း အားကစားကွင်း',
      'Baho Road, Sanchaung Township, Yangon', 'ဗဟိုလမ်း၊ စမ်းချောင်းမြို့နယ်၊ ရန်ကုန်',
      16.8064, 96.1347, 'indoor', 'active', null
    ),
    (
      '92000000-0000-4000-8000-000000000003', tamwe_id,
      'Tamwe Futsal Center', 'တာမွေ ဖူဆယ်စင်တာ',
      'East Race Course Road, Tamwe, Yangon', 'အရှေ့မြင်းပြိုင်ကွင်းလမ်း၊ တာမွေ၊ ရန်ကုန်',
      16.8100, 96.1720, 'indoor', 'active', null
    ),
    (
      '92000000-0000-4000-8000-000000000004', south_okkalapa_id,
      'South Okkalapa Arena', 'တောင်ဥက္ကလာပ အားကစားကွင်း',
      'Waizayantar Road, South Okkalapa, Yangon', 'ဝေဇယန္တာလမ်း၊ တောင်ဥက္ကလာပ၊ ရန်ကုန်',
      16.8475, 96.1950, 'outdoor', 'active', null
    ),
    (
      '92000000-0000-4000-8000-000000000005', mayangone_id,
      'Mayangone Community Court', 'မရမ်းကုန်း ရပ်ကွက်ကွင်း',
      'Kabar Aye Pagoda Road, Mayangone, Yangon', 'ကမ္ဘာအေးဘုရားလမ်း၊ မရမ်းကုန်း၊ ရန်ကုန်',
      16.8670, 96.1300, 'outdoor', 'active', null
    )
  on conflict (id) do update set
    location_id = excluded.location_id,
    name = excluded.name,
    name_mm = excluded.name_mm,
    address = excluded.address,
    address_mm = excluded.address_mm,
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    court_type = excluded.court_type,
    status = 'active',
    archived_at = null,
    updated_at = now();

  insert into public.matches (
    id, home_team_id, away_team_id, created_by_team_id, accepted_by_team_id,
    status, venue, starts_at, notes, location_id, area, format, level, title,
    open_player_slots, open_team_slots, cost_amount, cost_unit,
    duration_minutes, court_type, visibility, is_demo, updated_at
  ) values
    (
      '91000000-0000-4000-8000-000000000001',
      '90000000-0000-4000-8000-000000000001', null,
      '90000000-0000-4000-8000-000000000001', null,
      'open', 'Thuwunna Futsal Arena', now() + interval '3 hours',
      'Friendly open game. Please arrive 15 minutes early.', thingangyun_id, 'Thingangyun',
      '5v5', 'Balanced', 'Friday Night Five', 2, 0, 8000, 'per_player', 90, 'indoor', 'public', true, now()
    ),
    (
      '91000000-0000-4000-8000-000000000002',
      '90000000-0000-4000-8000-000000000002', null,
      '90000000-0000-4000-8000-000000000002', null,
      'open', 'Hlaing Indoor Court', now() + interval '1 day 3 hours',
      'Opponent team needed. Standard futsal rules.', hlaing_id, 'Hlaing',
      '5v5', 'Competitive', 'Hlaing Challengers', 0, 1, 35000, 'per_team', 60, 'indoor', 'public', true, now()
    ),
    (
      '91000000-0000-4000-8000-000000000003',
      '90000000-0000-4000-8000-000000000003', null,
      '90000000-0000-4000-8000-000000000003', null,
      'open', 'Sanchaung Sports Hub', now() + interval '2 days 5 hours',
      'Beginner-friendly game. Goalkeeper especially welcome.', sanchaung_id, 'Sanchaung',
      '5v5', 'Casual', 'Weekend Kickabout', 3, 0, 7000, 'per_player', 90, 'indoor', 'public', true, now()
    ),
    (
      '91000000-0000-4000-8000-000000000004',
      '90000000-0000-4000-8000-000000000001', null,
      '90000000-0000-4000-8000-000000000001', null,
      'open', 'Tamwe Futsal Center', now() + interval '3 days 4 hours',
      'Six-a-side after-work challenge.', tamwe_id, 'Tamwe',
      '6v6', 'Competitive', 'Tamwe After Work', 0, 1, 45000, 'per_team', 75, 'indoor', 'public', true, now()
    ),
    (
      '91000000-0000-4000-8000-000000000005',
      '90000000-0000-4000-8000-000000000002', null,
      '90000000-0000-4000-8000-000000000002', null,
      'open', 'South Okkalapa Arena', now() + interval '4 days 6 hours',
      'Balanced outdoor match with rolling substitutions.', south_okkalapa_id, 'South Okkalapa',
      '7v7', 'Balanced', 'South Okkalapa Social', 4, 0, 5000, 'per_player', 90, 'outdoor', 'public', true, now()
    ),
    (
      '91000000-0000-4000-8000-000000000006',
      '90000000-0000-4000-8000-000000000003', null,
      '90000000-0000-4000-8000-000000000003', null,
      'open', 'Mayangone Community Court', now() + interval '5 days 3 hours',
      'Free community game. Bring a dark and a light shirt.', mayangone_id, 'Mayangone',
      '5v5', 'Casual', 'Mayangone Community Five', 5, 0, 0, 'free', 60, 'outdoor', 'public', true, now()
    )
  on conflict (id) do update set
    home_team_id = excluded.home_team_id,
    away_team_id = excluded.away_team_id,
    created_by_team_id = excluded.created_by_team_id,
    accepted_by_team_id = excluded.accepted_by_team_id,
    status = excluded.status,
    venue = excluded.venue,
    starts_at = excluded.starts_at,
    notes = excluded.notes,
    location_id = excluded.location_id,
    area = excluded.area,
    format = excluded.format,
    level = excluded.level,
    title = excluded.title,
    open_player_slots = excluded.open_player_slots,
    open_team_slots = excluded.open_team_slots,
    cost_amount = excluded.cost_amount,
    cost_unit = excluded.cost_unit,
    duration_minutes = excluded.duration_minutes,
    court_type = excluded.court_type,
    visibility = excluded.visibility,
    is_demo = true,
    updated_at = now();
end
$$;

commit;
