-- Protected team and match moderation. Entity actions are append-only and
-- intentionally polymorphic so the audit survives even if an entity is later
-- removed by a future data-retention workflow.

create table if not exists public.admin_entity_actions (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('team', 'match')),
  entity_id uuid not null,
  moderator_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('archive_team', 'restore_team', 'cancel_match')),
  reason text not null check (char_length(trim(reason)) between 10 and 1000),
  previous_status text not null,
  next_status text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint admin_entity_actions_metadata_object_check check (jsonb_typeof(metadata) = 'object')
);

create index if not exists admin_entity_actions_entity_created_idx
  on public.admin_entity_actions (entity_type, entity_id, created_at desc);
create index if not exists admin_entity_actions_moderator_created_idx
  on public.admin_entity_actions (moderator_id, created_at desc);

alter table public.admin_entity_actions enable row level security;
revoke all on table public.admin_entity_actions from public, anon, authenticated;

create or replace function public.rpc_admin_search_teams(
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
  if normalized_status not in ('all', 'active', 'archived') then raise exception 'invalid_team_status_filter'; end if;
  if char_length(coalesce(normalized_query, '')) > 100 then raise exception 'team_search_too_long'; end if;

  with filtered as materialized (
    select
      team.id, team.team_code, team.name, team.logo_path, team.description,
      team.status::text as status, team.skill_level, team.looking_for_players,
      team.created_at, team.last_active_at, team.archived_at,
      location.township,
      coalesce(nullif(trim(captain.display_name), ''), 'Captain') as captain_name
    from public.teams as team
    left join public.locations as location on location.id = team.location_id
    left join public.profiles as captain on captain.id = team.captain_id
    where (normalized_status = 'all' or team.status::text = normalized_status)
      and (
        normalized_query is null
        or team.name ilike '%' || normalized_query || '%'
        or team.team_code ilike '%' || normalized_query || '%'
        or coalesce(location.township, '') ilike '%' || normalized_query || '%'
      )
  ), page as (
    select * from filtered
    order by created_at desc, id
    limit safe_limit offset safe_offset
  ), items as (
    select page.created_at, page.id, jsonb_build_object(
      'id', page.id,
      'teamCode', page.team_code,
      'name', page.name,
      'logoPath', page.logo_path,
      'description', page.description,
      'status', page.status,
      'skillLevel', page.skill_level,
      'lookingForPlayers', page.looking_for_players,
      'township', page.township,
      'captainName', page.captain_name,
      'createdAt', page.created_at,
      'lastActiveAt', page.last_active_at,
      'archivedAt', page.archived_at,
      'memberCount', coalesce(member_stats.member_count, 0),
      'managerCount', coalesce(member_stats.manager_count, 0),
      'upcomingMatchCount', coalesce(match_stats.upcoming_count, 0),
      'totalMatchCount', coalesce(match_stats.total_count, 0),
      'activeChallengeCount', coalesce(challenge_stats.active_count, 0)
    ) as data
    from page
    left join lateral (
      select
        count(*) filter (where member.status = 'active')::integer as member_count,
        count(*) filter (where member.status = 'active' and member.role in ('captain', 'co_captain'))::integer as manager_count
      from public.team_members as member
      where member.team_id = page.id
    ) as member_stats on true
    left join lateral (
      select
        count(*)::integer as total_count,
        count(*) filter (
          where match_record.status in ('open', 'scheduled')
            and match_record.starts_at + make_interval(mins => match_record.duration_minutes) >= now()
        )::integer as upcoming_count
      from public.matches as match_record
      where page.id in (match_record.home_team_id, match_record.away_team_id)
    ) as match_stats on true
    left join lateral (
      select count(*) filter (where challenge.status in ('pending', 'changes_requested'))::integer as active_count
      from public.team_challenges as challenge
      where page.id in (challenge.challenger_team_id, challenge.challenged_team_id)
    ) as challenge_stats on true
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(items.data order by items.created_at desc, items.id) from items), '[]'::jsonb),
    'total', (select count(*)::integer from filtered),
    'limit', safe_limit,
    'offset', safe_offset
  ) into result_json;

  return result_json;
end;
$$;

