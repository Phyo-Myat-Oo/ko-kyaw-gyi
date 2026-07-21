-- Trust and safety MVP. Sensitive reports, blocks, attendance decisions,
-- ratings, and moderation history stay behind security-definer RPCs.

alter table public.matches
  add column if not exists attendance_finalized_at timestamptz;

create table if not exists public.user_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_not_self_check check (blocker_id <> blocked_id)
);

create index if not exists user_blocks_blocked_idx
  on public.user_blocks (blocked_id, created_at desc);

create table if not exists public.user_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete restrict,
  reported_user_id uuid not null references auth.users(id) on delete restrict,
  match_id uuid references public.matches(id) on delete set null,
  category text not null check (category in (
    'harassment', 'unsafe_behavior', 'no_show', 'cheating', 'spam', 'other'
  )),
  details text not null check (char_length(trim(details)) between 10 and 1000),
  status text not null default 'open' check (status in (
    'open', 'reviewing', 'resolved', 'dismissed'
  )),
  moderator_id uuid references auth.users(id) on delete set null,
  moderator_notes text check (moderator_notes is null or char_length(moderator_notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  constraint user_reports_not_self_check check (reporter_id <> reported_user_id)
);

create index if not exists user_reports_status_created_idx
  on public.user_reports (status, created_at asc);
create index if not exists user_reports_reporter_created_idx
  on public.user_reports (reporter_id, created_at desc);
create index if not exists user_reports_reported_created_idx
  on public.user_reports (reported_user_id, created_at desc);

create table if not exists public.user_moderation_states (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'suspended')),
  reason text check (reason is null or char_length(reason) <= 1000),
  suspended_until timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references public.user_reports(id) on delete set null,
  subject_user_id uuid not null references auth.users(id) on delete restrict,
  moderator_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('resolve', 'dismiss', 'suspend', 'unsuspend')),
  notes text check (notes is null or char_length(notes) <= 2000),
  created_at timestamptz not null default now()
);

create index if not exists moderation_actions_subject_created_idx
  on public.moderation_actions (subject_user_id, created_at desc);

create table if not exists public.match_attendance (
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in (
    'pending', 'attended', 'no_show', 'excused'
  )),
  self_confirmed_at timestamptz,
  marked_by uuid references auth.users(id) on delete set null,
  marked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (match_id, user_id)
);

create index if not exists match_attendance_user_status_idx
  on public.match_attendance (user_id, status, updated_at desc);

create table if not exists public.sportsmanship_ratings (
  match_id uuid not null references public.matches(id) on delete cascade,
  rater_id uuid not null references auth.users(id) on delete cascade,
  rated_user_id uuid not null references auth.users(id) on delete cascade,
  score smallint not null check (score between 1 and 5),
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (match_id, rater_id, rated_user_id),
  constraint sportsmanship_ratings_not_self_check check (rater_id <> rated_user_id)
);

create index if not exists sportsmanship_ratings_rated_created_idx
  on public.sportsmanship_ratings (rated_user_id, created_at desc);

alter table public.user_blocks enable row level security;
alter table public.user_reports enable row level security;
alter table public.user_moderation_states enable row level security;
alter table public.moderation_actions enable row level security;
alter table public.match_attendance enable row level security;
alter table public.sportsmanship_ratings enable row level security;

revoke all on table public.user_blocks from public, anon, authenticated;
revoke all on table public.user_reports from public, anon, authenticated;
revoke all on table public.user_moderation_states from public, anon, authenticated;
revoke all on table public.moderation_actions from public, anon, authenticated;
revoke all on table public.match_attendance from public, anon, authenticated;
revoke all on table public.sportsmanship_ratings from public, anon, authenticated;

