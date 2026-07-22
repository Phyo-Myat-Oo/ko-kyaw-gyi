-- Admin-managed verified venues and controlled MIMU township metadata.
-- MIMU PCodes remain immutable; all administrative changes are audited.

alter table public.admin_entity_actions
  drop constraint if exists admin_entity_actions_entity_type_check;
alter table public.admin_entity_actions
  add constraint admin_entity_actions_entity_type_check
  check (entity_type in ('team', 'match', 'venue', 'location'));

alter table public.admin_entity_actions
  drop constraint if exists admin_entity_actions_action_check;
alter table public.admin_entity_actions
  add constraint admin_entity_actions_action_check
  check (action in (
    'archive_team', 'restore_team', 'cancel_match',
    'create_venue', 'update_venue', 'archive_venue', 'restore_venue',
    'update_location', 'deactivate_location', 'restore_location'
  ));

alter table public.locations
  add column if not exists is_active boolean not null default true,
  add column if not exists admin_note text;

alter table public.locations
  drop constraint if exists locations_admin_note_length_check;
alter table public.locations
  add constraint locations_admin_note_length_check
  check (admin_note is null or char_length(trim(admin_note)) <= 500);

create index if not exists locations_active_hierarchy_idx
  on public.locations (is_active, region, district, township);

