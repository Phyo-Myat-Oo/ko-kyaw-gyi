-- Store the complete publishing details for an open futsal match. Existing
-- matches remain valid while the new fields receive safe defaults.
alter table public.matches
  add column if not exists title text,
  add column if not exists open_player_slots smallint not null default 0,
  add column if not exists open_team_slots smallint not null default 0,
  add column if not exists cost_amount integer,
  add column if not exists cost_unit text not null default 'per_player',
  add column if not exists duration_minutes smallint not null default 90,
  add column if not exists court_type text not null default 'indoor';

alter table public.matches
  drop constraint if exists matches_title_length_check,
  drop constraint if exists matches_open_player_slots_check,
  drop constraint if exists matches_open_team_slots_check,
  drop constraint if exists matches_cost_amount_check,
  drop constraint if exists matches_cost_unit_check,
  drop constraint if exists matches_duration_minutes_check,
  drop constraint if exists matches_court_type_check;

alter table public.matches
  add constraint matches_title_length_check
    check (title is null or char_length(trim(title)) between 2 and 90),
  add constraint matches_open_player_slots_check
    check (open_player_slots between 0 and 20),
  add constraint matches_open_team_slots_check
    check (open_team_slots between 0 and 5),
  add constraint matches_cost_amount_check
    check (cost_amount is null or cost_amount between 0 and 1000000),
  add constraint matches_cost_unit_check
    check (cost_unit in ('per_player', 'per_team', 'free')),
  add constraint matches_duration_minutes_check
    check (duration_minutes between 30 and 240),
  add constraint matches_court_type_check
    check (court_type in ('indoor', 'outdoor'));

create index if not exists matches_discovery_status_starts_at_idx
  on public.matches (status, starts_at);

create index if not exists matches_discovery_location_starts_at_idx
  on public.matches (location_id, starts_at);

create or replace function public.rpc_create_match_v2(
  p_home_team_id uuid,
  p_title text,
  p_venue text,
  p_location_id uuid,
  p_starts_at timestamptz,
  p_format text,
  p_level text,
  p_open_player_slots integer,
  p_open_team_slots integer,
  p_cost_amount integer,
  p_cost_unit text,
  p_duration_minutes integer,
  p_court_type text,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted_match_id uuid;
  selected_township text;
  normalized_title text := trim(p_title);
  normalized_venue text := trim(p_venue);
  normalized_notes text := nullif(trim(p_notes), '');
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  if not public.is_team_manager(p_home_team_id, auth.uid()) then
    raise exception 'not_team_manager';
  end if;

  if normalized_title is null or char_length(normalized_title) < 2 or char_length(normalized_title) > 90 then
    raise exception 'invalid_match_title';
  end if;
  if normalized_venue is null or char_length(normalized_venue) < 2 or char_length(normalized_venue) > 120 then
    raise exception 'invalid_venue';
  end if;
  if p_starts_at <= now() + interval '10 minutes' then
    raise exception 'match_must_start_in_future';
  end if;
  if p_format not in ('5v5', '6v6', '7v7') then
    raise exception 'invalid_match_format';
  end if;
  if p_level not in ('Casual', 'Balanced', 'Competitive') then
    raise exception 'invalid_match_level';
  end if;
  if p_open_player_slots not between 0 and 20 or p_open_team_slots not between 0 and 5 then
    raise exception 'invalid_open_slots';
  end if;
  if p_open_player_slots = 0 and p_open_team_slots = 0 then
    raise exception 'at_least_one_open_slot_required';
  end if;
  if p_cost_amount not between 0 and 1000000 or p_cost_unit not in ('per_player', 'per_team', 'free') then
    raise exception 'invalid_cost';
  end if;
  if p_duration_minutes not between 30 and 240 then
    raise exception 'invalid_duration';
  end if;
  if p_court_type not in ('indoor', 'outdoor') then
    raise exception 'invalid_court_type';
  end if;
  if normalized_notes is not null and char_length(normalized_notes) > 2000 then
    raise exception 'notes_too_long';
  end if;

  select township
  into selected_township
  from public.locations
  where id = p_location_id;

  if not found then
    raise exception 'invalid_location';
  end if;

  insert into public.matches (
    home_team_id,
    created_by_team_id,
    title,
    venue,
    location_id,
    area,
    starts_at,
    format,
    level,
    open_player_slots,
    open_team_slots,
    cost_amount,
    cost_unit,
    duration_minutes,
    court_type,
    notes
  )
  values (
    p_home_team_id,
    p_home_team_id,
    normalized_title,
    normalized_venue,
    p_location_id,
    selected_township,
    p_starts_at,
    p_format,
    p_level,
    p_open_player_slots,
    p_open_team_slots,
    case when p_cost_unit = 'free' then 0 else p_cost_amount end,
    p_cost_unit,
    p_duration_minutes,
    p_court_type,
    normalized_notes
  )
  returning id into inserted_match_id;

  return inserted_match_id;
end;
$$;

revoke execute on function public.rpc_create_match_v2(uuid, text, text, uuid, timestamptz, text, text, integer, integer, integer, text, integer, text, text) from public, anon;
grant execute on function public.rpc_create_match_v2(uuid, text, text, uuid, timestamptz, text, text, integer, integer, integer, text, integer, text, text) to authenticated;