create or replace function public.is_app_admin(
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select coalesce((
    select
      coalesce(raw_app_meta_data ->> 'is_admin' = 'true', false)
      or raw_app_meta_data ->> 'role' = 'admin'
    from auth.users
    where id = p_user_id
  ), false);
$$;

create or replace function public.is_user_suspended(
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
    from public.user_moderation_states
    where user_id = p_user_id
      and status = 'suspended'
      and (suspended_until is null or suspended_until > now())
  );
$$;

create or replace function public.users_are_blocked(
  p_first_user_id uuid,
  p_second_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_blocks
    where (blocker_id = p_first_user_id and blocked_id = p_second_user_id)
       or (blocker_id = p_second_user_id and blocked_id = p_first_user_id)
  );
$$;

create or replace function public.is_match_player(
  p_match_id uuid,
  p_user_id uuid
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
        public.is_active_team_member(match_record.home_team_id, p_user_id)
        or (
          match_record.away_team_id is not null
          and public.is_active_team_member(match_record.away_team_id, p_user_id)
        )
        or exists (
          select 1
          from public.match_participants as participant
          where participant.match_id = match_record.id
            and participant.status = 'confirmed'
            and participant.cancelled_at is null
            and (
              (participant.participant_type = 'player' and participant.user_id = p_user_id)
              or (
                participant.participant_type = 'team'
                and participant.team_id is not null
                and public.is_active_team_member(participant.team_id, p_user_id)
              )
            )
        )
      )
  );
$$;

create or replace function public._match_has_ended(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select now() >= starts_at + make_interval(mins => duration_minutes)
    from public.matches
    where id = p_match_id
  ), false);
$$;