create table if not exists public.venues (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete restrict,
  name text not null check (char_length(trim(name)) between 2 and 120),
  address text not null check (char_length(trim(address)) between 5 and 300),
  latitude numeric not null check (latitude between -90 and 90),
  longitude numeric not null check (longitude between -180 and 180),
  court_type text not null default 'indoor' check (court_type in ('indoor', 'outdoor')),
  contact_phone text check (contact_phone is null or char_length(trim(contact_phone)) between 5 and 30),
  maps_url text check (maps_url is null or (char_length(trim(maps_url)) <= 500 and trim(maps_url) ~* '^https?://')),
  status text not null default 'active' check (status in ('active', 'archived')),
  verified_at timestamptz not null default now(),
  verified_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create unique index if not exists venues_active_location_name_key
  on public.venues (location_id, lower(trim(name))) where status = 'active';
create index if not exists venues_status_name_idx
  on public.venues (status, name);
create index if not exists venues_location_status_idx
  on public.venues (location_id, status);

alter table public.venues enable row level security;
revoke all on table public.venues from public, anon, authenticated;
grant select on table public.venues to anon, authenticated;

drop policy if exists venues_public_active_read on public.venues;
create policy venues_public_active_read on public.venues
  for select to anon, authenticated
  using (status = 'active');

-- Seed the three venues previously hard-coded in the client. The MIMU location
-- is selected by township, so no generated location identifiers are embedded.
insert into public.venues (location_id, name, address, latitude, longitude, court_type)
select location.id, seed.name, seed.address, seed.latitude, seed.longitude, seed.court_type
from (values
  ('Thingangyun', 'Thuwunna Futsal Arena', 'Waizayantar Road, Thingangyun, Yangon', 16.8218::numeric, 96.1866::numeric, 'indoor'),
  ('Hlaing', 'Hlaing Indoor Court', 'Insein Road, Hlaing Township, Yangon', 16.8486::numeric, 96.1325::numeric, 'indoor'),
  ('Sanchaung', 'Sanchaung Sports Hub', 'Baho Road, Sanchaung Township, Yangon', 16.8057::numeric, 96.1378::numeric, 'indoor')
) as seed(township, name, address, latitude, longitude, court_type)
join lateral (
  select candidate.id
  from public.locations as candidate
  where candidate.township = seed.township and candidate.is_active
  order by candidate.region = 'Yangon' desc, candidate.id
  limit 1
) as location on true
where not exists (
  select 1 from public.venues as existing
  where existing.location_id = location.id
    and lower(trim(existing.name)) = lower(trim(seed.name))
    and existing.status = 'active'
);

create or replace function public.enforce_active_location_reference()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.location_id is not null and not exists (
    select 1 from public.locations where id = new.location_id and is_active
  ) then
    raise exception 'inactive_location';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_active_location_reference on public.profiles;
create trigger profiles_active_location_reference
  before insert or update of location_id on public.profiles
  for each row execute function public.enforce_active_location_reference();
drop trigger if exists teams_active_location_reference on public.teams;
create trigger teams_active_location_reference
  before insert or update of location_id on public.teams
  for each row execute function public.enforce_active_location_reference();
drop trigger if exists matches_active_location_reference on public.matches;
create trigger matches_active_location_reference
  before insert or update of location_id on public.matches
  for each row execute function public.enforce_active_location_reference();
drop trigger if exists challenges_active_location_reference on public.team_challenges;
create trigger challenges_active_location_reference
  before insert or update of location_id on public.team_challenges
  for each row execute function public.enforce_active_location_reference();

revoke all on function public.enforce_active_location_reference() from public, anon, authenticated;

create or replace function public.rpc_admin_search_venues(
  p_query text default null,
  p_status text default 'all',
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  viewer_id uuid := auth.uid();
  normalized_query text := nullif(trim(coalesce(p_query, '')), '');
  normalized_status text := lower(trim(coalesce(p_status, 'all')));
  safe_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  safe_offset integer := greatest(coalesce(p_offset, 0), 0);
  result_json jsonb;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_app_admin(viewer_id) then raise exception 'admin_required'; end if;
  if normalized_status not in ('all', 'active', 'archived') then raise exception 'invalid_venue_status_filter'; end if;
  if char_length(coalesce(normalized_query, '')) > 100 then raise exception 'venue_search_too_long'; end if;

  with filtered as materialized (
    select venue.*, location.pcode, location.region, location.district, location.township,
      coalesce(match_stats.total_count, 0) as match_count,
      coalesce(match_stats.upcoming_count, 0) as upcoming_match_count
    from public.venues as venue
    join public.locations as location on location.id = venue.location_id
    left join lateral (
      select count(*)::integer as total_count,
        count(*) filter (where match_record.status in ('open', 'scheduled') and match_record.starts_at >= now())::integer as upcoming_count
      from public.matches as match_record
      where match_record.location_id = venue.location_id
        and lower(trim(match_record.venue)) = lower(trim(venue.name))
    ) as match_stats on true
    where (normalized_status = 'all' or venue.status = normalized_status)
      and (
        normalized_query is null
        or venue.name ilike '%' || normalized_query || '%'
        or venue.address ilike '%' || normalized_query || '%'
        or location.township ilike '%' || normalized_query || '%'
        or location.district ilike '%' || normalized_query || '%'
        or location.region ilike '%' || normalized_query || '%'
        or location.pcode ilike '%' || normalized_query || '%'
      )
  ), page as (
    select * from filtered order by status, name, id limit safe_limit offset safe_offset
  ), items as (
    select page.name, page.id, jsonb_build_object(
      'id', page.id, 'locationId', page.location_id, 'name', page.name,
      'address', page.address, 'latitude', page.latitude, 'longitude', page.longitude,
      'courtType', page.court_type, 'contactPhone', page.contact_phone,
      'mapsUrl', page.maps_url, 'status', page.status,
      'verifiedAt', page.verified_at, 'createdAt', page.created_at,
      'archivedAt', page.archived_at, 'pcode', page.pcode,
      'region', page.region, 'district', page.district, 'township', page.township,
      'matchCount', page.match_count, 'upcomingMatchCount', page.upcoming_match_count
    ) as data from page
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(items.data order by items.name, items.id) from items), '[]'::jsonb),
    'total', (select count(*)::integer from filtered), 'limit', safe_limit, 'offset', safe_offset
  ) into result_json;
  return result_json;
end;
$$;

