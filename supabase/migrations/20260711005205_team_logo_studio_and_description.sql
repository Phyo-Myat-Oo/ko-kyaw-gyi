alter table public.teams
  add column if not exists description text;

alter table public.teams
  drop constraint if exists teams_description_length_check;

alter table public.teams
  add constraint teams_description_length_check
  check (description is null or char_length(trim(description)) <= 400);

create or replace function public.rpc_create_team_v3(
  p_name text,
  p_location_id uuid,
  p_skill_level text,
  p_looking_for_players boolean default false,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted_team_id uuid;
  selected_city text;
  normalized_name text := trim(p_name);
  normalized_description text := nullif(trim(p_description), '');
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if normalized_name is null or char_length(normalized_name) < 2 then
    raise exception 'team_name_too_short';
  end if;
  if p_skill_level not in ('Beginner', 'Intermediate', 'Competitive') then
    raise exception 'invalid_skill_level';
  end if;
  if normalized_description is not null and char_length(normalized_description) > 400 then
    raise exception 'team_description_too_long';
  end if;
  if not exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'profile_required';
  end if;

  select township
  into selected_city
  from public.locations
  where id = p_location_id;

  if not found then
    raise exception 'invalid_location';
  end if;

  insert into public.teams (
    team_code,
    name,
    captain_id,
    city,
    location_id,
    skill_level,
    looking_for_players,
    description
  )
  values (
    public.generate_team_code(),
    normalized_name,
    auth.uid(),
    selected_city,
    p_location_id,
    p_skill_level,
    coalesce(p_looking_for_players, false),
    normalized_description
  )
  returning id into inserted_team_id;

  insert into public.team_members (team_id, user_id, role, status)
  values (inserted_team_id, auth.uid(), 'captain', 'active');

  update public.profiles
  set default_team_id = inserted_team_id
  where id = auth.uid() and default_team_id is null;

  return inserted_team_id;
end;
$$;

create or replace function public.rpc_update_team_v2(
  p_team_id uuid,
  p_name text,
  p_location_id uuid,
  p_skill_level text,
  p_looking_for_players boolean,
  p_logo_path text default null,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  selected_city text;
  normalized_name text := trim(p_name);
  normalized_logo_path text := nullif(trim(p_logo_path), '');
  normalized_description text := nullif(trim(p_description), '');
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_team_manager(p_team_id, auth.uid()) then
    raise exception 'not_team_manager';
  end if;
  if normalized_name is null or char_length(normalized_name) < 2 then
    raise exception 'team_name_too_short';
  end if;
  if p_skill_level not in ('Beginner', 'Intermediate', 'Competitive') then
    raise exception 'invalid_skill_level';
  end if;
  if normalized_description is not null and char_length(normalized_description) > 400 then
    raise exception 'team_description_too_long';
  end if;
  if normalized_logo_path is not null
    and normalized_logo_path not like p_team_id::text || '/%' then
    raise exception 'invalid_logo_path';
  end if;

  select township
  into selected_city
  from public.locations
  where id = p_location_id;

  if not found then
    raise exception 'invalid_location';
  end if;

  update public.teams
  set
    name = normalized_name,
    city = selected_city,
    location_id = p_location_id,
    skill_level = p_skill_level,
    looking_for_players = coalesce(p_looking_for_players, false),
    logo_path = normalized_logo_path,
    description = normalized_description,
    last_active_at = now()
  where id = p_team_id;

  return p_team_id;
end;
$$;

revoke execute on function public.rpc_create_team_v3(text, uuid, text, boolean, text) from public, anon;
revoke execute on function public.rpc_update_team_v2(uuid, text, uuid, text, boolean, text, text) from public, anon;

grant execute on function public.rpc_create_team_v3(text, uuid, text, boolean, text) to authenticated;
grant execute on function public.rpc_update_team_v2(uuid, text, uuid, text, boolean, text, text) to authenticated;
