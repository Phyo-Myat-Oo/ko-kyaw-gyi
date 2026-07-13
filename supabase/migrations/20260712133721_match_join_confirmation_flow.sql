create table public.match_join_requests (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  requester_id uuid not null references auth.users(id) on delete cascade,
  request_type text not null check (request_type in ('player', 'team')),
  requested_team_id uuid references public.teams(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected', 'waitlisted', 'cancelled')),
  requested_at timestamptz not null default now(),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  cancelled_at timestamptz,
  check (
    (request_type = 'player' and requested_team_id is null)
    or (request_type = 'team' and requested_team_id is not null)
  )
);

create table public.match_participants (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  request_id uuid not null unique references public.match_join_requests(id) on delete cascade,
  participant_type text not null check (participant_type in ('player', 'team')),
  user_id uuid references auth.users(id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  confirmed_at timestamptz not null default now(),
  cancelled_at timestamptz,
  check (
    (participant_type = 'player' and user_id is not null and team_id is null)
    or (participant_type = 'team' and team_id is not null and user_id is null)
  )
);

create unique index match_join_requests_active_player_idx
  on public.match_join_requests (match_id, requester_id)
  where request_type = 'player' and status in ('pending', 'confirmed', 'waitlisted');

create unique index match_join_requests_active_team_idx
  on public.match_join_requests (match_id, requested_team_id)
  where request_type = 'team' and status in ('pending', 'confirmed', 'waitlisted');

create index match_join_requests_match_status_idx
  on public.match_join_requests (match_id, status, requested_at);

create index match_participants_match_status_idx
  on public.match_participants (match_id, status, participant_type);

alter table public.match_join_requests enable row level security;
alter table public.match_participants enable row level security;

revoke all on table public.match_join_requests from public, anon, authenticated;
revoke all on table public.match_participants from public, anon, authenticated;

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
  player_slots integer;
  team_slots integer;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select home_team_id, status, starts_at, open_player_slots, open_team_slots
  into match_home_team_id, match_status, match_starts_at, player_slots, team_slots
  from public.matches
  where id = p_match_id;

  if not found or match_status not in ('open', 'scheduled') or match_starts_at <= now() then
    raise exception 'match_not_open';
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
    from public.match_join_requests r
    where r.match_id = p_match_id
      and r.status in ('pending', 'confirmed', 'waitlisted')
      and (
        (p_request_type = 'player' and r.request_type = 'player' and r.requester_id = auth.uid())
        or (p_request_type = 'team' and r.request_type = 'team' and r.requested_team_id = p_team_id)
      )
  ) then
    raise exception 'active_request_exists';
  end if;

  insert into public.match_join_requests (match_id, requester_id, request_type, requested_team_id)
  values (p_match_id, auth.uid(), p_request_type, p_team_id)
  returning id into inserted_request_id;

  return inserted_request_id;
end;
$$;

create or replace function public.rpc_decide_match_join_request(
  p_request_id uuid,
  p_approve boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  request_row public.match_join_requests%rowtype;
  match_home_team_id uuid;
  player_slots integer;
  team_slots integer;
  confirmed_count integer;
  next_status text;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select *
  into request_row
  from public.match_join_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'request_not_found';
  end if;
  select home_team_id, open_player_slots, open_team_slots
  into match_home_team_id, player_slots, team_slots
  from public.matches
  where id = request_row.match_id;
  if not public.is_team_manager(match_home_team_id, auth.uid()) then
    raise exception 'not_match_manager';
  end if;
  if request_row.status not in ('pending', 'waitlisted') then
    raise exception 'request_not_actionable';
  end if;

  if not p_approve then
    update public.match_join_requests
    set status = 'rejected', decided_by = auth.uid(), decided_at = now()
    where id = request_row.id;
    return jsonb_build_object('status', 'rejected', 'requestId', request_row.id);
  end if;

  select count(*)::integer
  into confirmed_count
  from public.match_participants
  where match_id = request_row.match_id
    and participant_type = request_row.request_type
    and status = 'confirmed';

  if (request_row.request_type = 'player' and confirmed_count >= player_slots)
    or (request_row.request_type = 'team' and confirmed_count >= team_slots) then
    next_status := 'waitlisted';
    update public.match_join_requests
    set status = next_status, decided_by = auth.uid(), decided_at = now()
    where id = request_row.id;
    return jsonb_build_object('status', next_status, 'requestId', request_row.id);
  end if;

  next_status := 'confirmed';
  update public.match_join_requests
  set status = next_status, decided_by = auth.uid(), decided_at = now()
  where id = request_row.id;

  insert into public.match_participants (match_id, request_id, participant_type, user_id, team_id)
  values (
    request_row.match_id,
    request_row.id,
    request_row.request_type,
    case when request_row.request_type = 'player' then request_row.requester_id else null end,
    case when request_row.request_type = 'team' then request_row.requested_team_id else null end
  );

  return jsonb_build_object('status', next_status, 'requestId', request_row.id);
end;
$$;

create or replace function public.rpc_cancel_match_participation(
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  request_row public.match_join_requests%rowtype;
  match_home_team_id uuid;
  promoted_request public.match_join_requests%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select *
  into request_row
  from public.match_join_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'request_not_found';
  end if;
  select home_team_id
  into match_home_team_id
  from public.matches
  where id = request_row.match_id;
  if request_row.requester_id <> auth.uid()
    and not (request_row.request_type = 'team' and public.is_team_manager(request_row.requested_team_id, auth.uid()))
    and not public.is_team_manager(match_home_team_id, auth.uid()) then
    raise exception 'not_request_owner';
  end if;
  if request_row.status not in ('pending', 'waitlisted', 'confirmed') then
    raise exception 'request_not_cancellable';
  end if;

  update public.match_join_requests
  set status = 'cancelled', cancelled_at = now()
  where id = request_row.id;

  if request_row.status <> 'confirmed' then
    return jsonb_build_object('status', 'cancelled', 'requestId', request_row.id, 'promotedRequestId', null);
  end if;

  update public.match_participants
  set status = 'cancelled', cancelled_at = now()
  where request_id = request_row.id and status = 'confirmed';

  select *
  into promoted_request
  from public.match_join_requests
  where match_id = request_row.match_id
    and request_type = request_row.request_type
    and status = 'waitlisted'
  order by requested_at
  limit 1
  for update skip locked;

  if found then
    update public.match_join_requests
    set status = 'confirmed', decided_by = auth.uid(), decided_at = now()
    where id = promoted_request.id;

    insert into public.match_participants (match_id, request_id, participant_type, user_id, team_id)
    values (
      promoted_request.match_id,
      promoted_request.id,
      promoted_request.request_type,
      case when promoted_request.request_type = 'player' then promoted_request.requester_id else null end,
      case when promoted_request.request_type = 'team' then promoted_request.requested_team_id else null end
    );
  end if;

  return jsonb_build_object(
    'status', 'cancelled',
    'requestId', request_row.id,
    'promotedRequestId', case when found then promoted_request.id else null end
  );
end;
$$;

create or replace function public.rpc_get_match_room_state(
  p_match_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  home_team_id uuid;
  match_status text;
  viewer_is_manager boolean := false;
  confirmed_json jsonb;
  request_json jsonb;
begin
  select home_team_id, status
  into home_team_id, match_status
  from public.matches
  where id = p_match_id;

  if not found or match_status not in ('open', 'scheduled') then
    raise exception 'match_not_available';
  end if;

  if viewer_id is not null then
    viewer_is_manager := public.is_team_manager(home_team_id, viewer_id);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', participant.id,
    'requestId', participant.request_id,
    'type', participant.participant_type,
    'name', case
      when participant.participant_type = 'team' then coalesce(team.name, 'Team')
      else coalesce(profile.display_name, 'Player')
    end,
    'confirmedAt', participant.confirmed_at
  ) order by participant.confirmed_at), '[]'::jsonb)
  into confirmed_json
  from public.match_participants participant
  left join public.profiles profile on profile.id = participant.user_id
  left join public.teams team on team.id = participant.team_id
  where participant.match_id = p_match_id
    and participant.status = 'confirmed';

  if viewer_id is null then
    request_json := '[]'::jsonb;
  else
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', request.id,
      'type', request.request_type,
      'status', request.status,
      'name', case
        when request.request_type = 'team' then coalesce(team.name, 'Team')
        else coalesce(profile.display_name, 'Player')
      end,
      'requestedAt', request.requested_at,
      'isMine', request.requester_id = viewer_id
    ) order by request.requested_at), '[]'::jsonb)
    into request_json
    from public.match_join_requests request
    left join public.profiles profile on profile.id = request.requester_id
    left join public.teams team on team.id = request.requested_team_id
    where request.match_id = p_match_id
      and (viewer_is_manager or request.requester_id = viewer_id)
      and request.status in ('pending', 'waitlisted', 'confirmed');
  end if;

  return jsonb_build_object(
    'isManager', viewer_is_manager,
    'confirmed', confirmed_json,
    'requests', request_json
  );
end;
$$;

revoke all on function public.rpc_request_match_join(uuid, text, uuid) from public, anon;
revoke all on function public.rpc_decide_match_join_request(uuid, boolean) from public, anon;
revoke all on function public.rpc_cancel_match_participation(uuid) from public, anon;
revoke all on function public.rpc_get_match_room_state(uuid) from public;

grant execute on function public.rpc_request_match_join(uuid, text, uuid) to authenticated;
grant execute on function public.rpc_decide_match_join_request(uuid, boolean) to authenticated;
grant execute on function public.rpc_cancel_match_participation(uuid) to authenticated;
grant execute on function public.rpc_get_match_room_state(uuid) to anon, authenticated;