create or replace function public.rpc_admin_search_locations(
  p_query text default null,
  p_status text default 'all',
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  viewer_id uuid := auth.uid();
  normalized_query text := nullif(trim(coalesce(p_query, '')), '');
  normalized_status text := lower(trim(coalesce(p_status, 'all')));
  safe_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  safe_offset integer := greatest(coalesce(p_offset, 0), 0);
  result_json jsonb;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_app_admin(viewer_id) then raise exception 'admin_required'; end if;
  if normalized_status not in ('all', 'active', 'inactive') then raise exception 'invalid_location_status_filter'; end if;
  if char_length(coalesce(normalized_query, '')) > 100 then raise exception 'location_search_too_long'; end if;

  with filtered as materialized (
    select location.*,
      (select count(*)::integer from public.profiles where location_id = location.id) as profile_count,
      (select count(*)::integer from public.teams where location_id = location.id) as team_count,
      (select count(*)::integer from public.matches where location_id = location.id) as match_count,
      (select count(*)::integer from public.team_challenges where location_id = location.id) as challenge_count,
      (select count(*)::integer from public.venues where location_id = location.id and status = 'active') as active_venue_count
    from public.locations as location
    where (normalized_status = 'all' or (normalized_status = 'active' and location.is_active) or (normalized_status = 'inactive' and not location.is_active))
      and (
        normalized_query is null
        or location.pcode ilike '%' || normalized_query || '%'
        or location.region ilike '%' || normalized_query || '%'
        or location.district ilike '%' || normalized_query || '%'
        or location.township ilike '%' || normalized_query || '%'
      )
  ), page as (
    select * from filtered order by region, district, township, pcode limit safe_limit offset safe_offset
  ), items as (
    select page.region, page.district, page.township, page.pcode, jsonb_build_object(
      'id', page.id, 'pcode', page.pcode, 'country', page.country,
      'region', page.region, 'district', page.district, 'township', page.township,
      'latitude', page.latitude, 'longitude', page.longitude,
      'sourceName', page.source_name, 'sourceDataset', page.source_dataset,
      'sourceUrl', page.source_url, 'isActive', page.is_active,
      'adminNote', page.admin_note, 'updatedAt', page.updated_at,
      'profileCount', page.profile_count, 'teamCount', page.team_count,
      'matchCount', page.match_count, 'challengeCount', page.challenge_count,
      'activeVenueCount', page.active_venue_count
    ) as data from page
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(items.data order by items.region, items.district, items.township, items.pcode) from items), '[]'::jsonb),
    'total', (select count(*)::integer from filtered), 'limit', safe_limit, 'offset', safe_offset
  ) into result_json;
  return result_json;
end;
$$;