create or replace function public._match_eligible_players(p_match_id uuid)
returns table (user_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select distinct eligible.user_id
  from (
    select member.user_id
    from public.matches as match_record
    join public.team_members as member
      on member.team_id in (match_record.home_team_id, match_record.away_team_id)
    where match_record.id = p_match_id
      and member.status = 'active'

    union

    select participant.user_id
    from public.match_participants as participant
    where participant.match_id = p_match_id
      and participant.participant_type = 'player'
      and participant.status = 'confirmed'
      and participant.cancelled_at is null
      and participant.user_id is not null

    union

    select member.user_id
    from public.match_participants as participant
    join public.team_members as member on member.team_id = participant.team_id
    where participant.match_id = p_match_id
      and participant.participant_type = 'team'
      and participant.status = 'confirmed'
      and participant.cancelled_at is null
      and member.status = 'active'
  ) as eligible
  where eligible.user_id is not null;
$$;

create or replace function public._ensure_match_attendance(p_match_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.match_attendance (match_id, user_id)
  select p_match_id, eligible.user_id
  from public._match_eligible_players(p_match_id) as eligible
  on conflict (match_id, user_id) do nothing;
$$;

create or replace function public.rpc_set_user_block(
  p_user_id uuid,
  p_blocked boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if p_user_id is null or p_user_id = viewer_id then raise exception 'invalid_block_target'; end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'user_not_found';
  end if;

  if coalesce(p_blocked, true) then
    insert into public.user_blocks (blocker_id, blocked_id)
    values (viewer_id, p_user_id)
    on conflict (blocker_id, blocked_id) do nothing;
  else
    delete from public.user_blocks
    where blocker_id = viewer_id and blocked_id = p_user_id;
  end if;

  return jsonb_build_object('userId', p_user_id, 'blocked', coalesce(p_blocked, true));
end;
$$;

create or replace function public.rpc_report_user(
  p_user_id uuid,
  p_category text,
  p_details text,
  p_match_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  inserted_id uuid;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  if p_user_id is null or p_user_id = viewer_id then raise exception 'invalid_report_target'; end if;
  if p_category not in ('harassment', 'unsafe_behavior', 'no_show', 'cheating', 'spam', 'other') then
    raise exception 'invalid_report_category';
  end if;
  if char_length(trim(coalesce(p_details, ''))) not between 10 and 1000 then
    raise exception 'invalid_report_details';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'user_not_found';
  end if;
  if p_match_id is not null and (
    not public.can_view_match(p_match_id, viewer_id)
    or not (
      public.is_match_player(p_match_id, viewer_id)
      or exists (
        select 1 from public.matches
        where id = p_match_id and public.is_team_manager(created_by_team_id, viewer_id)
      )
    )
    or not public.is_match_player(p_match_id, p_user_id)
  ) then
    raise exception 'invalid_match_report_context';
  end if;

  insert into public.user_reports (
    reporter_id, reported_user_id, match_id, category, details
  ) values (
    viewer_id, p_user_id, p_match_id, p_category, trim(p_details)
  ) returning id into inserted_id;

  return inserted_id;
end;
$$;

create or replace function public.rpc_get_match_trust_state(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  manager_access boolean;
  player_access boolean;
  ended boolean;
  finalized_at timestamptz;
  players_json jsonb;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if not public.can_view_match(p_match_id, viewer_id) then raise exception 'match_not_available'; end if;

  select
    public.is_team_manager(match_record.created_by_team_id, viewer_id),
    match_record.attendance_finalized_at
  into manager_access, finalized_at
  from public.matches as match_record
  where match_record.id = p_match_id;
  if not found then raise exception 'match_not_found'; end if;

  player_access := public.is_match_player(p_match_id, viewer_id);
  if not manager_access and not player_access then raise exception 'not_match_participant'; end if;

  ended := public._match_has_ended(p_match_id);
  perform public._ensure_match_attendance(p_match_id);

  select coalesce(jsonb_agg(jsonb_build_object(
    'userId', profile.id,
    'name', profile.display_name,
    'photoUrl', profile.photo_url,
    'attendanceStatus', attendance.status,
    'selfConfirmed', attendance.self_confirmed_at is not null,
    'blockedByMe', block.blocked_id is not null,
    'myRating', my_rating.score,
    'sportsmanship', received.average_score,
    'ratingCount', coalesce(received.rating_count, 0),
    'isMe', profile.id = viewer_id
  ) order by profile.display_name), '[]'::jsonb)
  into players_json
  from public.match_attendance as attendance
  join public.profiles as profile on profile.id = attendance.user_id
  left join public.user_blocks as block
    on block.blocker_id = viewer_id and block.blocked_id = profile.id
  left join public.sportsmanship_ratings as my_rating
    on my_rating.match_id = p_match_id
    and my_rating.rater_id = viewer_id
    and my_rating.rated_user_id = profile.id
  left join lateral (
    select round(avg(rating.score)::numeric, 1) as average_score, count(*) as rating_count
    from public.sportsmanship_ratings as rating
    where rating.rated_user_id = profile.id
  ) as received on true
  where attendance.match_id = p_match_id;

  return jsonb_build_object(
    'matchId', p_match_id,
    'ended', ended,
    'isManager', manager_access,
    'isParticipant', player_access,
    'attendanceFinalizedAt', finalized_at,
    'players', players_json
  );
end;
$$;

create or replace function public.rpc_confirm_my_attendance(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  if not public._match_has_ended(p_match_id) then raise exception 'match_not_ended'; end if;
  if not public.is_match_player(p_match_id, viewer_id) then raise exception 'not_match_participant'; end if;
  if exists (select 1 from public.matches where id = p_match_id and attendance_finalized_at is not null) then
    raise exception 'attendance_finalized';
  end if;

  insert into public.match_attendance (
    match_id, user_id, status, self_confirmed_at, marked_by, marked_at, updated_at
  ) values (
    p_match_id, viewer_id, 'attended', now(), viewer_id, now(), now()
  ) on conflict (match_id, user_id) do update set
    status = 'attended', self_confirmed_at = now(), marked_by = viewer_id,
    marked_at = now(), updated_at = now();

  return jsonb_build_object('matchId', p_match_id, 'status', 'attended');
end;
$$;

create or replace function public.rpc_set_match_attendance(
  p_match_id uuid,
  p_user_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  creator_team_id uuid;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  if p_status not in ('attended', 'no_show', 'excused') then raise exception 'invalid_attendance_status'; end if;
  if not public._match_has_ended(p_match_id) then raise exception 'match_not_ended'; end if;

  select created_by_team_id into creator_team_id
  from public.matches
  where id = p_match_id and attendance_finalized_at is null;
  if creator_team_id is null then raise exception 'attendance_finalized'; end if;
  if not public.is_team_manager(creator_team_id, viewer_id) then raise exception 'not_match_manager'; end if;
  if not public.is_match_player(p_match_id, p_user_id) then raise exception 'invalid_attendance_target'; end if;

  insert into public.match_attendance (
    match_id, user_id, status, marked_by, marked_at, updated_at
  ) values (
    p_match_id, p_user_id, p_status, viewer_id, now(), now()
  ) on conflict (match_id, user_id) do update set
    status = excluded.status, marked_by = viewer_id, marked_at = now(), updated_at = now();

  return jsonb_build_object('matchId', p_match_id, 'userId', p_user_id, 'status', p_status);
end;
$$;

create or replace function public.rpc_finalize_match_attendance(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  creator_team_id uuid;
  no_show_count integer;
  attended_count integer;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  if not public._match_has_ended(p_match_id) then raise exception 'match_not_ended'; end if;

  select created_by_team_id into creator_team_id
  from public.matches
  where id = p_match_id
  for update;
  if creator_team_id is null then raise exception 'match_not_found'; end if;
  if not public.is_team_manager(creator_team_id, viewer_id) then raise exception 'not_match_manager'; end if;

  perform public._ensure_match_attendance(p_match_id);
  if exists (
    select 1 from public.match_attendance
    where match_id = p_match_id and status = 'pending'
  ) then
    raise exception 'attendance_incomplete';
  end if;

  update public.matches
  set attendance_finalized_at = coalesce(attendance_finalized_at, now()),
      status = 'completed', updated_at = now()
  where id = p_match_id;

  select
    count(*) filter (where status = 'no_show'),
    count(*) filter (where status = 'attended')
  into no_show_count, attended_count
  from public.match_attendance
  where match_id = p_match_id;

  return jsonb_build_object(
    'matchId', p_match_id,
    'attended', attended_count,
    'noShows', no_show_count,
    'finalizedAt', now()
  );
end;
$$;

create or replace function public.rpc_rate_sportsmanship(
  p_match_id uuid,
  p_user_id uuid,
  p_score integer,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  if not public._match_has_ended(p_match_id) then raise exception 'match_not_ended'; end if;
  if p_user_id = viewer_id then raise exception 'cannot_rate_self'; end if;
  if p_score not between 1 and 5 then raise exception 'invalid_rating'; end if;
  if char_length(coalesce(p_note, '')) > 500 then raise exception 'rating_note_too_long'; end if;
  if not public.is_match_player(p_match_id, viewer_id)
    or not public.is_match_player(p_match_id, p_user_id) then
    raise exception 'not_match_participant';
  end if;
  if public.users_are_blocked(viewer_id, p_user_id) then raise exception 'interaction_blocked'; end if;

  insert into public.sportsmanship_ratings (
    match_id, rater_id, rated_user_id, score, note
  ) values (
    p_match_id, viewer_id, p_user_id, p_score, nullif(trim(p_note), '')
  ) on conflict (match_id, rater_id, rated_user_id) do update set
    score = excluded.score, note = excluded.note, updated_at = now();

  return jsonb_build_object('matchId', p_match_id, 'userId', p_user_id, 'score', p_score);
end;
$$;

create or replace function public.rpc_get_my_safety_center()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  viewer_id uuid := auth.uid();
  result_json jsonb;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;

  select jsonb_build_object(
    'verification', jsonb_build_object(
      'email', auth_user.email,
      'emailVerified', auth_user.email_confirmed_at is not null,
      'phone', auth_user.phone,
      'phoneVerified', auth_user.phone_confirmed_at is not null
    ),
    'isAdmin', public.is_app_admin(viewer_id),
    'moderationStatus', coalesce(moderation.status, 'active'),
    'suspendedUntil', moderation.suspended_until,
    'stats', jsonb_build_object(
      'attended', coalesce(attendance.attended, 0),
      'noShows', coalesce(attendance.no_shows, 0),
      'excused', coalesce(attendance.excused, 0),
      'sportsmanship', ratings.average_score,
      'ratingCount', coalesce(ratings.rating_count, 0),
      'organizerReliability', organizer.reliability,
      'organizedMatches', coalesce(organizer.organized_matches, 0)
    ),
    'blocks', coalesce(blocks.items, '[]'::jsonb),
    'reports', coalesce(reports.items, '[]'::jsonb)
  ) into result_json
  from auth.users as auth_user
  left join public.user_moderation_states as moderation on moderation.user_id = auth_user.id
  left join lateral (
    select
      count(*) filter (where status = 'attended') as attended,
      count(*) filter (where status = 'no_show') as no_shows,
      count(*) filter (where status = 'excused') as excused
    from public.match_attendance
    where user_id = viewer_id and status <> 'pending'
  ) as attendance on true
  left join lateral (
    select round(avg(score)::numeric, 1) as average_score, count(*) as rating_count
    from public.sportsmanship_ratings
    where rated_user_id = viewer_id
  ) as ratings on true
  left join lateral (
    select
      case when count(*) = 0 then null else
        round(100.0 * count(*) filter (where match_record.status = 'completed') / count(*))
      end as reliability,
      count(*) as organized_matches
    from public.matches as match_record
    where public.is_team_manager(match_record.created_by_team_id, viewer_id)
      and match_record.status in ('completed', 'cancelled')
  ) as organizer on true
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'userId', profile.id,
      'name', profile.display_name,
      'photoUrl', profile.photo_url,
      'blockedAt', block.created_at
    ) order by block.created_at desc) as items
    from public.user_blocks as block
    join public.profiles as profile on profile.id = block.blocked_id
    where block.blocker_id = viewer_id
  ) as blocks on true
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'id', report.id,
      'reportedName', profile.display_name,
      'category', report.category,
      'status', report.status,
      'createdAt', report.created_at
    ) order by report.created_at desc) as items
    from public.user_reports as report
    join public.profiles as profile on profile.id = report.reported_user_id
    where report.reporter_id = viewer_id
  ) as reports on true
  where auth_user.id = viewer_id;

  return result_json;
end;
$$;

create or replace function public.rpc_get_admin_reports(p_limit integer default 100)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  result_json jsonb;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_app_admin(viewer_id) then raise exception 'admin_required'; end if;

  select coalesce(jsonb_agg(item.data order by item.created_at asc), '[]'::jsonb)
  into result_json
  from (
    select report.created_at, jsonb_build_object(
      'id', report.id,
      'reporterId', report.reporter_id,
      'reporterName', reporter.display_name,
      'reportedUserId', report.reported_user_id,
      'reportedName', reported.display_name,
      'matchId', report.match_id,
      'category', report.category,
      'details', report.details,
      'status', report.status,
      'moderatorNotes', report.moderator_notes,
      'createdAt', report.created_at,
      'moderationStatus', coalesce(state.status, 'active'),
      'suspendedUntil', state.suspended_until
    ) as data
    from public.user_reports as report
    join public.profiles as reporter on reporter.id = report.reporter_id
    join public.profiles as reported on reported.id = report.reported_user_id
    left join public.user_moderation_states as state on state.user_id = report.reported_user_id
    where report.status in ('open', 'reviewing')
    order by report.created_at asc
    limit least(greatest(coalesce(p_limit, 100), 1), 200)
  ) as item;

  return result_json;
end;
$$;

create or replace function public.rpc_moderate_report(
  p_report_id uuid,
  p_action text,
  p_notes text default null,
  p_suspended_until timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  report_record public.user_reports;
  next_status text;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_app_admin(viewer_id) then raise exception 'admin_required'; end if;
  if p_action not in ('resolve', 'dismiss', 'suspend', 'unsuspend') then
    raise exception 'invalid_moderation_action';
  end if;
  if char_length(coalesce(p_notes, '')) > 2000 then raise exception 'moderation_notes_too_long'; end if;
  if p_action = 'suspend' and p_suspended_until is not null and p_suspended_until <= now() then
    raise exception 'invalid_suspension_end';
  end if;

  select * into report_record
  from public.user_reports
  where id = p_report_id
  for update;
  if not found then raise exception 'report_not_found'; end if;

  next_status := case when p_action = 'dismiss' then 'dismissed' else 'resolved' end;
  update public.user_reports
  set status = next_status,
      moderator_id = viewer_id,
      moderator_notes = nullif(trim(p_notes), ''),
      resolved_at = now(),
      updated_at = now()
  where id = p_report_id;

  if p_action = 'suspend' then
    insert into public.user_moderation_states (
      user_id, status, reason, suspended_until, updated_by, updated_at
    ) values (
      report_record.reported_user_id, 'suspended', nullif(trim(p_notes), ''),
      coalesce(p_suspended_until, now() + interval '7 days'), viewer_id, now()
    ) on conflict (user_id) do update set
      status = 'suspended', reason = excluded.reason,
      suspended_until = excluded.suspended_until, updated_by = viewer_id, updated_at = now();
  elsif p_action = 'unsuspend' then
    insert into public.user_moderation_states (
      user_id, status, reason, suspended_until, updated_by, updated_at
    ) values (
      report_record.reported_user_id, 'active', nullif(trim(p_notes), ''),
      null, viewer_id, now()
    ) on conflict (user_id) do update set
      status = 'active', reason = excluded.reason,
      suspended_until = null, updated_by = viewer_id, updated_at = now();
  end if;

  insert into public.moderation_actions (
    report_id, subject_user_id, moderator_id, action, notes
  ) values (
    report_record.id, report_record.reported_user_id, viewer_id,
    p_action, nullif(trim(p_notes), '')
  );

  return jsonb_build_object(
    'reportId', report_record.id,
    'status', next_status,
    'action', p_action,
    'userId', report_record.reported_user_id
  );
end;
$$;

-- Add block and suspension checks around the existing mature interaction RPCs.
alter function public.rpc_request_join(uuid)
  rename to _rpc_request_join_without_safety_check;

create function public.rpc_request_join(target_team_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  if exists (
    select 1
    from public.team_members as manager
    where manager.team_id = target_team_id
      and manager.status = 'active'
      and manager.role in ('captain', 'co_captain')
      and public.users_are_blocked(viewer_id, manager.user_id)
  ) then raise exception 'interaction_blocked'; end if;
  return public._rpc_request_join_without_safety_check(target_team_id);
end;
$$;

alter function public.rpc_request_match_join(uuid, text, uuid)
  rename to _rpc_request_match_join_without_safety_check;

create function public.rpc_request_match_join(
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
  viewer_id uuid := auth.uid();
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  if exists (
    select 1
    from public.matches as match_record
    join public.team_members as manager on manager.team_id = match_record.created_by_team_id
    where match_record.id = p_match_id
      and manager.status = 'active'
      and manager.role in ('captain', 'co_captain')
      and public.users_are_blocked(viewer_id, manager.user_id)
  ) then raise exception 'interaction_blocked'; end if;
  return public._rpc_request_match_join_without_safety_check(p_match_id, p_request_type, p_team_id);
end;
$$;

alter function public.rpc_create_team_challenge(uuid, uuid, text, uuid, timestamptz, text, integer, integer, text, text, text)
  rename to _rpc_create_team_challenge_without_safety_check;

create function public.rpc_create_team_challenge(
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
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  if exists (
    select 1
    from public.team_members as manager
    where manager.team_id = p_challenged_team_id
      and manager.status = 'active'
      and manager.role in ('captain', 'co_captain')
      and public.users_are_blocked(viewer_id, manager.user_id)
  ) then raise exception 'interaction_blocked'; end if;
  return public._rpc_create_team_challenge_without_safety_check(
    p_challenger_team_id, p_challenged_team_id, p_venue, p_location_id,
    p_starts_at, p_format, p_duration_minutes, p_cost_amount, p_cost_unit,
    p_message, p_rules
  );
end;
$$;

alter function public.rpc_counter_team_challenge(uuid, text, uuid, timestamptz, text, integer, integer, text, text, text)
  rename to _rpc_counter_team_challenge_without_safety_check;

create function public.rpc_counter_team_challenge(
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
  other_team_id uuid;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  select case
    when public.is_team_manager(challenger_team_id, viewer_id) then challenged_team_id
    when public.is_team_manager(challenged_team_id, viewer_id) then challenger_team_id
  end into other_team_id
  from public.team_challenges where id = p_challenge_id;
  if other_team_id is not null and exists (
    select 1 from public.team_members as manager
    where manager.team_id = other_team_id
      and manager.status = 'active'
      and manager.role in ('captain', 'co_captain')
      and public.users_are_blocked(viewer_id, manager.user_id)
  ) then raise exception 'interaction_blocked'; end if;
  return public._rpc_counter_team_challenge_without_safety_check(
    p_challenge_id, p_venue, p_location_id, p_starts_at, p_format,
    p_duration_minutes, p_cost_amount, p_cost_unit, p_message, p_rules
  );
end;
$$;

revoke all on function public.is_app_admin(uuid) from public, anon, authenticated;
revoke all on function public.is_user_suspended(uuid) from public, anon, authenticated;
revoke all on function public.users_are_blocked(uuid, uuid) from public, anon, authenticated;
revoke all on function public.is_match_player(uuid, uuid) from public, anon, authenticated;
revoke all on function public._match_has_ended(uuid) from public, anon, authenticated;
revoke all on function public._match_eligible_players(uuid) from public, anon, authenticated;
revoke all on function public._ensure_match_attendance(uuid) from public, anon, authenticated;
revoke all on function public._rpc_request_join_without_safety_check(uuid) from public, anon, authenticated;
revoke all on function public._rpc_request_match_join_without_safety_check(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public._rpc_create_team_challenge_without_safety_check(uuid, uuid, text, uuid, timestamptz, text, integer, integer, text, text, text) from public, anon, authenticated;
revoke all on function public._rpc_counter_team_challenge_without_safety_check(uuid, text, uuid, timestamptz, text, integer, integer, text, text, text) from public, anon, authenticated;

revoke all on function public.rpc_set_user_block(uuid, boolean) from public, anon;
revoke all on function public.rpc_report_user(uuid, text, text, uuid) from public, anon;
revoke all on function public.rpc_get_match_trust_state(uuid) from public, anon;
revoke all on function public.rpc_confirm_my_attendance(uuid) from public, anon;
revoke all on function public.rpc_set_match_attendance(uuid, uuid, text) from public, anon;
revoke all on function public.rpc_finalize_match_attendance(uuid) from public, anon;
revoke all on function public.rpc_rate_sportsmanship(uuid, uuid, integer, text) from public, anon;
revoke all on function public.rpc_get_my_safety_center() from public, anon;
revoke all on function public.rpc_get_admin_reports(integer) from public, anon;
revoke all on function public.rpc_moderate_report(uuid, text, text, timestamptz) from public, anon;
revoke all on function public.rpc_request_join(uuid) from public, anon;
revoke all on function public.rpc_request_match_join(uuid, text, uuid) from public, anon;
revoke all on function public.rpc_create_team_challenge(uuid, uuid, text, uuid, timestamptz, text, integer, integer, text, text, text) from public, anon;
revoke all on function public.rpc_counter_team_challenge(uuid, text, uuid, timestamptz, text, integer, integer, text, text, text) from public, anon;

grant execute on function public.rpc_set_user_block(uuid, boolean) to authenticated;
grant execute on function public.rpc_report_user(uuid, text, text, uuid) to authenticated;
grant execute on function public.rpc_get_match_trust_state(uuid) to authenticated;
grant execute on function public.rpc_confirm_my_attendance(uuid) to authenticated;
grant execute on function public.rpc_set_match_attendance(uuid, uuid, text) to authenticated;
grant execute on function public.rpc_finalize_match_attendance(uuid) to authenticated;
grant execute on function public.rpc_rate_sportsmanship(uuid, uuid, integer, text) to authenticated;
grant execute on function public.rpc_get_my_safety_center() to authenticated;
grant execute on function public.rpc_get_admin_reports(integer) to authenticated;
grant execute on function public.rpc_moderate_report(uuid, text, text, timestamptz) to authenticated;
grant execute on function public.rpc_request_join(uuid) to authenticated;
grant execute on function public.rpc_request_match_join(uuid, text, uuid) to authenticated;
grant execute on function public.rpc_create_team_challenge(uuid, uuid, text, uuid, timestamptz, text, integer, integer, text, text, text) to authenticated;
grant execute on function public.rpc_counter_team_challenge(uuid, text, uuid, timestamptz, text, integer, integer, text, text, text) to authenticated;
