-- Direct team-to-team challenge negotiation. All writes go through protected
-- RPCs so proposal ownership, permissions, notifications, and match creation
-- stay in one transaction.

alter table public.matches
  add column if not exists visibility text not null default 'public';

alter table public.matches
  drop constraint if exists matches_visibility_check;

alter table public.matches
  add constraint matches_visibility_check
  check (visibility in ('public', 'teams'));

create index if not exists matches_visibility_status_starts_idx
  on public.matches (visibility, status, starts_at);

drop policy if exists matches_public_read on public.matches;
create policy matches_public_read
on public.matches for select
to anon
using (
  visibility = 'public'
  and status in ('open', 'scheduled')
);

drop policy if exists matches_select_authenticated on public.matches;
create policy matches_select_authenticated
on public.matches for select
to authenticated
using (
  visibility = 'public'
  or public.is_active_team_member(home_team_id, auth.uid())
  or (
    away_team_id is not null
    and public.is_active_team_member(away_team_id, auth.uid())
  )
);

alter table public.notifications
  drop constraint if exists notifications_kind_check;

alter table public.notifications
  add constraint notifications_kind_check check (kind in (
    'join_request',
    'join_accepted',
    'join_rejected',
    'join_waitlisted',
    'participation_cancelled',
    'participant_cancelled',
    'match_reminder',
    'venue_changed',
    'schedule_changed',
    'match_cancelled',
    'announcement',
    'team_challenge_received',
    'team_challenge_changed',
    'team_challenge_accepted',
    'team_challenge_rejected',
    'team_challenge_withdrawn'
  ));

create table if not exists public.team_challenges (
  id uuid primary key default gen_random_uuid(),
  pair_key text not null,
  challenger_team_id uuid not null references public.teams(id) on delete restrict,
  challenged_team_id uuid not null references public.teams(id) on delete restrict,
  created_by uuid not null references auth.users(id) on delete restrict,
  last_proposed_by_team_id uuid not null references public.teams(id) on delete restrict,
  status text not null default 'pending' check (status in (
    'pending', 'changes_requested', 'accepted', 'rejected', 'withdrawn', 'expired'
  )),
  version smallint not null default 1 check (version > 0),
  location_id uuid not null references public.locations(id) on delete restrict,
  venue text not null check (char_length(trim(venue)) between 2 and 120),
  starts_at timestamptz not null,
  format text not null check (format in ('5v5', '6v6', '7v7')),
  duration_minutes smallint not null check (duration_minutes between 30 and 240),
  cost_amount integer not null default 0 check (cost_amount between 0 and 1000000),
  cost_unit text not null check (cost_unit in ('per_player', 'per_team', 'free')),
  message text check (message is null or char_length(message) <= 1000),
  rules text check (rules is null or char_length(rules) <= 2000),
  accepted_match_id uuid unique references public.matches(id) on delete set null,
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint team_challenges_different_teams_check check (challenger_team_id <> challenged_team_id),
  constraint team_challenges_last_proposer_check check (
    last_proposed_by_team_id in (challenger_team_id, challenged_team_id)
  ),
  constraint team_challenges_free_cost_check check (
    (cost_unit = 'free' and cost_amount = 0) or cost_unit <> 'free'
  )
);

create unique index if not exists team_challenges_one_active_pair_idx
  on public.team_challenges (pair_key)
  where status in ('pending', 'changes_requested');

create index if not exists team_challenges_challenger_updated_idx
  on public.team_challenges (challenger_team_id, updated_at desc);

create index if not exists team_challenges_challenged_updated_idx
  on public.team_challenges (challenged_team_id, updated_at desc);