create or replace function public.rpc_admin_upsert_venue(
  p_venue_id uuid,
  p_location_id uuid,
  p_name text,
  p_address text,
  p_latitude numeric,
  p_longitude numeric,
  p_court_type text,
  p_contact_phone text,
  p_maps_url text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  viewer_id uuid := auth.uid();
  normalized_name text := trim(coalesce(p_name, ''));
  normalized_address text := trim(coalesce(p_address, ''));
  normalized_court text := lower(trim(coalesce(p_court_type, '')));
  normalized_phone text := nullif(trim(coalesce(p_contact_phone, '')), '');
  normalized_maps text := nullif(trim(coalesce(p_maps_url, '')), '');
  normalized_reason text := trim(coalesce(p_reason, ''));
  venue_record public.venues%rowtype;
  saved_record public.venues%rowtype;
  action_name text;
  previous_snapshot jsonb;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_app_admin(viewer_id) then raise exception 'admin_required'; end if;
  if char_length(normalized_reason) not between 10 and 1000 then raise exception 'moderation_reason_length'; end if;
  if char_length(normalized_name) not between 2 and 120 then raise exception 'invalid_venue_name'; end if;
  if char_length(normalized_address) not between 5 and 300 then raise exception 'invalid_venue_address'; end if;
  if p_latitude is null or p_latitude not between -90 and 90 or p_longitude is null or p_longitude not between -180 and 180 then raise exception 'invalid_coordinates'; end if;
  if normalized_court not in ('indoor', 'outdoor') then raise exception 'invalid_court_type'; end if;
  if normalized_phone is not null and char_length(normalized_phone) not between 5 and 30 then raise exception 'invalid_contact_phone'; end if;
  if normalized_maps is not null and (char_length(normalized_maps) > 500 or normalized_maps !~* '^https?://') then raise exception 'invalid_maps_url'; end if;
  if not exists (select 1 from public.locations where id = p_location_id and is_active) then raise exception 'inactive_location'; end if;

  if p_venue_id is null then
    if exists (select 1 from public.venues where location_id = p_location_id and lower(trim(name)) = lower(normalized_name) and status = 'active') then raise exception 'duplicate_active_venue'; end if;
    insert into public.venues (location_id, name, address, latitude, longitude, court_type, contact_phone, maps_url, verified_by)
    values (p_location_id, normalized_name, normalized_address, p_latitude, p_longitude, normalized_court, normalized_phone, normalized_maps, viewer_id)
    returning * into saved_record;
    action_name := 'create_venue';
    previous_snapshot := '{}'::jsonb;
  else
    select * into venue_record from public.venues where id = p_venue_id for update;
    if not found then raise exception 'venue_not_found'; end if;
    if venue_record.status = 'active' and exists (
      select 1 from public.venues where id <> p_venue_id and location_id = p_location_id
        and lower(trim(name)) = lower(normalized_name) and status = 'active'
    ) then raise exception 'duplicate_active_venue'; end if;
    previous_snapshot := jsonb_build_object(
      'locationId', venue_record.location_id, 'name', venue_record.name,
      'address', venue_record.address, 'latitude', venue_record.latitude,
      'longitude', venue_record.longitude, 'courtType', venue_record.court_type,
      'contactPhone', venue_record.contact_phone, 'mapsUrl', venue_record.maps_url
    );
    update public.venues set location_id = p_location_id, name = normalized_name,
      address = normalized_address, latitude = p_latitude, longitude = p_longitude,
      court_type = normalized_court, contact_phone = normalized_phone,
      maps_url = normalized_maps, verified_at = now(), verified_by = viewer_id,
      updated_at = now()
    where id = p_venue_id returning * into saved_record;
    action_name := 'update_venue';
  end if;

  insert into public.admin_entity_actions (entity_type, entity_id, moderator_id, action, reason, previous_status, next_status, metadata)
  values ('venue', saved_record.id, viewer_id, action_name, normalized_reason,
    case when action_name = 'create_venue' then 'missing' else saved_record.status end,
    saved_record.status,
    jsonb_build_object('before', previous_snapshot, 'after', jsonb_build_object(
      'locationId', saved_record.location_id, 'name', saved_record.name,
      'address', saved_record.address, 'latitude', saved_record.latitude,
      'longitude', saved_record.longitude, 'courtType', saved_record.court_type,
      'contactPhone', saved_record.contact_phone, 'mapsUrl', saved_record.maps_url
    )));

  return jsonb_build_object('venueId', saved_record.id, 'status', saved_record.status, 'action', action_name);
end;
$$;

create or replace function public.rpc_admin_set_venue_status(p_venue_id uuid, p_action text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  viewer_id uuid := auth.uid();
  normalized_action text := lower(trim(coalesce(p_action, '')));
  normalized_reason text := trim(coalesce(p_reason, ''));
  venue_record public.venues%rowtype;
  next_status text;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_app_admin(viewer_id) then raise exception 'admin_required'; end if;
  if normalized_action not in ('archive', 'restore') then raise exception 'invalid_venue_action'; end if;
  if char_length(normalized_reason) not between 10 and 1000 then raise exception 'moderation_reason_length'; end if;
  select * into venue_record from public.venues where id = p_venue_id for update;
  if not found then raise exception 'venue_not_found'; end if;
  next_status := case when normalized_action = 'archive' then 'archived' else 'active' end;
  if venue_record.status = next_status then raise exception 'venue_status_unchanged'; end if;
  if normalized_action = 'restore' then
    if not exists (select 1 from public.locations where id = venue_record.location_id and is_active) then raise exception 'inactive_location'; end if;
    if exists (select 1 from public.venues where id <> p_venue_id and location_id = venue_record.location_id and lower(trim(name)) = lower(trim(venue_record.name)) and status = 'active') then raise exception 'duplicate_active_venue'; end if;
  end if;
  update public.venues set status = next_status, archived_at = case when next_status = 'archived' then now() else null end, updated_at = now()
  where id = p_venue_id;
  insert into public.admin_entity_actions (entity_type, entity_id, moderator_id, action, reason, previous_status, next_status, metadata)
  values ('venue', p_venue_id, viewer_id, case when normalized_action = 'archive' then 'archive_venue' else 'restore_venue' end,
    normalized_reason, venue_record.status, next_status, jsonb_build_object('venueName', venue_record.name, 'locationId', venue_record.location_id));
  return jsonb_build_object('venueId', p_venue_id, 'status', next_status, 'action', normalized_action);
end;
$$;

create or replace function public.rpc_admin_update_location(
  p_location_id uuid,
  p_region text,
  p_district text,
  p_township text,
  p_latitude numeric,
  p_longitude numeric,
  p_admin_note text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  viewer_id uuid := auth.uid();
  normalized_region text := trim(coalesce(p_region, ''));
  normalized_district text := trim(coalesce(p_district, ''));
  normalized_township text := trim(coalesce(p_township, ''));
  normalized_note text := nullif(trim(coalesce(p_admin_note, '')), '');
  normalized_reason text := trim(coalesce(p_reason, ''));
  location_record public.locations%rowtype;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_app_admin(viewer_id) then raise exception 'admin_required'; end if;
  if char_length(normalized_reason) not between 10 and 1000 then raise exception 'moderation_reason_length'; end if;
  if char_length(normalized_region) not between 2 and 100 or char_length(normalized_district) not between 2 and 100 or char_length(normalized_township) not between 2 and 100 then raise exception 'invalid_location_name'; end if;
  if p_latitude is null or p_latitude not between -90 and 90 or p_longitude is null or p_longitude not between -180 and 180 then raise exception 'invalid_coordinates'; end if;
  if normalized_note is not null and char_length(normalized_note) > 500 then raise exception 'admin_note_too_long'; end if;
  select * into location_record from public.locations where id = p_location_id for update;
  if not found then raise exception 'location_not_found'; end if;
  update public.locations set region = normalized_region, district = normalized_district,
    township = normalized_township, latitude = p_latitude, longitude = p_longitude,
    admin_note = normalized_note, updated_at = now()
  where id = p_location_id;
  insert into public.admin_entity_actions (entity_type, entity_id, moderator_id, action, reason, previous_status, next_status, metadata)
  values ('location', p_location_id, viewer_id, 'update_location', normalized_reason,
    case when location_record.is_active then 'active' else 'inactive' end,
    case when location_record.is_active then 'active' else 'inactive' end,
    jsonb_build_object(
      'pcode', location_record.pcode,
      'before', jsonb_build_object('region', location_record.region, 'district', location_record.district, 'township', location_record.township, 'latitude', location_record.latitude, 'longitude', location_record.longitude, 'adminNote', location_record.admin_note),
      'after', jsonb_build_object('region', normalized_region, 'district', normalized_district, 'township', normalized_township, 'latitude', p_latitude, 'longitude', p_longitude, 'adminNote', normalized_note)
    ));
  return jsonb_build_object('locationId', p_location_id, 'pcode', location_record.pcode, 'status', case when location_record.is_active then 'active' else 'inactive' end);
end;
$$;

create or replace function public.rpc_admin_set_location_status(p_location_id uuid, p_action text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  viewer_id uuid := auth.uid();
  normalized_action text := lower(trim(coalesce(p_action, '')));
  normalized_reason text := trim(coalesce(p_reason, ''));
  location_record public.locations%rowtype;
  dependency_count integer;
  next_active boolean;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_app_admin(viewer_id) then raise exception 'admin_required'; end if;
  if normalized_action not in ('deactivate', 'restore') then raise exception 'invalid_location_action'; end if;
  if char_length(normalized_reason) not between 10 and 1000 then raise exception 'moderation_reason_length'; end if;
  select * into location_record from public.locations where id = p_location_id for update;
  if not found then raise exception 'location_not_found'; end if;
  next_active := normalized_action = 'restore';
  if location_record.is_active = next_active then raise exception 'location_status_unchanged'; end if;
  if normalized_action = 'deactivate' then
    select
      (select count(*) from public.profiles where location_id = p_location_id) +
      (select count(*) from public.teams where location_id = p_location_id) +
      (select count(*) from public.matches where location_id = p_location_id) +
      (select count(*) from public.team_challenges where location_id = p_location_id) +
      (select count(*) from public.venues where location_id = p_location_id and status = 'active')
    into dependency_count;
    if dependency_count > 0 then raise exception 'location_has_dependencies'; end if;
  end if;
  update public.locations set is_active = next_active, updated_at = now() where id = p_location_id;
  insert into public.admin_entity_actions (entity_type, entity_id, moderator_id, action, reason, previous_status, next_status, metadata)
  values ('location', p_location_id, viewer_id,
    case when normalized_action = 'deactivate' then 'deactivate_location' else 'restore_location' end,
    normalized_reason,
    case when location_record.is_active then 'active' else 'inactive' end,
    case when next_active then 'active' else 'inactive' end,
    jsonb_build_object('pcode', location_record.pcode, 'region', location_record.region, 'district', location_record.district, 'township', location_record.township));
  return jsonb_build_object('locationId', p_location_id, 'pcode', location_record.pcode, 'status', case when next_active then 'active' else 'inactive' end);
end;
$$;

create or replace function public.rpc_admin_get_entity_history(p_entity_type text, p_entity_id uuid, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  viewer_id uuid := auth.uid();
  normalized_type text := lower(trim(coalesce(p_entity_type, '')));
  result_json jsonb;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_app_admin(viewer_id) then raise exception 'admin_required'; end if;
  if normalized_type not in ('team', 'match', 'venue', 'location') or p_entity_id is null then raise exception 'invalid_entity'; end if;
  select coalesce(jsonb_agg(item.data order by item.created_at desc), '[]'::jsonb) into result_json
  from (
    select action_record.created_at, jsonb_build_object(
      'id', action_record.id, 'action', action_record.action,
      'reason', action_record.reason, 'previousStatus', action_record.previous_status,
      'nextStatus', action_record.next_status, 'metadata', action_record.metadata,
      'createdAt', action_record.created_at,
      'moderatorName', coalesce(nullif(trim(moderator.display_name), ''), 'Administrator')
    ) as data
    from public.admin_entity_actions as action_record
    left join public.profiles as moderator on moderator.id = action_record.moderator_id
    where action_record.entity_type = normalized_type and action_record.entity_id = p_entity_id
    order by action_record.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
  ) as item;
  return result_json;
end;
$$;

revoke all on function public.rpc_admin_search_venues(text, text, integer, integer) from public, anon;
revoke all on function public.rpc_admin_search_locations(text, text, integer, integer) from public, anon;
revoke all on function public.rpc_admin_upsert_venue(uuid, uuid, text, text, numeric, numeric, text, text, text, text) from public, anon;
revoke all on function public.rpc_admin_set_venue_status(uuid, text, text) from public, anon;
revoke all on function public.rpc_admin_update_location(uuid, text, text, text, numeric, numeric, text, text) from public, anon;
revoke all on function public.rpc_admin_set_location_status(uuid, text, text) from public, anon;

grant execute on function public.rpc_admin_search_venues(text, text, integer, integer) to authenticated;
grant execute on function public.rpc_admin_search_locations(text, text, integer, integer) to authenticated;
grant execute on function public.rpc_admin_upsert_venue(uuid, uuid, text, text, numeric, numeric, text, text, text, text) to authenticated;
grant execute on function public.rpc_admin_set_venue_status(uuid, text, text) to authenticated;
grant execute on function public.rpc_admin_update_location(uuid, text, text, text, numeric, numeric, text, text) to authenticated;
grant execute on function public.rpc_admin_set_location_status(uuid, text, text) to authenticated;