create or replace function public.rpc_admin_search_matches(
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
  if normalized_status not in ('all', 'active', 'completed', 'disputed', 'cancelled') then
    raise exception 'invalid_match_status_filter';
  end if;
  if char_length(coalesce(normalized_query, '')) > 100 then raise exception 'match_search_too_long'; end if;

  with filtered as materialized (
    select
      match_record.id,
      coalesce(nullif(trim(match_record.title), ''), match_record.venue, 'Match') as title,
      match_record.status::text as status,
      match_record.visibility,
      match_record.venue,
      match_record.area,
      match_record.starts_at,
      match_record.duration_minutes,
      match_record.format,
      match_record.level,
      match_record.cost_amount,
      match_record.cost_unit,
      match_record.open_player_slots,
      match_record.open_team_slots,
      match_record.created_at,
      home_team.name as home_team_name,
      away_team.name as away_team_name
    from public.matches as match_record
    join public.teams as home_team on home_team.id = match_record.home_team_id
    left join public.teams as away_team on away_team.id = match_record.away_team_id
    where (
      normalized_status = 'all'
      or (normalized_status = 'active' and match_record.status in ('open', 'scheduled'))
      or match_record.status::text = normalized_status
    ) and (
      normalized_query is null
      or coalesce(match_record.title, '') ilike '%' || normalized_query || '%'
      or match_record.venue ilike '%' || normalized_query || '%'
      or coalesce(match_record.area, '') ilike '%' || normalized_query || '%'
      or home_team.name ilike '%' || normalized_query || '%'
      or coalesce(away_team.name, '') ilike '%' || normalized_query || '%'
    )
  ), page as (
    select * from filtered
    order by starts_at desc, id
    limit safe_limit offset safe_offset
  ), items as (
    select page.starts_at, page.id, jsonb_build_object(
      'id', page.id,
      'title', page.title,
      'status', page.status,
      'visibility', page.visibility,
      'venue', page.venue,
      'township', page.area,
      'startsAt', page.starts_at,
      'durationMinutes', page.duration_minutes,
      'format', page.format,
      'level', page.level,
      'costAmount', coalesce(page.cost_amount, 0),
      'costUnit', page.cost_unit,
      'openPlayerSlots', page.open_player_slots,
      'openTeamSlots', page.open_team_slots,
      'createdAt', page.created_at,
      'homeTeamName', page.home_team_name,
      'awayTeamName', page.away_team_name,
      'confirmedParticipantCount', coalesce(participant_stats.confirmed_count, 0),
      'pendingRequestCount', coalesce(request_stats.pending_count, 0),
      'officialOutcome', result_stats.outcome,
      'homeScore', result_stats.home_score,
      'awayScore', result_stats.away_score,
      'lastAdminAction', action_stats.action,
      'lastAdminReason', action_stats.reason,
      'lastAdminActionAt', action_stats.created_at
    ) as data
    from page
    left join lateral (
      select count(*) filter (where participant.status = 'confirmed' and participant.cancelled_at is null)::integer as confirmed_count
      from public.match_participants as participant
      where participant.match_id = page.id
    ) as participant_stats on true
    left join lateral (
      select count(*) filter (where request.status in ('pending', 'waitlisted'))::integer as pending_count
      from public.match_join_requests as request
      where request.match_id = page.id
    ) as request_stats on true
    left join lateral (
      select result_round.outcome, result_round.home_score, result_round.away_score
      from public.match_result_rounds as result_round
      where result_round.match_id = page.id and result_round.state = 'confirmed'
      order by result_round.version desc
      limit 1
    ) as result_stats on true
    left join lateral (
      select action_record.action, action_record.reason, action_record.created_at
      from public.admin_entity_actions as action_record
      where action_record.entity_type = 'match' and action_record.entity_id = page.id
      order by action_record.created_at desc
      limit 1
    ) as action_stats on true
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(items.data order by items.starts_at desc, items.id) from items), '[]'::jsonb),
    'total', (select count(*)::integer from filtered),
    'limit', safe_limit,
    'offset', safe_offset
  ) into result_json;

  return result_json;
end;
$$;