create table if not exists public.team_challenge_events (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.team_challenges(id) on delete cascade,
  kind text not null check (kind in ('sent', 'changed', 'accepted', 'rejected', 'withdrawn', 'expired')),
  version smallint not null check (version > 0),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_team_id uuid references public.teams(id) on delete set null,
  proposal jsonb not null default '{}'::jsonb check (jsonb_typeof(proposal) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists team_challenge_events_challenge_created_idx
  on public.team_challenge_events (challenge_id, created_at asc);

alter table public.team_challenges enable row level security;
alter table public.team_challenge_events enable row level security;

revoke all on table public.team_challenges from public, anon, authenticated;
revoke all on table public.team_challenge_events from public, anon, authenticated;

create or replace function public._team_challenge_snapshot(
  p_challenge public.team_challenges
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'locationId', p_challenge.location_id,
    'venue', p_challenge.venue,
    'startsAt', p_challenge.starts_at,
    'format', p_challenge.format,
    'durationMinutes', p_challenge.duration_minutes,
    'costAmount', p_challenge.cost_amount,
    'costUnit', p_challenge.cost_unit,
    'message', p_challenge.message,
    'rules', p_challenge.rules
  );
$$;

create or replace function public._notify_team_challenge_managers(
  p_team_ids uuid[],
  p_kind text,
  p_match_id uuid,
  p_payload jsonb,
  p_dedupe_key text,
  p_exclude_user_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  recipient_id uuid;
begin
  for recipient_id in
    select distinct team_member.user_id
    from public.team_members as team_member
    where team_member.team_id = any(p_team_ids)
      and team_member.status = 'active'
      and team_member.role in ('captain', 'co_captain')
      and (p_exclude_user_id is null or team_member.user_id <> p_exclude_user_id)
  loop
    perform public._create_notification(
      recipient_id,
      p_kind,
      p_match_id,
      null,
      p_payload,
      p_dedupe_key
    );
  end loop;
end;
$$;

create or replace function public._validate_team_challenge_proposal(
  p_venue text,
  p_location_id uuid,
  p_starts_at timestamptz,
  p_format text,
  p_duration_minutes integer,
  p_cost_amount integer,
  p_cost_unit text,
  p_message text,
  p_rules text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_location_id is null or not exists (
    select 1 from public.locations where id = p_location_id
  ) then
    raise exception 'invalid_location';
  end if;
  if trim(coalesce(p_venue, '')) = ''
    or char_length(trim(p_venue)) < 2
    or char_length(trim(p_venue)) > 120 then
    raise exception 'invalid_venue';
  end if;
  if p_starts_at is null or p_starts_at <= now() + interval '10 minutes' then
    raise exception 'invalid_start_time';
  end if;
  if p_format not in ('5v5', '6v6', '7v7') then
    raise exception 'invalid_format';
  end if;
  if p_duration_minutes is null or p_duration_minutes < 30 or p_duration_minutes > 240 then
    raise exception 'invalid_duration';
  end if;
  if p_cost_unit not in ('per_player', 'per_team', 'free') then
    raise exception 'invalid_cost_unit';
  end if;
  if coalesce(p_cost_amount, 0) < 0 or coalesce(p_cost_amount, 0) > 1000000 then
    raise exception 'invalid_cost_amount';
  end if;
  if char_length(coalesce(p_message, '')) > 1000 then
    raise exception 'challenge_message_too_long';
  end if;
  if char_length(coalesce(p_rules, '')) > 2000 then
    raise exception 'challenge_rules_too_long';
  end if;
end;
$$;

create or replace function public.rpc_create_team_challenge(
  p_challenger_team_id uuid,
  p_challenged_team_id uuid,
  p_venue text,
  p_location_id uuid,
  p_starts_at timestamptz,
  p_format text,
  p_duration_minutes integer,
  p_cost_amount integer,
  p_cost_unit text,
  p_message text default null,
  p_rules text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  inserted_challenge public.team_challenges;
  challenger_name text;
  challenged_name text;
  normalized_pair_key text;
  payload jsonb;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if p_challenger_team_id = p_challenged_team_id then raise exception 'cannot_challenge_same_team'; end if;
  if not public.is_team_manager(p_challenger_team_id, viewer_id) then raise exception 'not_team_manager'; end if;

  select name into challenger_name from public.teams
  where id = p_challenger_team_id and status = 'active';
  if challenger_name is null then raise exception 'challenger_team_not_active'; end if;

  select name into challenged_name from public.teams
  where id = p_challenged_team_id and status = 'active';
  if challenged_name is null then raise exception 'challenged_team_not_active'; end if;

  perform public._validate_team_challenge_proposal(
    p_venue, p_location_id, p_starts_at, p_format, p_duration_minutes,
    p_cost_amount, p_cost_unit, p_message, p_rules
  );

  normalized_pair_key := least(p_challenger_team_id::text, p_challenged_team_id::text)
    || ':' || greatest(p_challenger_team_id::text, p_challenged_team_id::text);

  update public.team_challenges
  set status = 'expired', resolved_at = now(), updated_at = now()
  where pair_key = normalized_pair_key
    and status in ('pending', 'changes_requested')
    and starts_at <= now();

  insert into public.team_challenges (
    pair_key, challenger_team_id, challenged_team_id, created_by,
    last_proposed_by_team_id, location_id, venue, starts_at, format,
    duration_minutes, cost_amount, cost_unit, message, rules
  ) values (
    normalized_pair_key, p_challenger_team_id, p_challenged_team_id, viewer_id,
    p_challenger_team_id, p_location_id, trim(p_venue), p_starts_at, p_format,
    p_duration_minutes, case when p_cost_unit = 'free' then 0 else coalesce(p_cost_amount, 0) end,
    p_cost_unit, nullif(trim(p_message), ''), nullif(trim(p_rules), '')
  )
  returning * into inserted_challenge;

  insert into public.team_challenge_events (
    challenge_id, kind, version, actor_user_id, actor_team_id, proposal
  ) values (
    inserted_challenge.id, 'sent', inserted_challenge.version, viewer_id,
    p_challenger_team_id, public._team_challenge_snapshot(inserted_challenge)
  );

  payload := jsonb_build_object(
    'scope', 'challenge',
    'challengeId', inserted_challenge.id,
    'challengerTeamId', p_challenger_team_id,
    'challengerTeamName', challenger_name,
    'challengedTeamId', p_challenged_team_id,
    'challengedTeamName', challenged_name,
    'startsAt', inserted_challenge.starts_at,
    'venue', inserted_challenge.venue,
    'version', inserted_challenge.version
  );

  perform public._notify_team_challenge_managers(
    array[p_challenged_team_id], 'team_challenge_received', null, payload,
    'team-challenge-received:' || inserted_challenge.id::text || ':1', viewer_id
  );

  return inserted_challenge.id;
exception
  when unique_violation then
    raise exception 'active_challenge_exists';
end;
$$;

create or replace function public.rpc_counter_team_challenge(
  p_challenge_id uuid,
  p_venue text,
  p_location_id uuid,
  p_starts_at timestamptz,
  p_format text,
  p_duration_minutes integer,
  p_cost_amount integer,
  p_cost_unit text,
  p_message text default null,
  p_rules text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  challenge_record public.team_challenges;
  actor_team_id uuid;
  challenger_name text;
  challenged_name text;
  payload jsonb;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;

  select * into challenge_record from public.team_challenges
  where id = p_challenge_id for update;
  if not found then raise exception 'challenge_not_found'; end if;
  if challenge_record.status not in ('pending', 'changes_requested') then raise exception 'challenge_not_active'; end if;
  if challenge_record.starts_at <= now() then
    update public.team_challenges set status = 'expired', resolved_at = now(), updated_at = now()
    where id = p_challenge_id;
    raise exception 'challenge_expired';
  end if;

  if public.is_team_manager(challenge_record.challenger_team_id, viewer_id)
    and challenge_record.last_proposed_by_team_id <> challenge_record.challenger_team_id then
    actor_team_id := challenge_record.challenger_team_id;
  elsif public.is_team_manager(challenge_record.challenged_team_id, viewer_id)
    and challenge_record.last_proposed_by_team_id <> challenge_record.challenged_team_id then
    actor_team_id := challenge_record.challenged_team_id;
  else
    raise exception 'not_allowed_to_counter';
  end if;

  perform public._validate_team_challenge_proposal(
    p_venue, p_location_id, p_starts_at, p_format, p_duration_minutes,
    p_cost_amount, p_cost_unit, p_message, p_rules
  );

  update public.team_challenges
  set
    status = 'changes_requested',
    version = version + 1,
    last_proposed_by_team_id = actor_team_id,
    location_id = p_location_id,
    venue = trim(p_venue),
    starts_at = p_starts_at,
    format = p_format,
    duration_minutes = p_duration_minutes,
    cost_amount = case when p_cost_unit = 'free' then 0 else coalesce(p_cost_amount, 0) end,
    cost_unit = p_cost_unit,
    message = nullif(trim(p_message), ''),
    rules = nullif(trim(p_rules), ''),
    updated_at = now()
  where id = p_challenge_id
  returning * into challenge_record;

  insert into public.team_challenge_events (
    challenge_id, kind, version, actor_user_id, actor_team_id, proposal
  ) values (
    challenge_record.id, 'changed', challenge_record.version, viewer_id,
    actor_team_id, public._team_challenge_snapshot(challenge_record)
  );

  select name into challenger_name from public.teams where id = challenge_record.challenger_team_id;
  select name into challenged_name from public.teams where id = challenge_record.challenged_team_id;
  payload := jsonb_build_object(
    'scope', 'challenge', 'challengeId', challenge_record.id,
    'challengerTeamId', challenge_record.challenger_team_id,
    'challengerTeamName', challenger_name,
    'challengedTeamId', challenge_record.challenged_team_id,
    'challengedTeamName', challenged_name,
    'startsAt', challenge_record.starts_at, 'venue', challenge_record.venue,
    'version', challenge_record.version
  );

  perform public._notify_team_challenge_managers(
    array[challenge_record.challenger_team_id, challenge_record.challenged_team_id],
    'team_challenge_changed', null, payload,
    'team-challenge-changed:' || challenge_record.id::text || ':' || challenge_record.version::text,
    viewer_id
  );

  return challenge_record.id;
end;
$$;

create or replace function public.rpc_resolve_team_challenge(
  p_challenge_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  challenge_record public.team_challenges;
  actor_team_id uuid;
  challenger_name text;
  challenged_name text;
  selected_township text;
  inserted_match_id uuid;
  synthetic_request_id uuid;
  event_kind text;
  notification_kind text;
  payload jsonb;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if p_action not in ('accept', 'reject', 'withdraw') then raise exception 'invalid_challenge_action'; end if;

  select * into challenge_record from public.team_challenges
  where id = p_challenge_id for update;
  if not found then raise exception 'challenge_not_found'; end if;

  if challenge_record.status = 'accepted' and p_action = 'accept' then
    return jsonb_build_object(
      'challengeId', challenge_record.id,
      'status', challenge_record.status,
      'matchId', challenge_record.accepted_match_id
    );
  end if;
  if challenge_record.status not in ('pending', 'changes_requested') then raise exception 'challenge_not_active'; end if;
  if challenge_record.starts_at <= now() then
    update public.team_challenges set status = 'expired', resolved_at = now(), updated_at = now()
    where id = p_challenge_id;
    raise exception 'challenge_expired';
  end if;

  if public.is_team_manager(challenge_record.challenger_team_id, viewer_id)
    and (p_action = 'withdraw' or challenge_record.last_proposed_by_team_id <> challenge_record.challenger_team_id) then
    actor_team_id := challenge_record.challenger_team_id;
  elsif public.is_team_manager(challenge_record.challenged_team_id, viewer_id)
    and (p_action = 'withdraw' or challenge_record.last_proposed_by_team_id <> challenge_record.challenged_team_id) then
    actor_team_id := challenge_record.challenged_team_id;
  else
    raise exception 'not_allowed_to_resolve';
  end if;

  select name into challenger_name from public.teams where id = challenge_record.challenger_team_id;
  select name into challenged_name from public.teams where id = challenge_record.challenged_team_id;

  if p_action = 'accept' then
    select township into selected_township from public.locations
    where id = challenge_record.location_id;
    if selected_township is null then raise exception 'invalid_location'; end if;

    insert into public.matches (
      home_team_id, away_team_id, created_by_team_id, accepted_by_team_id,
      status, visibility, title, venue, location_id, area, starts_at, format,
      level, open_player_slots, open_team_slots, cost_amount, cost_unit,
      duration_minutes, court_type, notes
    ) values (
      challenge_record.challenger_team_id, challenge_record.challenged_team_id,
      challenge_record.challenger_team_id, actor_team_id, 'scheduled', 'teams',
      challenger_name || ' vs ' || challenged_name, challenge_record.venue,
      challenge_record.location_id, selected_township, challenge_record.starts_at,
      challenge_record.format, 'Balanced', 0, 0, challenge_record.cost_amount,
      challenge_record.cost_unit, challenge_record.duration_minutes, 'indoor',
      challenge_record.rules
    ) returning id into inserted_match_id;

    insert into public.match_join_requests (
      match_id, requester_id, request_type, requested_team_id, status,
      decided_by, decided_at
    )
    select
      inserted_match_id, team.captain_id, 'team', team.id, 'confirmed', viewer_id, now()
    from public.teams as team
    where team.id = challenge_record.challenged_team_id
    returning id into synthetic_request_id;

    insert into public.match_participants (
      match_id, request_id, participant_type, team_id, status, confirmed_at
    ) values (
      inserted_match_id, synthetic_request_id, 'team',
      challenge_record.challenged_team_id, 'confirmed', now()
    );

    update public.team_challenges
    set status = 'accepted', accepted_match_id = inserted_match_id,
      resolved_by = viewer_id, resolved_at = now(), updated_at = now()
    where id = challenge_record.id
    returning * into challenge_record;

    event_kind := 'accepted';
    notification_kind := 'team_challenge_accepted';
  elsif p_action = 'reject' then
    update public.team_challenges
    set status = 'rejected', resolved_by = viewer_id, resolved_at = now(), updated_at = now()
    where id = challenge_record.id
    returning * into challenge_record;
    event_kind := 'rejected';
    notification_kind := 'team_challenge_rejected';
  else
    update public.team_challenges
    set status = 'withdrawn', resolved_by = viewer_id, resolved_at = now(), updated_at = now()
    where id = challenge_record.id
    returning * into challenge_record;
    event_kind := 'withdrawn';
    notification_kind := 'team_challenge_withdrawn';
  end if;

  insert into public.team_challenge_events (
    challenge_id, kind, version, actor_user_id, actor_team_id, proposal
  ) values (
    challenge_record.id, event_kind, challenge_record.version, viewer_id,
    actor_team_id, public._team_challenge_snapshot(challenge_record)
  );

  payload := jsonb_build_object(
    'scope', 'challenge', 'challengeId', challenge_record.id,
    'challengerTeamId', challenge_record.challenger_team_id,
    'challengerTeamName', challenger_name,
    'challengedTeamId', challenge_record.challenged_team_id,
    'challengedTeamName', challenged_name,
    'startsAt', challenge_record.starts_at, 'venue', challenge_record.venue,
    'version', challenge_record.version, 'status', challenge_record.status,
    'matchId', inserted_match_id
  );

  perform public._notify_team_challenge_managers(
    array[challenge_record.challenger_team_id, challenge_record.challenged_team_id],
    notification_kind, inserted_match_id, payload,
    'team-challenge-' || event_kind || ':' || challenge_record.id::text || ':' || challenge_record.version::text,
    viewer_id
  );

  return jsonb_build_object(
    'challengeId', challenge_record.id,
    'status', challenge_record.status,
    'matchId', challenge_record.accepted_match_id
  );
end;
$$;

create or replace function public.rpc_get_my_team_challenges(
  p_limit integer default 100
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  normalized_limit integer := least(greatest(coalesce(p_limit, 100), 1), 200);
  result_json jsonb;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;

  update public.team_challenges as challenge
  set status = 'expired', resolved_at = now(), updated_at = now()
  where challenge.status in ('pending', 'changes_requested')
    and challenge.starts_at <= now()
    and (
      public.is_team_manager(challenge.challenger_team_id, viewer_id)
      or public.is_team_manager(challenge.challenged_team_id, viewer_id)
    );

  select coalesce(jsonb_agg(item.data order by item.updated_at desc), '[]'::jsonb)
  into result_json
  from (
    select
      challenge.updated_at,
      jsonb_build_object(
        'id', challenge.id,
        'challengerTeamId', challenge.challenger_team_id,
        'challengerTeamName', challenger.name,
        'challengerLogoPath', challenger.logo_path,
        'challengedTeamId', challenge.challenged_team_id,
        'challengedTeamName', challenged.name,
        'challengedLogoPath', challenged.logo_path,
        'lastProposedByTeamId', challenge.last_proposed_by_team_id,
        'status', challenge.status,
        'version', challenge.version,
        'locationId', challenge.location_id,
        'region', location.region,
        'district', location.district,
        'township', location.township,
        'venue', challenge.venue,
        'startsAt', challenge.starts_at,
        'format', challenge.format,
        'durationMinutes', challenge.duration_minutes,
        'costAmount', challenge.cost_amount,
        'costUnit', challenge.cost_unit,
        'message', challenge.message,
        'rules', challenge.rules,
        'acceptedMatchId', challenge.accepted_match_id,
        'createdAt', challenge.created_at,
        'updatedAt', challenge.updated_at,
        'managedChallenger', public.is_team_manager(challenge.challenger_team_id, viewer_id),
        'managedChallenged', public.is_team_manager(challenge.challenged_team_id, viewer_id),
        'history', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', event.id,
            'kind', event.kind,
            'version', event.version,
            'actorTeamId', event.actor_team_id,
            'proposal', event.proposal,
            'createdAt', event.created_at
          ) order by event.created_at asc)
          from public.team_challenge_events as event
          where event.challenge_id = challenge.id
        ), '[]'::jsonb)
      ) as data
    from public.team_challenges as challenge
    join public.teams as challenger on challenger.id = challenge.challenger_team_id
    join public.teams as challenged on challenged.id = challenge.challenged_team_id
    join public.locations as location on location.id = challenge.location_id
    where public.is_team_manager(challenge.challenger_team_id, viewer_id)
      or public.is_team_manager(challenge.challenged_team_id, viewer_id)
    order by challenge.updated_at desc
    limit normalized_limit
  ) as item;

  return result_json;
end;
$$;

create or replace function public.can_view_match(
  p_match_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.matches as match_record
    where match_record.id = p_match_id
      and (
        match_record.visibility = 'public'
        or (
          p_user_id is not null
          and (
            public.is_active_team_member(match_record.home_team_id, p_user_id)
            or (
              match_record.away_team_id is not null
              and public.is_active_team_member(match_record.away_team_id, p_user_id)
            )
          )
        )
      )
  );
$$;

-- Preserve the mature Match Room payload functions behind access-checking
-- wrappers instead of duplicating their implementation here.
alter function public.rpc_get_match_room_state(uuid)
  rename to _rpc_get_match_room_state_unchecked;

create function public.rpc_get_match_room_state(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.can_view_match(p_match_id, auth.uid()) then
    raise exception 'match_not_available';
  end if;
  return public._rpc_get_match_room_state_unchecked(p_match_id);
end;
$$;

alter function public.rpc_get_match_room_details(uuid)
  rename to _rpc_get_match_room_details_unchecked;

create function public.rpc_get_match_room_details(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.can_view_match(p_match_id, auth.uid()) then
    raise exception 'match_not_available';
  end if;
  return public._rpc_get_match_room_details_unchecked(p_match_id);
end;
$$;

revoke all on function public._team_challenge_snapshot(public.team_challenges) from public, anon, authenticated;
revoke all on function public._notify_team_challenge_managers(uuid[], text, uuid, jsonb, text, uuid) from public, anon, authenticated;
revoke all on function public._validate_team_challenge_proposal(text, uuid, timestamptz, text, integer, integer, text, text, text) from public, anon, authenticated;
revoke all on function public._rpc_get_match_room_state_unchecked(uuid) from public, anon, authenticated;
revoke all on function public._rpc_get_match_room_details_unchecked(uuid) from public, anon, authenticated;
revoke all on function public.can_view_match(uuid, uuid) from public, anon;
revoke all on function public.rpc_create_team_challenge(uuid, uuid, text, uuid, timestamptz, text, integer, integer, text, text, text) from public, anon;
revoke all on function public.rpc_counter_team_challenge(uuid, text, uuid, timestamptz, text, integer, integer, text, text, text) from public, anon;
revoke all on function public.rpc_resolve_team_challenge(uuid, text) from public, anon;
revoke all on function public.rpc_get_my_team_challenges(integer) from public, anon;
revoke all on function public.rpc_get_match_room_state(uuid) from public;
revoke all on function public.rpc_get_match_room_details(uuid) from public;

grant execute on function public.can_view_match(uuid, uuid) to authenticated;
grant execute on function public.rpc_create_team_challenge(uuid, uuid, text, uuid, timestamptz, text, integer, integer, text, text, text) to authenticated;
grant execute on function public.rpc_counter_team_challenge(uuid, text, uuid, timestamptz, text, integer, integer, text, text, text) to authenticated;
grant execute on function public.rpc_resolve_team_challenge(uuid, text) to authenticated;
grant execute on function public.rpc_get_my_team_challenges(integer) to authenticated;
grant execute on function public.rpc_get_match_room_state(uuid) to anon, authenticated;
grant execute on function public.rpc_get_match_room_details(uuid) to anon, authenticated;
