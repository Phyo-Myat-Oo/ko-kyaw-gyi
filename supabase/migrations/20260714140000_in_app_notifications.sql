-- Private, in-app notifications. Copy is rendered by the client from the
-- notification kind and structured payload so it can respect the active
-- Myanmar/English language setting.
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in (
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
    'announcement'
  )),
  match_id uuid references public.matches(id) on delete cascade,
  request_id uuid references public.match_join_requests(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint notifications_payload_object_check check (jsonb_typeof(payload) = 'object')
);

create index if not exists notifications_user_read_created_idx
  on public.notifications (user_id, read_at, created_at desc);

create index if not exists notifications_match_created_idx
  on public.notifications (match_id, created_at desc)
  where match_id is not null;

create unique index if not exists notifications_user_dedupe_key_idx
  on public.notifications (user_id, dedupe_key)
  where dedupe_key is not null;

alter table public.notifications enable row level security;

revoke all on table public.notifications from public, anon, authenticated;

drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own
on public.notifications for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own
on public.notifications for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

-- Internal write helper. It is intentionally not callable through the Data
-- API; secure match RPCs below are the only application entry points that can
-- create notifications.
create or replace function public._create_notification(
  p_user_id uuid,
  p_kind text,
  p_match_id uuid,
  p_request_id uuid,
  p_payload jsonb,
  p_dedupe_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted_notification_id uuid;
begin
  if p_user_id is null then
    return null;
  end if;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'invalid_notification_payload';
  end if;

  insert into public.notifications (
    user_id,
    kind,
    match_id,
    request_id,
    payload,
    dedupe_key
  )
  values (
    p_user_id,
    p_kind,
    p_match_id,
    p_request_id,
    p_payload,
    nullif(trim(p_dedupe_key), '')
  )
  on conflict do nothing
  returning id into inserted_notification_id;

  return inserted_notification_id;
end;
$$;

create or replace function public._notify_match_managers(
  p_team_id uuid,
  p_kind text,
  p_match_id uuid,
  p_request_id uuid,
  p_payload jsonb,
  p_dedupe_key text default null,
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
    select team_member.user_id
    from public.team_members as team_member
    where team_member.team_id = p_team_id
      and team_member.status = 'active'
      and team_member.role in ('captain', 'co_captain')
      and (p_exclude_user_id is null or team_member.user_id <> p_exclude_user_id)
  loop
    perform public._create_notification(
      recipient_id,
      p_kind,
      p_match_id,
      p_request_id,
      p_payload,
      p_dedupe_key
    );
  end loop;
end;
$$;

-- A team request belongs to its requesting manager and all current team
-- managers. This keeps a co-captain informed without exposing the request to
-- unrelated teammates.
create or replace function public._notify_join_request_recipients(
  p_requester_id uuid,
  p_request_type text,
  p_requested_team_id uuid,
  p_kind text,
  p_match_id uuid,
  p_request_id uuid,
  p_payload jsonb,
  p_dedupe_key text default null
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
    select recipients.user_id
    from (
      select p_requester_id as user_id
      union
      select team_member.user_id
      from public.team_members as team_member
      where p_request_type = 'team'
        and p_requested_team_id is not null
        and team_member.team_id = p_requested_team_id
        and team_member.status = 'active'
        and team_member.role in ('captain', 'co_captain')
    ) as recipients
    where recipients.user_id is not null
  loop
    perform public._create_notification(
      recipient_id,
      p_kind,
      p_match_id,
      p_request_id,
      p_payload,
      p_dedupe_key
    );
  end loop;
end;
$$;

-- Team entries notify the active roster, while individual entries notify only
-- that player. This is used for match-wide notices such as venue changes.
create or replace function public._notify_confirmed_match_participants(
  p_match_id uuid,
  p_kind text,
  p_request_id uuid,
  p_payload jsonb,
  p_dedupe_key text default null,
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
    select recipients.user_id
    from (
      select participant.user_id
      from public.match_participants as participant
      where participant.match_id = p_match_id
        and participant.status = 'confirmed'
        and participant.user_id is not null

      union

      select team_member.user_id
      from public.match_participants as participant
      join public.team_members as team_member
        on team_member.team_id = participant.team_id
      where participant.match_id = p_match_id
        and participant.status = 'confirmed'
        and participant.team_id is not null
        and team_member.status = 'active'
    ) as recipients
    where p_exclude_user_id is null or recipients.user_id <> p_exclude_user_id
  loop
    perform public._create_notification(
      recipient_id,
      p_kind,
      p_match_id,
      p_request_id,
      p_payload,
      p_dedupe_key
    );
  end loop;
end;
$$;

-- Notification reads are deliberately served through RPCs instead of direct
-- table access. Both functions hard-scope operations to the current user.
create or replace function public.rpc_get_my_notifications(
  p_limit integer default 40,
  p_before timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  normalized_limit integer := least(greatest(coalesce(p_limit, 40), 1), 100);
  result_json jsonb;
begin
  if viewer_id is null then
    raise exception 'not_authenticated';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', notification.id,
        'kind', notification.kind,
        'matchId', notification.match_id,
        'requestId', notification.request_id,
        'payload', notification.payload,
        'readAt', notification.read_at,
        'createdAt', notification.created_at
      )
      order by notification.created_at desc
    ),
    '[]'::jsonb
  )
  into result_json
  from (
    select *
    from public.notifications
    where user_id = viewer_id
      and (p_before is null or created_at < p_before)
    order by created_at desc
    limit normalized_limit
  ) as notification;

  return result_json;
end;
$$;

create or replace function public.rpc_mark_notifications_read(
  p_notification_ids uuid[] default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  marked_count integer := 0;
begin
  if viewer_id is null then
    raise exception 'not_authenticated';
  end if;
  if p_notification_ids is not null and cardinality(p_notification_ids) = 0 then
    return 0;
  end if;

  update public.notifications
  set read_at = now()
  where user_id = viewer_id
    and read_at is null
    and (p_notification_ids is null or id = any(p_notification_ids));

  get diagnostics marked_count = row_count;
  return marked_count;
end;
$$;

-- In-app reminder generation. The client calls this while loading a signed-in
-- session; push/SMS delivery remains a later phase.
create or replace function public.rpc_sync_my_match_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  match_record record;
  notification_id uuid;
  created_count integer := 0;
begin
  if viewer_id is null then
    raise exception 'not_authenticated';
  end if;

  for match_record in
    select distinct
      match_row.id,
      coalesce(nullif(trim(match_row.title), ''), match_row.venue, 'Match') as title,
      match_row.starts_at,
      match_row.venue,
      match_row.area
    from public.matches as match_row
    where match_row.status in ('open', 'scheduled')
      and match_row.starts_at > now()
      and match_row.starts_at <= now() + interval '24 hours'
      and (
        public.is_team_manager(match_row.home_team_id, viewer_id)
        or exists (
          select 1
          from public.match_participants as participant
          where participant.match_id = match_row.id
            and participant.status = 'confirmed'
            and (
              participant.user_id = viewer_id
              or (
                participant.team_id is not null
                and public.is_active_team_member(participant.team_id, viewer_id)
              )
            )
        )
      )
  loop
    notification_id := public._create_notification(
      viewer_id,
      'match_reminder',
      match_record.id,
      null,
      jsonb_build_object(
        'matchTitle', match_record.title,
        'startsAt', match_record.starts_at,
        'venue', match_record.venue,
        'area', match_record.area
      ),
      'match-reminder:' || match_record.id::text || ':' ||
        ((match_record.starts_at at time zone 'Asia/Yangon')::date)::text
    );

    if notification_id is not null then
      created_count := created_count + 1;
    end if;
  end loop;

  return created_count;
end;
$$;

-- Join requests notify the match's captain/co-captains, while the decision
-- path notifies the requesting player or requesting team managers.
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
  match_title text;
  player_slots integer;
  team_slots integer;
  confirmed_count integer;
  next_status text;
  notification_kind text;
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

  select
    match_row.home_team_id,
    match_row.open_player_slots,
    match_row.open_team_slots,
    coalesce(nullif(trim(match_row.title), ''), match_row.venue, 'Match')
  into match_home_team_id, player_slots, team_slots, match_title
  from public.matches as match_row
  where match_row.id = request_row.match_id;

  if not found then
    raise exception 'match_not_found';
  end if;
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

    perform public._notify_join_request_recipients(
      request_row.requester_id,
      request_row.request_type,
      request_row.requested_team_id,
      'join_rejected',
      request_row.match_id,
      request_row.id,
      jsonb_build_object(
        'matchTitle', match_title,
        'requestType', request_row.request_type
      ),
      'join-rejected:' || request_row.id::text
    );

    return jsonb_build_object('status', 'rejected', 'requestId', request_row.id);
  end if;

  select count(*)::integer
  into confirmed_count
  from public.match_participants as participant
  where participant.match_id = request_row.match_id
    and participant.participant_type = request_row.request_type
    and participant.status = 'confirmed';

  if (request_row.request_type = 'player' and confirmed_count >= player_slots)
    or (request_row.request_type = 'team' and confirmed_count >= team_slots) then
    next_status := 'waitlisted';
    notification_kind := 'join_waitlisted';

    update public.match_join_requests
    set status = next_status, decided_by = auth.uid(), decided_at = now()
    where id = request_row.id;

    perform public._notify_join_request_recipients(
      request_row.requester_id,
      request_row.request_type,
      request_row.requested_team_id,
      notification_kind,
      request_row.match_id,
      request_row.id,
      jsonb_build_object(
        'matchTitle', match_title,
        'requestType', request_row.request_type
      ),
      'join-waitlisted:' || request_row.id::text
    );

    return jsonb_build_object('status', next_status, 'requestId', request_row.id);
  end if;

  next_status := 'confirmed';
  update public.match_join_requests
  set status = next_status, decided_by = auth.uid(), decided_at = now()
  where id = request_row.id;

  insert into public.match_participants (
    match_id,
    request_id,
    participant_type,
    user_id,
    team_id
  )
  values (
    request_row.match_id,
    request_row.id,
    request_row.request_type,
    case when request_row.request_type = 'player' then request_row.requester_id else null end,
    case when request_row.request_type = 'team' then request_row.requested_team_id else null end
  );

  perform public._notify_join_request_recipients(
    request_row.requester_id,
    request_row.request_type,
    request_row.requested_team_id,
    'join_accepted',
    request_row.match_id,
    request_row.id,
    jsonb_build_object(
      'matchTitle', match_title,
      'requestType', request_row.request_type
    ),
    'join-accepted:' || request_row.id::text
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
  match_title text;
  participant_name text;
  promoted_request public.match_join_requests%rowtype;
  promoted_found boolean := false;
  actor_is_request_team_manager boolean := false;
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

  select
    match_row.home_team_id,
    coalesce(nullif(trim(match_row.title), ''), match_row.venue, 'Match')
  into match_home_team_id, match_title
  from public.matches as match_row
  where match_row.id = request_row.match_id;

  if not found then
    raise exception 'match_not_found';
  end if;

  actor_is_request_team_manager := request_row.request_type = 'team'
    and public.is_team_manager(request_row.requested_team_id, auth.uid());

  if request_row.requester_id <> auth.uid()
    and not actor_is_request_team_manager
    and not public.is_team_manager(match_home_team_id, auth.uid()) then
    raise exception 'not_request_owner';
  end if;
  if request_row.status not in ('pending', 'waitlisted', 'confirmed') then
    raise exception 'request_not_cancellable';
  end if;

  if request_row.request_type = 'team' then
    select coalesce(team.name, 'Team')
    into participant_name
    from public.teams as team
    where team.id = request_row.requested_team_id;
  else
    select coalesce(profile.display_name, 'Player')
    into participant_name
    from public.profiles as profile
    where profile.id = request_row.requester_id;
  end if;

  update public.match_join_requests
  set status = 'cancelled', cancelled_at = now()
  where id = request_row.id;

  -- Match managers are alerted whenever an incoming request or confirmed
  -- participant withdraws. The actor does not receive their own alert.
  perform public._notify_match_managers(
    match_home_team_id,
    'participant_cancelled',
    request_row.match_id,
    request_row.id,
    jsonb_build_object(
      'matchTitle', match_title,
      'requestType', request_row.request_type,
      'participantName', coalesce(participant_name, 'Player'),
      'wasConfirmed', request_row.status = 'confirmed'
    ),
    'participant-cancelled:' || request_row.id::text,
    auth.uid()
  );

  -- A match manager may cancel another player or team's participation. Let the
  -- affected request recipients know, but do not notify someone about their
  -- own cancellation action.
  if request_row.requester_id <> auth.uid() and not actor_is_request_team_manager then
    perform public._notify_join_request_recipients(
      request_row.requester_id,
      request_row.request_type,
      request_row.requested_team_id,
      'participation_cancelled',
      request_row.match_id,
      request_row.id,
      jsonb_build_object(
        'matchTitle', match_title,
        'requestType', request_row.request_type
      ),
      'participation-cancelled:' || request_row.id::text
    );
  end if;

  if request_row.status <> 'confirmed' then
    return jsonb_build_object(
      'status', 'cancelled',
      'requestId', request_row.id,
      'promotedRequestId', null
    );
  end if;

  update public.match_participants
  set status = 'cancelled', cancelled_at = now()
  where request_id = request_row.id
    and status = 'confirmed';

  select *
  into promoted_request
  from public.match_join_requests
  where match_id = request_row.match_id
    and request_type = request_row.request_type
    and status = 'waitlisted'
  order by requested_at
  limit 1
  for update skip locked;

  promoted_found := found;

  if promoted_found then
    update public.match_join_requests
    set status = 'confirmed', decided_by = auth.uid(), decided_at = now()
    where id = promoted_request.id;

    insert into public.match_participants (
      match_id,
      request_id,
      participant_type,
      user_id,
      team_id
    )
    values (
      promoted_request.match_id,
      promoted_request.id,
      promoted_request.request_type,
      case when promoted_request.request_type = 'player' then promoted_request.requester_id else null end,
      case when promoted_request.request_type = 'team' then promoted_request.requested_team_id else null end
    );

    perform public._notify_join_request_recipients(
      promoted_request.requester_id,
      promoted_request.request_type,
      promoted_request.requested_team_id,
      'join_accepted',
      promoted_request.match_id,
      promoted_request.id,
      jsonb_build_object(
        'matchTitle', match_title,
        'requestType', promoted_request.request_type,
        'promotedFromWaitingList', true
      ),
      'join-accepted:' || promoted_request.id::text
    );
  end if;

  return jsonb_build_object(
    'status', 'cancelled',
    'requestId', request_row.id,
    'promotedRequestId', case when promoted_found then promoted_request.id else null end
  );
end;
$$;

-- A captain or co-captain can update the logistical details that affect travel
-- and attendance. Changes fan out to confirmed participants.
create or replace function public.rpc_update_match_logistics(
  p_match_id uuid,
  p_venue text,
  p_location_id uuid,
  p_starts_at timestamptz,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  match_row public.matches%rowtype;
  pending_request public.match_join_requests%rowtype;
  selected_township text;
  normalized_venue text := trim(p_venue);
  normalized_notes text := nullif(trim(p_notes), '');
  match_title text;
  venue_changed boolean := false;
  schedule_changed boolean := false;
  notification_update_token text := gen_random_uuid()::text;
  venue_notification_key text;
  schedule_notification_key text;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select *
  into match_row
  from public.matches
  where id = p_match_id
    and status in ('open', 'scheduled')
  for update;

  if not found then
    raise exception 'match_not_available';
  end if;
  if not public.is_team_manager(match_row.home_team_id, auth.uid()) then
    raise exception 'not_match_manager';
  end if;
  if normalized_venue is null
    or char_length(normalized_venue) < 2
    or char_length(normalized_venue) > 120 then
    raise exception 'invalid_venue';
  end if;
  if p_starts_at is null or p_starts_at <= now() + interval '10 minutes' then
    raise exception 'match_must_start_in_future';
  end if;
  if normalized_notes is not null and char_length(normalized_notes) > 2000 then
    raise exception 'notes_too_long';
  end if;

  select location_record.township
  into selected_township
  from public.locations as location_record
  where location_record.id = p_location_id;

  if not found then
    raise exception 'invalid_location';
  end if;

  venue_changed := match_row.venue is distinct from normalized_venue
    or match_row.location_id is distinct from p_location_id;
  schedule_changed := match_row.starts_at is distinct from p_starts_at;
  match_title := coalesce(nullif(trim(match_row.title), ''), match_row.venue, 'Match');

  update public.matches
  set
    venue = normalized_venue,
    location_id = p_location_id,
    area = selected_township,
    starts_at = p_starts_at,
    notes = normalized_notes
  where id = p_match_id;

  if venue_changed then
    venue_notification_key := 'venue-changed:' || p_match_id::text || ':' || notification_update_token;

    perform public._notify_confirmed_match_participants(
      p_match_id,
      'venue_changed',
      null,
      jsonb_build_object(
        'matchTitle', match_title,
        'oldVenue', match_row.venue,
        'oldArea', match_row.area,
        'newVenue', normalized_venue,
        'newArea', selected_township
      ),
      venue_notification_key,
      auth.uid()
    );

    for pending_request in
      select *
      from public.match_join_requests
      where match_id = p_match_id
        and status in ('pending', 'waitlisted')
    loop
      perform public._notify_join_request_recipients(
        pending_request.requester_id,
        pending_request.request_type,
        pending_request.requested_team_id,
        'venue_changed',
        p_match_id,
        pending_request.id,
        jsonb_build_object(
          'matchTitle', match_title,
          'oldVenue', match_row.venue,
          'oldArea', match_row.area,
          'newVenue', normalized_venue,
          'newArea', selected_township
        ),
        venue_notification_key
      );
    end loop;
  end if;

  if schedule_changed then
    schedule_notification_key := 'schedule-changed:' || p_match_id::text || ':' || notification_update_token;

    perform public._notify_confirmed_match_participants(
      p_match_id,
      'schedule_changed',
      null,
      jsonb_build_object(
        'matchTitle', match_title,
        'oldStartsAt', match_row.starts_at,
        'newStartsAt', p_starts_at
      ),
      schedule_notification_key,
      auth.uid()
    );

    for pending_request in
      select *
      from public.match_join_requests
      where match_id = p_match_id
        and status in ('pending', 'waitlisted')
    loop
      perform public._notify_join_request_recipients(
        pending_request.requester_id,
        pending_request.request_type,
        pending_request.requested_team_id,
        'schedule_changed',
        p_match_id,
        pending_request.id,
        jsonb_build_object(
          'matchTitle', match_title,
          'oldStartsAt', match_row.starts_at,
          'newStartsAt', p_starts_at
        ),
        schedule_notification_key
      );
    end loop;
  end if;

  return jsonb_build_object(
    'matchId', p_match_id,
    'venueChanged', venue_changed,
    'scheduleChanged', schedule_changed
  );
end;
$$;

-- Cancelling a match also cancels active join records and alerts confirmed,
-- pending, and waitlisted participants. The shared dedupe key prevents a team
-- manager who is also a confirmed participant from receiving duplicates.
create or replace function public.rpc_cancel_match(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  match_row public.matches%rowtype;
  request_row public.match_join_requests%rowtype;
  match_title text;
  cancelled_request_count integer := 0;
  notification_payload jsonb;
  cancellation_dedupe_key text;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select *
  into match_row
  from public.matches
  where id = p_match_id
    and status in ('open', 'scheduled')
  for update;

  if not found then
    raise exception 'match_not_available';
  end if;
  if not public.is_team_manager(match_row.home_team_id, auth.uid()) then
    raise exception 'not_match_manager';
  end if;

  match_title := coalesce(nullif(trim(match_row.title), ''), match_row.venue, 'Match');
  notification_payload := jsonb_build_object(
    'matchTitle', match_title,
    'startsAt', match_row.starts_at,
    'venue', match_row.venue,
    'area', match_row.area
  );
  cancellation_dedupe_key := 'match-cancelled:' || p_match_id::text;

  -- Notify every confirmed participant first, while the rows still have their
  -- confirmed status. Team participants fan out to active roster members.
  perform public._notify_confirmed_match_participants(
    p_match_id,
    'match_cancelled',
    null,
    notification_payload,
    cancellation_dedupe_key,
    auth.uid()
  );

  -- Pending and waitlisted requests are not in match_participants, so notify
  -- them through their request ownership path as well.
  for request_row in
    select *
    from public.match_join_requests
    where match_id = p_match_id
      and status in ('pending', 'waitlisted', 'confirmed')
  loop
    perform public._notify_join_request_recipients(
      request_row.requester_id,
      request_row.request_type,
      request_row.requested_team_id,
      'match_cancelled',
      p_match_id,
      request_row.id,
      notification_payload,
      cancellation_dedupe_key
    );
  end loop;

  update public.match_participants
  set status = 'cancelled', cancelled_at = now()
  where match_id = p_match_id
    and status = 'confirmed';

  update public.match_join_requests
  set status = 'cancelled', cancelled_at = now()
  where match_id = p_match_id
    and status in ('pending', 'waitlisted', 'confirmed');

  get diagnostics cancelled_request_count = row_count;

  update public.matches
  set status = 'cancelled'
  where id = p_match_id;

  return jsonb_build_object(
    'matchId', p_match_id,
    'status', 'cancelled',
    'cancelledRequests', cancelled_request_count
  );
end;
$$;

create or replace function public.rpc_post_match_announcement(
  p_match_id uuid,
  p_body text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  announcement_id uuid;
  home_team_id uuid;
  match_title text;
  author_name text;
  normalized_body text := trim(p_body);
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select
    match_row.home_team_id,
    coalesce(nullif(trim(match_row.title), ''), match_row.venue, 'Match')
  into home_team_id, match_title
  from public.matches as match_row
  where match_row.id = p_match_id
    and match_row.status in ('open', 'scheduled');

  if not found then
    raise exception 'match_not_available';
  end if;
  if not public.is_team_manager(home_team_id, auth.uid()) then
    raise exception 'not_match_manager';
  end if;
  if normalized_body is null or char_length(normalized_body) not between 1 and 600 then
    raise exception 'invalid_announcement';
  end if;

  insert into public.match_announcements (match_id, created_by, body)
  values (p_match_id, auth.uid(), normalized_body)
  returning id into announcement_id;

  select coalesce(profile.display_name, 'Organizer')
  into author_name
  from public.profiles as profile
  where profile.id = auth.uid();

  perform public._notify_confirmed_match_participants(
    p_match_id,
    'announcement',
    null,
    jsonb_build_object(
      'matchTitle', match_title,
      'announcementId', announcement_id,
      'authorName', coalesce(author_name, 'Organizer'),
      'body', normalized_body
    ),
    'announcement:' || announcement_id::text,
    auth.uid()
  );

  return announcement_id;
end;
$$;

-- Legacy team-membership requests share the notification center with match
-- requests. `scope: team` lets the client render a translated team-specific
-- message instead of treating this as a request for a match slot.
create or replace function public.rpc_request_join(target_team_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted_request_id uuid;
  target_team_name text;
  applicant_name text;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select team.name
  into target_team_name
  from public.teams as team
  where team.id = target_team_id
    and team.status = 'active';

  if not found then
    raise exception 'team_not_active';
  end if;
  if public.is_active_team_member(target_team_id, auth.uid()) then
    raise exception 'already_member';
  end if;

  insert into public.join_requests (team_id, user_id)
  values (target_team_id, auth.uid())
  returning id into inserted_request_id;

  select coalesce(profile.display_name, 'Player')
  into applicant_name
  from public.profiles as profile
  where profile.id = auth.uid();

  perform public._notify_match_managers(
    target_team_id,
    'join_request',
    null,
    null,
    jsonb_build_object(
      'scope', 'team',
      'teamId', target_team_id,
      'teamName', coalesce(target_team_name, 'Team'),
      'teamJoinRequestId', inserted_request_id,
      'requesterName', coalesce(applicant_name, 'Player')
    ),
    'team-join-request:' || inserted_request_id::text,
    auth.uid()
  );

  return inserted_request_id;
end;
$$;

create or replace function public.rpc_decide_join_request(
  request_id uuid,
  approve boolean
)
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
  target_team_name text;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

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

  select coalesce(team.name, 'Team')
  into target_team_name
  from public.teams as team
  where team.id = request_team_id;

  update public.join_requests
  set
    status = case
      when approve then 'approved'::public.join_request_status
      else 'rejected'::public.join_request_status
    end,
    decided_by = auth.uid(),
    decided_at = now()
  where id = request_id;

  if approve then
    insert into public.team_members (team_id, user_id, role, status)
    values (request_team_id, request_user_id, 'player', 'active')
    on conflict (team_id, user_id)
    do update set status = 'active', role = 'player', removed_at = null;
  end if;

  perform public._create_notification(
    request_user_id,
    case when approve then 'join_accepted' else 'join_rejected' end,
    null,
    null,
    jsonb_build_object(
      'scope', 'team',
      'teamId', request_team_id,
      'teamName', coalesce(target_team_name, 'Team'),
      'teamJoinRequestId', request_id
    ),
    case
      when approve then 'team-join-accepted:' || request_id::text
      else 'team-join-rejected:' || request_id::text
    end
  );

  return request_id;
end;
$$;

-- Security-definer helpers are strictly internal. Only the narrow client RPCs
-- below are callable by authenticated users; all of them perform their own
-- auth.uid() and ownership/captain checks.
revoke all on function public._create_notification(uuid, text, uuid, uuid, jsonb, text)
  from public, anon, authenticated;
revoke all on function public._notify_match_managers(uuid, text, uuid, uuid, jsonb, text, uuid)
  from public, anon, authenticated;
revoke all on function public._notify_join_request_recipients(uuid, text, uuid, text, uuid, uuid, jsonb, text)
  from public, anon, authenticated;
revoke all on function public._notify_confirmed_match_participants(uuid, text, uuid, jsonb, text, uuid)
  from public, anon, authenticated;

revoke all on function public.rpc_get_my_notifications(integer, timestamptz)
  from public, anon;
revoke all on function public.rpc_mark_notifications_read(uuid[])
  from public, anon;
revoke all on function public.rpc_sync_my_match_reminders()
  from public, anon;
revoke all on function public.rpc_request_match_join(uuid, text, uuid)
  from public, anon;
revoke all on function public.rpc_decide_match_join_request(uuid, boolean)
  from public, anon;
revoke all on function public.rpc_cancel_match_participation(uuid)
  from public, anon;
revoke all on function public.rpc_update_match_logistics(uuid, text, uuid, timestamptz, text)
  from public, anon;
revoke all on function public.rpc_cancel_match(uuid)
  from public, anon;
revoke all on function public.rpc_post_match_announcement(uuid, text)
  from public, anon;
revoke all on function public.rpc_request_join(uuid)
  from public, anon;
revoke all on function public.rpc_decide_join_request(uuid, boolean)
  from public, anon;

grant execute on function public.rpc_get_my_notifications(integer, timestamptz)
  to authenticated;
grant execute on function public.rpc_mark_notifications_read(uuid[])
  to authenticated;
grant execute on function public.rpc_sync_my_match_reminders()
  to authenticated;
grant execute on function public.rpc_request_match_join(uuid, text, uuid)
  to authenticated;
grant execute on function public.rpc_decide_match_join_request(uuid, boolean)
  to authenticated;
grant execute on function public.rpc_cancel_match_participation(uuid)
  to authenticated;
grant execute on function public.rpc_update_match_logistics(uuid, text, uuid, timestamptz, text)
  to authenticated;
grant execute on function public.rpc_cancel_match(uuid)
  to authenticated;
grant execute on function public.rpc_post_match_announcement(uuid, text)
  to authenticated;
grant execute on function public.rpc_request_join(uuid)
  to authenticated;
grant execute on function public.rpc_decide_join_request(uuid, boolean)
  to authenticated;