create or replace function public.rpc_admin_get_entity_history(
  p_entity_type text,
  p_entity_id uuid,
  p_limit integer default 50
)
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
  if normalized_type not in ('team', 'match') or p_entity_id is null then raise exception 'invalid_entity'; end if;

  select coalesce(jsonb_agg(item.data order by item.created_at desc), '[]'::jsonb)
  into result_json
  from (
    select action_record.created_at, jsonb_build_object(
      'id', action_record.id,
      'action', action_record.action,
      'reason', action_record.reason,
      'previousStatus', action_record.previous_status,
      'nextStatus', action_record.next_status,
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

create or replace function public.rpc_admin_set_team_status(
  p_team_id uuid,
  p_action text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  viewer_id uuid := auth.uid();
  normalized_action text := lower(trim(coalesce(p_action, '')));
  normalized_reason text := trim(coalesce(p_reason, ''));
  team_record public.teams%rowtype;
  previous_status text;
  next_status text;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_app_admin(viewer_id) then raise exception 'admin_required'; end if;
  if normalized_action not in ('archive', 'restore') then raise exception 'invalid_team_moderation_action'; end if;
  if char_length(normalized_reason) not between 10 and 1000 then raise exception 'moderation_reason_length'; end if;

  select * into team_record from public.teams where id = p_team_id for update;
  if not found then raise exception 'team_not_found'; end if;
  previous_status := team_record.status::text;

  if normalized_action = 'archive' then
    if team_record.status = 'archived' then raise exception 'team_already_archived'; end if;
    if exists (
      select 1 from public.matches as match_record
      where p_team_id in (match_record.home_team_id, match_record.away_team_id)
        and match_record.status in ('open', 'scheduled')
        and match_record.starts_at + make_interval(mins => match_record.duration_minutes) >= now()
    ) then raise exception 'team_has_active_matches'; end if;
    if exists (
      select 1 from public.team_challenges as challenge
      where p_team_id in (challenge.challenger_team_id, challenge.challenged_team_id)
        and challenge.status in ('pending', 'changes_requested')
    ) then raise exception 'team_has_active_challenges'; end if;

    update public.teams
    set status = 'archived', archived_at = now(), looking_for_players = false
    where id = p_team_id;
    next_status := 'archived';
  else
    if team_record.status = 'active' then raise exception 'team_already_active'; end if;
    update public.teams
    set status = 'active', archived_at = null, last_active_at = now()
    where id = p_team_id;
    next_status := 'active';
  end if;

  insert into public.admin_entity_actions (
    entity_type, entity_id, moderator_id, action, reason, previous_status, next_status, metadata
  ) values (
    'team', p_team_id, viewer_id,
    case when normalized_action = 'archive' then 'archive_team' else 'restore_team' end,
    normalized_reason, previous_status, next_status,
    jsonb_build_object('teamName', team_record.name, 'teamCode', team_record.team_code)
  );

  return jsonb_build_object('teamId', p_team_id, 'status', next_status, 'action', normalized_action);
end;
$$;

create or replace function public.rpc_admin_cancel_match(
  p_match_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  viewer_id uuid := auth.uid();
  normalized_reason text := trim(coalesce(p_reason, ''));
  match_record public.matches%rowtype;
  request_record public.match_join_requests%rowtype;
  match_title text;
  notification_payload jsonb;
  cancellation_key text;
  participant_count integer := 0;
  request_count integer := 0;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_app_admin(viewer_id) then raise exception 'admin_required'; end if;
  if char_length(normalized_reason) not between 10 and 1000 then raise exception 'moderation_reason_length'; end if;

  select * into match_record
  from public.matches
  where id = p_match_id and status in ('open', 'scheduled')
  for update;
  if not found then raise exception 'match_not_moderatable'; end if;

  match_title := coalesce(nullif(trim(match_record.title), ''), match_record.venue, 'Match');
  notification_payload := jsonb_build_object(
    'matchTitle', match_title,
    'startsAt', match_record.starts_at,
    'venue', match_record.venue,
    'area', match_record.area,
    'moderationReason', normalized_reason
  );
  cancellation_key := 'match-cancelled:' || p_match_id::text;

  perform public._notify_match_managers(
    match_record.home_team_id, 'match_cancelled', p_match_id, null,
    notification_payload, cancellation_key, null
  );
  if match_record.away_team_id is not null then
    perform public._notify_match_managers(
      match_record.away_team_id, 'match_cancelled', p_match_id, null,
      notification_payload, cancellation_key, null
    );
  end if;
  perform public._notify_confirmed_match_participants(
    p_match_id, 'match_cancelled', null, notification_payload, cancellation_key, null
  );

  for request_record in
    select * from public.match_join_requests
    where match_id = p_match_id and status in ('pending', 'waitlisted', 'confirmed')
  loop
    perform public._notify_join_request_recipients(
      request_record.requester_id, request_record.request_type, request_record.requested_team_id,
      'match_cancelled', p_match_id, request_record.id,
      notification_payload, cancellation_key
    );
  end loop;

  update public.match_participants
  set status = 'cancelled', cancelled_at = now()
  where match_id = p_match_id and status = 'confirmed';
  get diagnostics participant_count = row_count;

  update public.match_join_requests
  set status = 'cancelled', cancelled_at = now()
  where match_id = p_match_id and status in ('pending', 'waitlisted', 'confirmed');
  get diagnostics request_count = row_count;

  update public.matches set status = 'cancelled', updated_at = now() where id = p_match_id;

  insert into public.admin_entity_actions (
    entity_type, entity_id, moderator_id, action, reason, previous_status, next_status, metadata
  ) values (
    'match', p_match_id, viewer_id, 'cancel_match', normalized_reason,
    match_record.status::text, 'cancelled',
    jsonb_build_object(
      'matchTitle', match_title,
      'startsAt', match_record.starts_at,
      'participantCount', participant_count,
      'requestCount', request_count
    )
  );

  return jsonb_build_object(
    'matchId', p_match_id,
    'status', 'cancelled',
    'cancelledParticipants', participant_count,
    'cancelledRequests', request_count
  );
end;
$$;

revoke all on function public.rpc_admin_search_teams(text, text, integer, integer) from public, anon;
revoke all on function public.rpc_admin_search_matches(text, text, integer, integer) from public, anon;
revoke all on function public.rpc_admin_get_entity_history(text, uuid, integer) from public, anon;
revoke all on function public.rpc_admin_set_team_status(uuid, text, text) from public, anon;
revoke all on function public.rpc_admin_cancel_match(uuid, text) from public, anon;

grant execute on function public.rpc_admin_search_teams(text, text, integer, integer) to authenticated;
grant execute on function public.rpc_admin_search_matches(text, text, integer, integer) to authenticated;
grant execute on function public.rpc_admin_get_entity_history(text, uuid, integer) to authenticated;
grant execute on function public.rpc_admin_set_team_status(uuid, text, text) to authenticated;
grant execute on function public.rpc_admin_cancel_match(uuid, text) to authenticated;
