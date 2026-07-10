-- A player may captain more than one active team. The per-team unique index
-- still guarantees that every team has only one active captain.
drop trigger if exists team_members_enforce_captain_limits on public.team_members;
drop function if exists public.enforce_captain_limits();

create or replace function public.is_team_manager(
  target_team_id uuid,
  target_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.teams t
    join public.team_members tm on tm.team_id = t.id
    where t.id = target_team_id
      and t.status = 'active'
      and tm.user_id = target_user_id
      and tm.status = 'active'
      and tm.role in ('captain', 'co_captain')
  );
$$;

create or replace function public.is_team_manager_path(object_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.teams t
    join public.team_members tm on tm.team_id = t.id
    where t.id::text = split_part(object_name, '/', 1)
      and t.status = 'active'
      and tm.user_id = auth.uid()
      and tm.status = 'active'
      and tm.role in ('captain', 'co_captain')
  );
$$;

create or replace function public.generate_team_code()
returns text
language plpgsql
set search_path = public
as $$
declare
  candidate text;
begin
  loop
    candidate := 'KKG-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (select 1 from public.teams where team_code = candidate);
  end loop;
  return candidate;
end;
$$;

create or replace function public.rpc_create_team_v2(
  p_name text,
  p_location_id uuid,
  p_skill_level text,
  p_looking_for_players boolean default false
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
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if normalized_name is null or length(normalized_name) < 2 then
    raise exception 'team_name_too_short';
  end if;
  if p_skill_level not in ('Beginner', 'Intermediate', 'Competitive') then
    raise exception 'invalid_skill_level';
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
    looking_for_players
  )
  values (
    public.generate_team_code(),
    normalized_name,
    auth.uid(),
    selected_city,
    p_location_id,
    p_skill_level,
    coalesce(p_looking_for_players, false)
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

create or replace function public.rpc_update_team(
  p_team_id uuid,
  p_name text,
  p_location_id uuid,
  p_skill_level text,
  p_looking_for_players boolean,
  p_logo_path text default null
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
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_team_manager(p_team_id, auth.uid()) then
    raise exception 'not_team_manager';
  end if;
  if normalized_name is null or length(normalized_name) < 2 then
    raise exception 'team_name_too_short';
  end if;
  if p_skill_level not in ('Beginner', 'Intermediate', 'Competitive') then
    raise exception 'invalid_skill_level';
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
    last_active_at = now()
  where id = p_team_id;

  return p_team_id;
end;
$$;

create or replace function public.rpc_set_co_captain(
  p_team_id uuid,
  p_user_id uuid,
  p_enabled boolean
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  current_captain_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select captain_id
  into current_captain_id
  from public.teams
  where id = p_team_id and status = 'active';

  if current_captain_id is null then
    raise exception 'team_not_active';
  end if;
  if current_captain_id <> auth.uid() then
    raise exception 'not_team_captain';
  end if;
  if p_user_id = current_captain_id then
    raise exception 'captain_role_cannot_change';
  end if;
  if not public.is_active_team_member(p_team_id, p_user_id) then
    raise exception 'target_not_active_member';
  end if;

  update public.team_members
  set role = case when p_enabled then 'co_captain'::public.member_role else 'player'::public.member_role end
  where team_id = p_team_id and user_id = p_user_id and status = 'active';

  update public.teams set last_active_at = now() where id = p_team_id;
  return p_team_id;
end;
$$;

create or replace function public.rpc_remove_team_member(
  p_team_id uuid,
  p_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  current_captain_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_team_manager(p_team_id, auth.uid()) then
    raise exception 'not_team_manager';
  end if;

  select captain_id into current_captain_id from public.teams where id = p_team_id;
  if current_captain_id = p_user_id then
    raise exception 'transfer_captain_before_removing';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'use_leave_team';
  end if;

  update public.team_members
  set status = 'removed', removed_at = now(), role = 'player'
  where team_id = p_team_id and user_id = p_user_id and status = 'active';

  if not found then
    raise exception 'member_not_active';
  end if;

  update public.teams set last_active_at = now() where id = p_team_id;
  return p_team_id;
end;
$$;

create or replace function public.rpc_leave_team(p_team_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  current_captain_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select captain_id into current_captain_id from public.teams where id = p_team_id;
  if current_captain_id = auth.uid() then
    raise exception 'transfer_captain_before_leaving';
  end if;

  update public.team_members
  set status = 'removed', removed_at = now(), role = 'player'
  where team_id = p_team_id and user_id = auth.uid() and status = 'active';

  if not found then
    raise exception 'member_not_active';
  end if;

  return p_team_id;
end;
$$;

-- Captain handover remains confirmation-based, but the recipient may now captain
-- another team as well.
create or replace function public.rpc_request_captain_transfer(target_team_id uuid, target_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  transfer_id uuid;
begin
  if not public.is_team_captain(target_team_id, auth.uid()) then
    raise exception 'not_team_captain';
  end if;
  if not public.is_active_team_member(target_team_id, target_user_id) then
    raise exception 'target_not_active_member';
  end if;

  insert into public.captain_transfer_requests (team_id, from_user_id, to_user_id)
  values (target_team_id, auth.uid(), target_user_id)
  returning id into transfer_id;

  return transfer_id;
end;
$$;

create or replace function public.rpc_accept_captain_transfer(transfer_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  transfer_team_id uuid;
  transfer_from_user_id uuid;
  transfer_to_user_id uuid;
  transfer_status public.transfer_status;
  transfer_expires_at timestamptz;
begin
  select team_id, from_user_id, to_user_id, status, expires_at
  into transfer_team_id, transfer_from_user_id, transfer_to_user_id, transfer_status, transfer_expires_at
  from public.captain_transfer_requests
  where id = transfer_id
  for update;

  if transfer_team_id is null then
    raise exception 'transfer_not_found';
  end if;
  if transfer_to_user_id <> auth.uid() then
    raise exception 'not_transfer_recipient';
  end if;
  if transfer_status <> 'pending' or transfer_expires_at <= now() then
    raise exception 'transfer_not_pending';
  end if;

  update public.team_members
  set role = 'player'
  where team_id = transfer_team_id and user_id = transfer_from_user_id;

  update public.team_members
  set role = 'captain', status = 'active', removed_at = null
  where team_id = transfer_team_id and user_id = transfer_to_user_id;

  update public.teams
  set captain_id = transfer_to_user_id, last_active_at = now()
  where id = transfer_team_id;

  update public.captain_transfer_requests
  set status = 'accepted', responded_at = now()
  where id = transfer_id;

  return transfer_id;
end;
$$;

create or replace function public.rpc_decide_join_request(request_id uuid, approve boolean)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  request_team_id uuid;
  request_user_id uuid;
  request_status public.join_request_status;
  request_expires_at timestamptz;
begin
  select team_id, user_id, status, expires_at
  into request_team_id, request_user_id, request_status, request_expires_at
  from public.join_requests
  where id = request_id
  for update;

  if request_team_id is null then
    raise exception 'request_not_found';
  end if;
  if not public.is_team_manager(request_team_id, auth.uid()) then
    raise exception 'not_team_manager';
  end if;
  if request_status <> 'pending' or request_expires_at <= now() then
    raise exception 'request_not_pending';
  end if;

  update public.join_requests
  set status = case when approve then 'approved'::public.join_request_status else 'rejected'::public.join_request_status end,
      decided_by = auth.uid(),
      decided_at = now()
  where id = request_id;

  if approve then
    insert into public.team_members (team_id, user_id, role, status)
    values (request_team_id, request_user_id, 'player', 'active')
    on conflict (team_id, user_id)
    do update set status = 'active', role = 'player', removed_at = null;
  end if;

  return request_id;
end;
$$;

-- Restrict roster visibility to teammates and allow co-captains to handle join
-- requests and see the requesting player's limited profile.
drop policy if exists team_members_select_authenticated on public.team_members;
create policy team_members_select_team_members
on public.team_members for select
to authenticated
using (public.is_active_team_member(team_id, auth.uid()));

drop policy if exists join_requests_select_involved on public.join_requests;
create policy join_requests_select_involved
on public.join_requests for select
to authenticated
using (user_id = auth.uid() or public.is_team_manager(team_id, auth.uid()));

drop policy if exists join_requests_update_captain on public.join_requests;
create policy join_requests_update_manager
on public.join_requests for update
to authenticated
using (public.is_team_manager(team_id, auth.uid()))
with check (public.is_team_manager(team_id, auth.uid()));

drop policy if exists profiles_select_limited on public.profiles;
create policy profiles_select_limited
on public.profiles for select
to authenticated
using (
  id = auth.uid()
  or exists (
    select 1
    from public.team_members mine
    join public.team_members theirs on theirs.team_id = mine.team_id
    where mine.user_id = auth.uid()
      and theirs.user_id = profiles.id
      and mine.status = 'active'
      and theirs.status = 'active'
  )
  or exists (
    select 1
    from public.join_requests jr
    where jr.user_id = profiles.id
      and jr.status = 'pending'
      and public.is_team_manager(jr.team_id, auth.uid())
  )
);

drop policy if exists team_logos_upload_manager on storage.objects;
create policy team_logos_upload_manager
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'team-logos'
  and public.is_team_manager_path(name)
);

drop policy if exists team_logos_update_manager on storage.objects;
create policy team_logos_update_manager
on storage.objects for update
to authenticated
using (
  bucket_id = 'team-logos'
  and public.is_team_manager_path(name)
)
with check (
  bucket_id = 'team-logos'
  and public.is_team_manager_path(name)
);

drop policy if exists team_logos_delete_manager on storage.objects;
create policy team_logos_delete_manager
on storage.objects for delete
to authenticated
using (
  bucket_id = 'team-logos'
  and public.is_team_manager_path(name)
);

revoke execute on function public.rpc_create_team(text, text) from authenticated;

revoke execute on function public.is_team_manager(uuid, uuid) from public, anon;
revoke execute on function public.is_team_manager_path(text) from public, anon;
revoke execute on function public.rpc_create_team_v2(text, uuid, text, boolean) from public, anon;
revoke execute on function public.rpc_update_team(uuid, text, uuid, text, boolean, text) from public, anon;
revoke execute on function public.rpc_set_co_captain(uuid, uuid, boolean) from public, anon;
revoke execute on function public.rpc_remove_team_member(uuid, uuid) from public, anon;
revoke execute on function public.rpc_leave_team(uuid) from public, anon;
revoke execute on function public.rpc_request_captain_transfer(uuid, uuid) from public, anon;
revoke execute on function public.rpc_accept_captain_transfer(uuid) from public, anon;
revoke execute on function public.rpc_decide_join_request(uuid, boolean) from public, anon;

grant execute on function public.is_team_manager(uuid, uuid) to authenticated;
grant execute on function public.is_team_manager_path(text) to authenticated;
grant execute on function public.rpc_create_team_v2(text, uuid, text, boolean) to authenticated;
grant execute on function public.rpc_update_team(uuid, text, uuid, text, boolean, text) to authenticated;
grant execute on function public.rpc_set_co_captain(uuid, uuid, boolean) to authenticated;
grant execute on function public.rpc_remove_team_member(uuid, uuid) to authenticated;
grant execute on function public.rpc_leave_team(uuid) to authenticated;
grant execute on function public.rpc_request_captain_transfer(uuid, uuid) to authenticated;
grant execute on function public.rpc_accept_captain_transfer(uuid) to authenticated;
grant execute on function public.rpc_decide_join_request(uuid, boolean) to authenticated;
