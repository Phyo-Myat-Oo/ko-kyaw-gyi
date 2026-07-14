-- Host-team members already belong to the fixture. They should enter its match
-- room instead of creating a second player or team join request.
create or replace function public.rpc_request_match_join(
  p_match_id uuid,
  p_request_type text,
  p_team_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted_request_id uuid;
  match_home_team_id uuid;
  match_status text;
  match_starts_at timestamptz;
  match_title text;
  player_slots integer;
  team_slots integer;
  requester_name text;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select
    match_row.home_team_id,
    match_row.status,
    match_row.starts_at,
    coalesce(nullif(trim(match_row.title), ''), match_row.venue, 'Match'),
    match_row.open_player_slots,
    match_row.open_team_slots
  into
    match_home_team_id,
    match_status,
    match_starts_at,
    match_title,
    player_slots,
    team_slots
  from public.matches as match_row
  where match_row.id = p_match_id;

  if not found or match_status not in ('open', 'scheduled') or match_starts_at <= now() then
    raise exception 'match_not_open';
  end if;
  if public.is_active_team_member(match_home_team_id, auth.uid()) then
    raise exception 'cannot_request_own_match';
  end if;
  if p_request_type not in ('player', 'team') then
    raise exception 'invalid_request_type';
  end if;
  if p_request_type = 'player' and p_team_id is not null then
    raise exception 'player_request_cannot_include_team';
  end if;
  if p_request_type = 'team' then
    if p_team_id is null or not public.is_team_manager(p_team_id, auth.uid()) then
      raise exception 'not_team_manager';
    end if;
    if p_team_id = match_home_team_id then
      raise exception 'cannot_request_own_match';
    end if;
  end if;
  if p_request_type = 'player' and player_slots <= 0 then
    raise exception 'no_player_slots_open';
  end if;
  if p_request_type = 'team' and team_slots <= 0 then
    raise exception 'no_team_slots_open';
  end if;
  if exists (
    select 1
    from public.match_join_requests as request_record
    where request_record.match_id = p_match_id
      and request_record.status in ('pending', 'confirmed', 'waitlisted')
      and (
        (p_request_type = 'player'
          and request_record.request_type = 'player'
          and request_record.requester_id = auth.uid())
        or (p_request_type = 'team'
          and request_record.request_type = 'team'
          and request_record.requested_team_id = p_team_id)
      )
  ) then
    raise exception 'active_request_exists';
  end if;

  insert into public.match_join_requests (
    match_id,
    requester_id,
    request_type,
    requested_team_id
  )
  values (p_match_id, auth.uid(), p_request_type, p_team_id)
  returning id into inserted_request_id;

  if p_request_type = 'team' then
    select coalesce(team.name, 'Team')
    into requester_name
    from public.teams as team
    where team.id = p_team_id;
  else
    select coalesce(profile.display_name, 'Player')
    into requester_name
    from public.profiles as profile
    where profile.id = auth.uid();
  end if;

  perform public._notify_match_managers(
    match_home_team_id,
    'join_request',
    p_match_id,
    inserted_request_id,
    jsonb_build_object(
      'matchTitle', match_title,
      'requestType', p_request_type,
      'requesterName', coalesce(requester_name, 'Player')
    ),
    'join-request:' || inserted_request_id::text,
    auth.uid()
  );

  return inserted_request_id;
end;
$$;

revoke all on function public.rpc_request_match_join(uuid, text, uuid) from public, anon;
grant execute on function public.rpc_request_match_join(uuid, text, uuid) to authenticated;

-- Used by the match room to replace join actions with a clear host-team state.
create or replace function public.rpc_is_my_match_host_team_member(p_match_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.matches as match_row
      where match_row.id = p_match_id
        and public.is_active_team_member(match_row.home_team_id, auth.uid())
    );
$$;

revoke all on function public.rpc_is_my_match_host_team_member(uuid) from public, anon;
grant execute on function public.rpc_is_my_match_host_team_member(uuid) to authenticated;
