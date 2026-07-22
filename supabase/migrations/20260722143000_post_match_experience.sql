-- Complete post-match results, corrections, MVP voting, and history.
-- All writes and private reads are RPC-only.

alter table public.matches
  drop constraint if exists matches_open_team_slots_check;

alter table public.matches
  add constraint matches_open_team_slots_check
  check (open_team_slots between 0 and 1);

alter table public.matches
  add column if not exists mvp_voting_opened_at timestamptz,
  add column if not exists mvp_voting_closes_at timestamptz;

alter table public.matches
  drop constraint if exists matches_mvp_window_check;

alter table public.matches
  add constraint matches_mvp_window_check check (
    (mvp_voting_opened_at is null and mvp_voting_closes_at is null)
    or (
      mvp_voting_opened_at is not null
      and mvp_voting_closes_at = mvp_voting_opened_at + interval '48 hours'
    )
  );

create table public.match_result_rounds (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  version integer not null check (version > 0),
  state text not null default 'pending' check (state in ('pending', 'disputed', 'confirmed')),
  outcome text check (outcome in ('played', 'no_contest')),
  home_score integer check (home_score between 0 and 99),
  away_score integer check (away_score between 0 and 99),
  opened_by_user_id uuid not null references auth.users(id) on delete restrict,
  opened_by_team_id uuid not null references public.teams(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unique (match_id, version),
  constraint match_result_rounds_canonical_result_check check (
    (outcome is null and home_score is null and away_score is null)
    or (outcome = 'played' and home_score is not null and away_score is not null)
    or (outcome = 'no_contest' and home_score is null and away_score is null)
  ),
  constraint match_result_rounds_confirmation_check check (
    (state = 'confirmed' and outcome is not null and confirmed_at is not null)
    or (state <> 'confirmed' and outcome is null and home_score is null and away_score is null and confirmed_at is null)
  )
);

create index match_result_rounds_match_version_idx
  on public.match_result_rounds (match_id, version desc);
create index match_result_rounds_opened_by_user_idx
  on public.match_result_rounds (opened_by_user_id);
create index match_result_rounds_opened_by_team_idx
  on public.match_result_rounds (opened_by_team_id);

create table public.match_result_reports (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.match_result_rounds(id) on delete cascade,
  reporting_team_id uuid not null references public.teams(id) on delete restrict,
  reporting_user_id uuid not null references auth.users(id) on delete restrict,
  revision integer not null check (revision > 0),
  outcome text not null check (outcome in ('played', 'no_contest')),
  home_score integer check (home_score between 0 and 99),
  away_score integer check (away_score between 0 and 99),
  created_at timestamptz not null default now(),
  unique (round_id, reporting_team_id, revision),
  constraint match_result_reports_result_check check (
    (outcome = 'played' and home_score is not null and away_score is not null)
    or (outcome = 'no_contest' and home_score is null and away_score is null)
  )
);

create index match_result_reports_round_team_revision_idx
  on public.match_result_reports (round_id, reporting_team_id, revision desc);
create index match_result_reports_team_idx
  on public.match_result_reports (reporting_team_id);
create index match_result_reports_user_idx
  on public.match_result_reports (reporting_user_id);

create table public.match_result_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  round_id uuid not null references public.match_result_rounds(id) on delete cascade,
  kind text not null check (kind in (
    'submitted', 'revised', 'disputed', 'confirmed', 'correction_opened'
  )),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_team_id uuid references public.teams(id) on delete set null,
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now()
);

create index match_result_events_match_created_idx
  on public.match_result_events (match_id, created_at desc);
create index match_result_events_round_idx
  on public.match_result_events (round_id);
create index match_result_events_actor_user_idx
  on public.match_result_events (actor_user_id);
create index match_result_events_actor_team_idx
  on public.match_result_events (actor_team_id);

create table public.match_mvp_votes (
  match_id uuid not null references public.matches(id) on delete cascade,
  voter_id uuid not null references auth.users(id) on delete cascade,
  nominee_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (match_id, voter_id),
  constraint match_mvp_votes_not_self_check check (voter_id <> nominee_id)
);

create index match_mvp_votes_match_nominee_idx
  on public.match_mvp_votes (match_id, nominee_id);
create index match_mvp_votes_voter_idx
  on public.match_mvp_votes (voter_id);
create index match_mvp_votes_nominee_idx
  on public.match_mvp_votes (nominee_id);

alter table public.match_result_rounds enable row level security;
alter table public.match_result_reports enable row level security;
alter table public.match_result_events enable row level security;
alter table public.match_mvp_votes enable row level security;

revoke all on table public.match_result_rounds from public, anon, authenticated;
revoke all on table public.match_result_reports from public, anon, authenticated;
revoke all on table public.match_result_events from public, anon, authenticated;
revoke all on table public.match_mvp_votes from public, anon, authenticated;

-- Retire the unfinished legacy score API and its broad authenticated read policy.
drop policy if exists score_reports_select_authenticated on public.score_reports;
drop policy if exists score_reports_insert_match_captain on public.score_reports;
drop policy if exists score_reports_update_match_captain on public.score_reports;
revoke all on table public.score_reports from public, anon, authenticated;
revoke execute on function public.rpc_submit_score_report(uuid, integer, integer)
  from public, anon, authenticated;
revoke execute on function public.reconcile_match_score(uuid)
  from public, anon, authenticated;

-- Assign the single confirmed opponent team to the away side and clear it if
-- that participation is later cancelled. Direct challenge matches already use
-- the same away team and pass through unchanged.
create or replace function public._sync_match_away_team()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  current_away_team_id uuid;
  replacement_team_id uuid;
begin
  if tg_op in ('INSERT', 'UPDATE')
    and new.participant_type = 'team'
    and new.team_id is not null
    and new.status = 'confirmed'
    and new.cancelled_at is null then
    select away_team_id into current_away_team_id
    from public.matches where id = new.match_id for update;

    if current_away_team_id is not null and current_away_team_id <> new.team_id then
      raise exception 'match_already_has_opponent_team';
    end if;

    update public.matches
    set away_team_id = new.team_id, updated_at = now()
    where id = new.match_id and away_team_id is distinct from new.team_id;
  end if;

  if tg_op = 'UPDATE'
    and old.participant_type = 'team'
    and old.team_id is not null
    and old.status = 'confirmed'
    and old.cancelled_at is null
    and (new.status <> 'confirmed' or new.cancelled_at is not null) then
    select participant.team_id into replacement_team_id
    from public.match_participants as participant
    where participant.match_id = old.match_id
      and participant.id <> old.id
      and participant.participant_type = 'team'
      and participant.status = 'confirmed'
      and participant.cancelled_at is null
    order by participant.confirmed_at
    limit 1;

    update public.matches
    set away_team_id = replacement_team_id, updated_at = now()
    where id = old.match_id and away_team_id = old.team_id;
  end if;

  return new;
end;
$$;

drop trigger if exists sync_match_away_team on public.match_participants;
create trigger sync_match_away_team
after insert or update of status, cancelled_at, team_id
on public.match_participants
for each row execute function public._sync_match_away_team();

update public.matches as match_record
set away_team_id = (
      select participant.team_id
      from public.match_participants as participant
      where participant.match_id = match_record.id
        and participant.participant_type = 'team'
        and participant.status = 'confirmed'
        and participant.cancelled_at is null
      order by participant.confirmed_at
      limit 1
    ),
    updated_at = now()
where match_record.away_team_id is null
  and exists (
    select 1 from public.match_participants as participant
    where participant.match_id = match_record.id
      and participant.participant_type = 'team'
      and participant.status = 'confirmed'
      and participant.cancelled_at is null
  );

alter table public.notifications
  drop constraint if exists notifications_kind_check;

alter table public.notifications
  add constraint notifications_kind_check check (kind in (
    'join_request', 'join_accepted', 'join_rejected', 'join_waitlisted',
    'participation_cancelled', 'participant_cancelled', 'match_reminder',
    'venue_changed', 'schedule_changed', 'match_cancelled', 'announcement',
    'team_challenge_received', 'team_challenge_changed',
    'team_challenge_accepted', 'team_challenge_rejected',
    'team_challenge_withdrawn', 'match_result_proposed',
    'match_result_disputed', 'match_result_confirmed', 'match_no_contest',
    'match_result_correction', 'match_result_corrected', 'mvp_voting_open'
  ));

create or replace function public._match_reporting_team(
  p_match_id uuid,
  p_user_id uuid default auth.uid()
)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.is_team_manager(match_record.home_team_id, p_user_id)
      then match_record.home_team_id
    when match_record.away_team_id is not null
      and public.is_team_manager(match_record.away_team_id, p_user_id)
      then match_record.away_team_id
    else null
  end
  from public.matches as match_record
  where match_record.id = p_match_id;
$$;

create or replace function public._notify_match_people(
  p_match_id uuid,
  p_kind text,
  p_payload jsonb,
  p_dedupe_key text,
  p_exclude_user_id uuid default null,
  p_attended_only boolean default false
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
    select eligible.user_id
    from public._match_eligible_players(p_match_id) as eligible
    where (p_exclude_user_id is null or eligible.user_id <> p_exclude_user_id)
      and (
        not p_attended_only
        or exists (
          select 1 from public.match_attendance as attendance
          where attendance.match_id = p_match_id
            and attendance.user_id = eligible.user_id
            and attendance.status = 'attended'
        )
      )
  loop
    perform public._create_notification(
      recipient_id, p_kind, p_match_id, null, p_payload, p_dedupe_key
    );
  end loop;
end;
$$;

create or replace function public._notify_result_managers(
  p_match_id uuid,
  p_kind text,
  p_payload jsonb,
  p_dedupe_key text,
  p_exclude_user_id uuid default null,
  p_exclude_team_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  team_id uuid;
begin
  for team_id in
    select involved.team_id
    from (
      select home_team_id as team_id from public.matches where id = p_match_id
      union
      select away_team_id from public.matches where id = p_match_id and away_team_id is not null
    ) as involved
    where p_exclude_team_id is null or involved.team_id <> p_exclude_team_id
  loop
    perform public._notify_match_managers(
      team_id, p_kind, p_match_id, null, p_payload, p_dedupe_key, p_exclude_user_id
    );
  end loop;
end;
$$;

create or replace function public._open_mvp_voting_if_ready(p_match_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  match_title text;
  opened_at timestamptz;
begin
  select match_record.title into match_title
  from public.matches as match_record
  where match_record.id = p_match_id
    and match_record.attendance_finalized_at is not null
    and exists (
      select 1 from public.match_result_rounds as result_round
      where result_round.match_id = match_record.id
        and result_round.state = 'confirmed'
        and result_round.outcome = 'played'
    )
  for update;

  if not found then return false; end if;

  update public.matches
  set mvp_voting_opened_at = coalesce(mvp_voting_opened_at, now()),
      mvp_voting_closes_at = coalesce(mvp_voting_closes_at, now() + interval '48 hours'),
      updated_at = now()
  where id = p_match_id
  returning mvp_voting_opened_at into opened_at;

  perform public._notify_match_people(
    p_match_id,
    'mvp_voting_open',
    jsonb_build_object('matchTitle', match_title, 'closesAt', opened_at + interval '48 hours'),
    'mvp-voting-open:' || p_match_id::text,
    null,
    true
  );
  return true;
end;
$$;

create or replace function public._reconcile_match_result_round(p_round_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  round_record public.match_result_rounds%rowtype;
  match_record public.matches%rowtype;
  report_count integer;
  distinct_results integer;
  agreed_outcome text;
  agreed_home_score integer;
  agreed_away_score integer;
  previous_outcome text;
  notification_kind text;
begin
  select * into round_record
  from public.match_result_rounds
  where id = p_round_id
  for update;
  if not found then raise exception 'result_round_not_found'; end if;
  if round_record.state = 'confirmed' then return 'confirmed'; end if;

  select * into match_record
  from public.matches
  where id = round_record.match_id
  for update;
  if not found then raise exception 'match_not_found'; end if;

  with latest_reports as (
    select distinct on (report.reporting_team_id)
      report.reporting_team_id, report.outcome, report.home_score, report.away_score
    from public.match_result_reports as report
    where report.round_id = p_round_id
    order by report.reporting_team_id, report.revision desc
  )
  select
    count(*)::integer,
    count(distinct (latest.outcome, latest.home_score, latest.away_score))::integer,
    min(latest.outcome), min(latest.home_score), min(latest.away_score)
  into report_count, distinct_results, agreed_outcome, agreed_home_score, agreed_away_score
  from latest_reports as latest;

  if report_count < (case when match_record.away_team_id is null then 1 else 2 end) then
    update public.match_result_rounds
    set state = 'pending', updated_at = now()
    where id = p_round_id;
    return 'pending';
  end if;

  if distinct_results <> 1 then
    update public.match_result_rounds
    set state = 'disputed', updated_at = now()
    where id = p_round_id;

    if not exists (
      select 1 from public.match_result_rounds
      where match_id = round_record.match_id and state = 'confirmed'
    ) then
      update public.matches
      set status = 'disputed', updated_at = now()
      where id = round_record.match_id;
    end if;

    insert into public.match_result_events (match_id, round_id, kind, payload)
    values (
      round_record.match_id, p_round_id, 'disputed',
      jsonb_build_object('version', round_record.version)
    );

    perform public._notify_result_managers(
      round_record.match_id,
      'match_result_disputed',
      jsonb_build_object('matchTitle', match_record.title, 'version', round_record.version),
      'match-result-disputed:' || p_round_id::text
    );
    return 'disputed';
  end if;

  select result_round.outcome into previous_outcome
  from public.match_result_rounds as result_round
  where result_round.match_id = round_record.match_id
    and result_round.state = 'confirmed'
    and result_round.version < round_record.version
  order by result_round.version desc
  limit 1;

  update public.match_result_rounds
  set state = 'confirmed', outcome = agreed_outcome,
      home_score = agreed_home_score, away_score = agreed_away_score,
      confirmed_at = now(), updated_at = now()
  where id = p_round_id;

  update public.matches
  set status = 'completed', updated_at = now(),
      mvp_voting_opened_at = case
        when agreed_outcome = 'no_contest' or previous_outcome = 'no_contest'
          then null else mvp_voting_opened_at end,
      mvp_voting_closes_at = case
        when agreed_outcome = 'no_contest' or previous_outcome = 'no_contest'
          then null else mvp_voting_closes_at end
  where id = round_record.match_id;

  if agreed_outcome = 'no_contest' then
    delete from public.match_mvp_votes where match_id = round_record.match_id;
  else
    perform public._open_mvp_voting_if_ready(round_record.match_id);
  end if;

  insert into public.match_result_events (match_id, round_id, kind, payload)
  values (
    round_record.match_id, p_round_id, 'confirmed',
    jsonb_build_object(
      'version', round_record.version,
      'outcome', agreed_outcome,
      'homeScore', agreed_home_score,
      'awayScore', agreed_away_score
    )
  );

  notification_kind := case
    when round_record.version > 1 then 'match_result_corrected'
    when agreed_outcome = 'no_contest' then 'match_no_contest'
    else 'match_result_confirmed'
  end;

  perform public._notify_match_people(
    round_record.match_id,
    notification_kind,
    jsonb_build_object(
      'matchTitle', match_record.title,
      'version', round_record.version,
      'outcome', agreed_outcome,
      'homeScore', agreed_home_score,
      'awayScore', agreed_away_score
    ),
    notification_kind || ':' || p_round_id::text
  );
  return 'confirmed';
end;
$$;

create or replace function public.rpc_submit_match_result(
  p_match_id uuid,
  p_outcome text,
  p_home_score integer default null,
  p_away_score integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  actor_team_id uuid;
  match_record public.matches%rowtype;
  round_record public.match_result_rounds%rowtype;
  next_revision integer;
  event_kind text;
  reconciled_state text;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  if p_outcome not in ('played', 'no_contest') then raise exception 'invalid_result_outcome'; end if;
  if (p_outcome = 'played' and (
      p_home_score is null or p_away_score is null
      or p_home_score not between 0 and 99 or p_away_score not between 0 and 99
    )) or (p_outcome = 'no_contest' and (p_home_score is not null or p_away_score is not null)) then
    raise exception 'invalid_match_score';
  end if;

  select * into match_record from public.matches where id = p_match_id for update;
  if not found then raise exception 'match_not_found'; end if;
  if match_record.status = 'cancelled' then raise exception 'match_cancelled'; end if;
  if not public._match_has_ended(p_match_id) then raise exception 'match_not_ended'; end if;

  actor_team_id := public._match_reporting_team(p_match_id, viewer_id);
  if actor_team_id is null then raise exception 'not_match_manager'; end if;

  select * into round_record
  from public.match_result_rounds
  where match_id = p_match_id
  order by version desc
  limit 1
  for update;

  if not found then
    insert into public.match_result_rounds (
      match_id, version, opened_by_user_id, opened_by_team_id
    ) values (
      p_match_id, 1, viewer_id, actor_team_id
    ) returning * into round_record;
  elsif round_record.state = 'confirmed' then
    raise exception 'result_finalized_use_correction';
  end if;

  select coalesce(max(report.revision), 0) + 1,
    case when count(*) > 0 then 'revised' else 'submitted' end
  into next_revision, event_kind
  from public.match_result_reports as report
  where report.round_id = round_record.id
    and report.reporting_team_id = actor_team_id;

  insert into public.match_result_reports (
    round_id, reporting_team_id, reporting_user_id, revision,
    outcome, home_score, away_score
  ) values (
    round_record.id, actor_team_id, viewer_id, next_revision,
    p_outcome, p_home_score, p_away_score
  );

  insert into public.match_result_events (
    match_id, round_id, kind, actor_user_id, actor_team_id, payload
  ) values (
    p_match_id, round_record.id, event_kind, viewer_id, actor_team_id,
    jsonb_build_object(
      'version', round_record.version, 'revision', next_revision,
      'outcome', p_outcome, 'homeScore', p_home_score, 'awayScore', p_away_score
    )
  );

  if match_record.away_team_id is not null then
    perform public._notify_result_managers(
      p_match_id,
      'match_result_proposed',
      jsonb_build_object('matchTitle', match_record.title, 'version', round_record.version),
      'match-result-proposed:' || round_record.id::text || ':' || actor_team_id::text || ':' || next_revision::text,
      viewer_id,
      actor_team_id
    );
  end if;

  reconciled_state := public._reconcile_match_result_round(round_record.id);
  return jsonb_build_object(
    'matchId', p_match_id, 'roundId', round_record.id,
    'version', round_record.version, 'state', reconciled_state
  );
end;
$$;

create or replace function public.rpc_start_match_result_correction(
  p_match_id uuid,
  p_outcome text,
  p_home_score integer default null,
  p_away_score integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  actor_team_id uuid;
  match_record public.matches%rowtype;
  latest_round public.match_result_rounds%rowtype;
  new_round public.match_result_rounds%rowtype;
  reconciled_state text;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  if p_outcome not in ('played', 'no_contest') then raise exception 'invalid_result_outcome'; end if;
  if (p_outcome = 'played' and (
      p_home_score is null or p_away_score is null
      or p_home_score not between 0 and 99 or p_away_score not between 0 and 99
    )) or (p_outcome = 'no_contest' and (p_home_score is not null or p_away_score is not null)) then
    raise exception 'invalid_match_score';
  end if;

  select * into match_record from public.matches where id = p_match_id for update;
  if not found then raise exception 'match_not_found'; end if;
  actor_team_id := public._match_reporting_team(p_match_id, viewer_id);
  if actor_team_id is null then raise exception 'not_match_manager'; end if;

  select * into latest_round
  from public.match_result_rounds
  where match_id = p_match_id
  order by version desc
  limit 1
  for update;
  if not found or not exists (
    select 1 from public.match_result_rounds
    where match_id = p_match_id and state = 'confirmed'
  ) then raise exception 'no_official_result'; end if;
  if latest_round.state <> 'confirmed' then raise exception 'correction_in_progress'; end if;

  insert into public.match_result_rounds (
    match_id, version, opened_by_user_id, opened_by_team_id
  ) values (
    p_match_id, latest_round.version + 1, viewer_id, actor_team_id
  ) returning * into new_round;

  insert into public.match_result_reports (
    round_id, reporting_team_id, reporting_user_id, revision,
    outcome, home_score, away_score
  ) values (
    new_round.id, actor_team_id, viewer_id, 1,
    p_outcome, p_home_score, p_away_score
  );

  insert into public.match_result_events (
    match_id, round_id, kind, actor_user_id, actor_team_id, payload
  ) values (
    p_match_id, new_round.id, 'correction_opened', viewer_id, actor_team_id,
    jsonb_build_object(
      'version', new_round.version, 'outcome', p_outcome,
      'homeScore', p_home_score, 'awayScore', p_away_score
    )
  );

  if match_record.away_team_id is not null then
    perform public._notify_result_managers(
      p_match_id,
      'match_result_correction',
      jsonb_build_object('matchTitle', match_record.title, 'version', new_round.version),
      'match-result-correction:' || new_round.id::text,
      viewer_id,
      actor_team_id
    );
  end if;

  reconciled_state := public._reconcile_match_result_round(new_round.id);
  return jsonb_build_object(
    'matchId', p_match_id, 'roundId', new_round.id,
    'version', new_round.version, 'state', reconciled_state
  );
end;
$$;

create or replace function public.rpc_vote_match_mvp(
  p_match_id uuid,
  p_nominee_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  voting_closes_at timestamptz;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  if viewer_id = p_nominee_id then raise exception 'cannot_vote_for_self'; end if;

  select match_record.mvp_voting_closes_at into voting_closes_at
  from public.matches as match_record
  where match_record.id = p_match_id
    and match_record.mvp_voting_opened_at is not null
    and now() >= match_record.mvp_voting_opened_at
    and now() < match_record.mvp_voting_closes_at;
  if not found then raise exception 'mvp_voting_closed'; end if;

  if not exists (
    select 1 from public.match_attendance
    where match_id = p_match_id and user_id = viewer_id and status = 'attended'
  ) then raise exception 'not_attended_player'; end if;
  if not exists (
    select 1 from public.match_attendance
    where match_id = p_match_id and user_id = p_nominee_id and status = 'attended'
  ) then raise exception 'invalid_mvp_nominee'; end if;

  insert into public.match_mvp_votes (match_id, voter_id, nominee_id)
  values (p_match_id, viewer_id, p_nominee_id)
  on conflict (match_id, voter_id) do update set
    nominee_id = excluded.nominee_id, updated_at = now();

  return jsonb_build_object(
    'matchId', p_match_id, 'nomineeId', p_nominee_id, 'closesAt', voting_closes_at
  );
end;
$$;

create or replace function public.rpc_get_post_match_state(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  match_record record;
  manager_team_id uuid;
  participant_access boolean := false;
  official_round public.match_result_rounds%rowtype;
  active_round public.match_result_rounds%rowtype;
  latest_round public.match_result_rounds%rowtype;
  proposals_json jsonb := '[]'::jsonb;
  candidates_json jsonb := '[]'::jsonb;
  winners_json jsonb := '[]'::jsonb;
  my_vote_id uuid;
begin
  if not public.can_view_match(p_match_id, viewer_id) then
    raise exception 'match_not_available';
  end if;

  select
    match_row.id, match_row.title, match_row.status, match_row.starts_at,
    match_row.duration_minutes, match_row.home_team_id, home_team.name as home_team_name,
    match_row.away_team_id, away_team.name as away_team_name,
    match_row.attendance_finalized_at, match_row.mvp_voting_opened_at,
    match_row.mvp_voting_closes_at
  into match_record
  from public.matches as match_row
  join public.teams as home_team on home_team.id = match_row.home_team_id
  left join public.teams as away_team on away_team.id = match_row.away_team_id
  where match_row.id = p_match_id;
  if not found then raise exception 'match_not_found'; end if;

  if viewer_id is not null then
    manager_team_id := public._match_reporting_team(p_match_id, viewer_id);
    participant_access := public.is_match_player(p_match_id, viewer_id);
  end if;

  select * into official_round
  from public.match_result_rounds
  where match_id = p_match_id and state = 'confirmed'
  order by version desc limit 1;

  select * into latest_round
  from public.match_result_rounds
  where match_id = p_match_id
  order by version desc limit 1;

  select * into active_round
  from public.match_result_rounds
  where match_id = p_match_id and state <> 'confirmed'
    and (official_round.id is null or version > official_round.version)
  order by version desc limit 1;

  if manager_team_id is not null and active_round.id is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
      'teamId', latest.reporting_team_id,
      'teamName', team.name,
      'outcome', latest.outcome,
      'homeScore', latest.home_score,
      'awayScore', latest.away_score,
      'revision', latest.revision,
      'submittedAt', latest.created_at,
      'isMine', latest.reporting_team_id = manager_team_id
    ) order by team.name), '[]'::jsonb)
    into proposals_json
    from (
      select distinct on (report.reporting_team_id)
        report.reporting_team_id, report.outcome, report.home_score,
        report.away_score, report.revision, report.created_at
      from public.match_result_reports as report
      where report.round_id = active_round.id
      order by report.reporting_team_id, report.revision desc
    ) as latest
    join public.teams as team on team.id = latest.reporting_team_id;
  end if;

  if viewer_id is not null and participant_access
    and match_record.attendance_finalized_at is not null
    and official_round.outcome = 'played' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'userId', profile.id,
      'name', profile.display_name,
      'photoUrl', profile.photo_url,
      'isMe', profile.id = viewer_id
    ) order by profile.display_name), '[]'::jsonb)
    into candidates_json
    from public.match_attendance as attendance
    join public.profiles as profile on profile.id = attendance.user_id
    where attendance.match_id = p_match_id and attendance.status = 'attended';

    select vote.nominee_id into my_vote_id
    from public.match_mvp_votes as vote
    where vote.match_id = p_match_id and vote.voter_id = viewer_id;
  end if;

  if match_record.mvp_voting_closes_at is not null
    and now() >= match_record.mvp_voting_closes_at then
    with vote_counts as (
      select vote.nominee_id, count(*)::integer as votes
      from public.match_mvp_votes as vote
      where vote.match_id = p_match_id
      group by vote.nominee_id
    ), leaders as (
      select vote_count.*
      from vote_counts as vote_count
      where vote_count.votes = (select max(votes) from vote_counts)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'userId', profile.id,
      'name', profile.display_name,
      'photoUrl', profile.photo_url,
      'votes', leader.votes
    ) order by profile.display_name), '[]'::jsonb)
    into winners_json
    from leaders as leader
    join public.profiles as profile on profile.id = leader.nominee_id;
  end if;

  return jsonb_build_object(
    'matchId', p_match_id,
    'ended', now() >= match_record.starts_at + make_interval(mins => match_record.duration_minutes),
    'matchStatus', match_record.status,
    'homeTeam', jsonb_build_object('id', match_record.home_team_id, 'name', match_record.home_team_name),
    'awayTeam', case when match_record.away_team_id is null then null else
      jsonb_build_object('id', match_record.away_team_id, 'name', match_record.away_team_name) end,
    'awayLabel', coalesce(match_record.away_team_name, 'Guests'),
    'managerTeamId', manager_team_id,
    'isParticipant', participant_access,
    'canSubmit', manager_team_id is not null
      and match_record.status <> 'cancelled'
      and now() >= match_record.starts_at + make_interval(mins => match_record.duration_minutes),
    'canCorrect', manager_team_id is not null
      and official_round.id is not null
      and (latest_round.id is null or latest_round.state = 'confirmed'),
    'requiredReports', case when match_record.away_team_id is null then 1 else 2 end,
    'officialResult', case when official_round.id is null then null else jsonb_build_object(
      'roundId', official_round.id, 'version', official_round.version,
      'outcome', official_round.outcome, 'homeScore', official_round.home_score,
      'awayScore', official_round.away_score, 'confirmedAt', official_round.confirmed_at
    ) end,
    'activeRound', case when active_round.id is null then null else jsonb_build_object(
      'roundId', active_round.id, 'version', active_round.version,
      'state', active_round.state, 'isCorrection', official_round.id is not null,
      'proposals', proposals_json
    ) end,
    'attendanceFinalizedAt', match_record.attendance_finalized_at,
    'mvp', jsonb_build_object(
      'openedAt', match_record.mvp_voting_opened_at,
      'closesAt', match_record.mvp_voting_closes_at,
      'isOpen', match_record.mvp_voting_opened_at is not null
        and now() >= match_record.mvp_voting_opened_at
        and now() < match_record.mvp_voting_closes_at,
      'isClosed', match_record.mvp_voting_closes_at is not null
        and now() >= match_record.mvp_voting_closes_at,
      'candidates', candidates_json,
      'myVoteId', my_vote_id,
      'winners', winners_json
    )
  );
end;
$$;

create or replace function public.rpc_get_my_match_history(
  p_limit integer default 20,
  p_before timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  normalized_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  result_json jsonb;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;

  select coalesce(jsonb_agg(history.item order by history.starts_at desc), '[]'::jsonb)
  into result_json
  from (
    select match_record.starts_at, jsonb_build_object(
      'id', match_record.id,
      'title', match_record.title,
      'startsAt', match_record.starts_at,
      'format', match_record.format,
      'area', match_record.area,
      'visibility', match_record.visibility,
      'homeTeamId', match_record.home_team_id,
      'homeTeamName', home_team.name,
      'awayTeamId', match_record.away_team_id,
      'awayTeamName', coalesce(away_team.name, 'Guests'),
      'matchStatus', match_record.status,
      'resultState', coalesce(active_round.state, official_round.state),
      'outcome', official_round.outcome,
      'homeScore', official_round.home_score,
      'awayScore', official_round.away_score,
      'attendanceStatus', attendance.status,
      'isMvp', coalesce(mvp_winner.is_winner, false),
      'mvpWinners', coalesce(mvp_winner.names, '[]'::jsonb),
      'roomAccessible', public.can_view_match(match_record.id, viewer_id)
    ) as item
    from public.matches as match_record
    join public.teams as home_team on home_team.id = match_record.home_team_id
    left join public.teams as away_team on away_team.id = match_record.away_team_id
    left join public.match_attendance as attendance
      on attendance.match_id = match_record.id and attendance.user_id = viewer_id
    left join lateral (
      select * from public.match_result_rounds
      where match_id = match_record.id and state = 'confirmed'
      order by version desc limit 1
    ) as official_round on true
    left join lateral (
      select * from public.match_result_rounds
      where match_id = match_record.id and state <> 'confirmed'
      order by version desc limit 1
    ) as active_round on true
    left join lateral (
      with vote_counts as (
        select vote.nominee_id, count(*)::integer as votes
        from public.match_mvp_votes as vote
        where vote.match_id = match_record.id
          and match_record.mvp_voting_closes_at is not null
          and now() >= match_record.mvp_voting_closes_at
        group by vote.nominee_id
      ), leaders as (
        select * from vote_counts
        where votes = (select max(votes) from vote_counts)
      )
      select
        bool_or(leader.nominee_id = viewer_id) as is_winner,
        jsonb_agg(profile.display_name order by profile.display_name) as names
      from leaders as leader
      join public.profiles as profile on profile.id = leader.nominee_id
    ) as mvp_winner on true
    where now() >= match_record.starts_at + make_interval(mins => match_record.duration_minutes)
      and (p_before is null or match_record.starts_at < p_before)
      and (
        attendance.user_id is not null
        or public.is_match_player(match_record.id, viewer_id)
      )
    order by match_record.starts_at desc
    limit normalized_limit
  ) as history;

  return result_json;
end;
$$;

create or replace function public.rpc_get_team_match_history(
  p_team_id uuid,
  p_limit integer default 12,
  p_before timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_limit integer := least(greatest(coalesce(p_limit, 12), 1), 50);
  result_json jsonb;
begin
  if not exists (select 1 from public.teams where id = p_team_id and status = 'active') then
    raise exception 'team_not_found';
  end if;

  select coalesce(jsonb_agg(history.item order by history.starts_at desc), '[]'::jsonb)
  into result_json
  from (
    select match_record.starts_at, jsonb_build_object(
      'id', match_record.id,
      'startsAt', match_record.starts_at,
      'format', match_record.format,
      'homeTeamId', match_record.home_team_id,
      'homeTeamName', home_team.name,
      'awayTeamId', match_record.away_team_id,
      'awayTeamName', coalesce(away_team.name, 'Guests'),
      'outcome', official_round.outcome,
      'homeScore', official_round.home_score,
      'awayScore', official_round.away_score,
      'resultState', coalesce(active_round.state, official_round.state),
      'result', case
        when official_round.outcome = 'no_contest' then 'no_contest'
        when official_round.outcome <> 'played' then null
        when official_round.home_score = official_round.away_score then 'draw'
        when (match_record.home_team_id = p_team_id and official_round.home_score > official_round.away_score)
          or (match_record.away_team_id = p_team_id and official_round.away_score > official_round.home_score)
          then 'win'
        else 'loss'
      end,
      'mvpWinners', coalesce(mvp_winners.names, '[]'::jsonb),
      'roomAccessible', public.can_view_match(match_record.id, auth.uid())
    ) as item
    from public.matches as match_record
    join public.teams as home_team on home_team.id = match_record.home_team_id
    left join public.teams as away_team on away_team.id = match_record.away_team_id
    left join lateral (
      select * from public.match_result_rounds
      where match_id = match_record.id and state = 'confirmed'
      order by version desc limit 1
    ) as official_round on true
    left join lateral (
      select * from public.match_result_rounds
      where match_id = match_record.id and state <> 'confirmed'
      order by version desc limit 1
    ) as active_round on true
    left join lateral (
      with vote_counts as (
        select vote.nominee_id, count(*)::integer as votes
        from public.match_mvp_votes as vote
        where vote.match_id = match_record.id
          and match_record.mvp_voting_closes_at is not null
          and now() >= match_record.mvp_voting_closes_at
        group by vote.nominee_id
      ), leaders as (
        select * from vote_counts
        where votes = (select max(votes) from vote_counts)
      )
      select jsonb_agg(profile.display_name order by profile.display_name) as names
      from leaders as leader
      join public.profiles as profile on profile.id = leader.nominee_id
    ) as mvp_winners on true
    where (match_record.home_team_id = p_team_id or match_record.away_team_id = p_team_id)
      and now() >= match_record.starts_at + make_interval(mins => match_record.duration_minutes)
      and (p_before is null or match_record.starts_at < p_before)
    order by match_record.starts_at desc
    limit normalized_limit
  ) as history;

  return result_json;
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
  finalized_at timestamptz;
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
  ) then raise exception 'attendance_incomplete'; end if;

  update public.matches
  set attendance_finalized_at = coalesce(attendance_finalized_at, now()), updated_at = now()
  where id = p_match_id
  returning attendance_finalized_at into finalized_at;

  perform public._open_mvp_voting_if_ready(p_match_id);

  select
    count(*) filter (where status = 'no_show'),
    count(*) filter (where status = 'attended')
  into no_show_count, attended_count
  from public.match_attendance
  where match_id = p_match_id;

  return jsonb_build_object(
    'matchId', p_match_id, 'attended', attended_count,
    'noShows', no_show_count, 'finalizedAt', finalized_at
  );
end;
$$;

create or replace function public._rpc_get_match_room_details_unchecked(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  match_row record;
  viewer_is_manager boolean := false;
  viewer_is_confirmed boolean := false;
  confirmed_json jsonb;
  request_json jsonb;
  announcement_json jsonb;
  organizer_contact_json jsonb := null;
begin
  select
    match_record.id as match_id, match_record.status as match_status,
    match_record.title, match_record.venue, match_record.area,
    match_record.starts_at, match_record.format, match_record.level,
    match_record.open_player_slots, match_record.open_team_slots,
    match_record.cost_amount, match_record.cost_unit,
    match_record.duration_minutes, match_record.court_type, match_record.notes,
    host_team.id as home_team_id, host_team.name as home_team_name,
    host_team.logo_path as home_team_logo_path,
    opponent_team.id as away_team_id, opponent_team.name as away_team_name,
    host_team.captain_id as captain_id,
    location_record.latitude, location_record.longitude
  into match_row
  from public.matches as match_record
  join public.teams as host_team on host_team.id = match_record.home_team_id
  left join public.teams as opponent_team on opponent_team.id = match_record.away_team_id
  left join public.locations as location_record on location_record.id = match_record.location_id
  where match_record.id = p_match_id;

  if not found then raise exception 'match_not_available'; end if;

  if viewer_id is not null then
    viewer_is_manager := public.is_team_manager(match_row.home_team_id, viewer_id);
    viewer_is_confirmed := public.is_match_player(p_match_id, viewer_id);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', participant.id,
    'requestId', participant.request_id,
    'type', participant.participant_type,
    'name', case when participant.participant_type = 'team'
      then coalesce(team.name, 'Team') else coalesce(profile.display_name, 'Player') end,
    'confirmedAt', participant.confirmed_at
  ) order by participant.confirmed_at), '[]'::jsonb)
  into confirmed_json
  from public.match_participants as participant
  left join public.profiles as profile on profile.id = participant.user_id
  left join public.teams as team on team.id = participant.team_id
  where participant.match_id = p_match_id
    and participant.status = 'confirmed' and participant.cancelled_at is null;

  if viewer_id is null or match_row.match_status not in ('open', 'scheduled') then
    request_json := '[]'::jsonb;
  else
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', request_record.id,
      'type', request_record.request_type,
      'status', request_record.status,
      'name', case when request_record.request_type = 'team'
        then coalesce(team.name, 'Team') else coalesce(profile.display_name, 'Player') end,
      'requestedAt', request_record.requested_at,
      'isMine', request_record.requester_id = viewer_id
    ) order by request_record.requested_at), '[]'::jsonb)
    into request_json
    from public.match_join_requests as request_record
    left join public.profiles as profile on profile.id = request_record.requester_id
    left join public.teams as team on team.id = request_record.requested_team_id
    where request_record.match_id = p_match_id
      and (viewer_is_manager or request_record.requester_id = viewer_id)
      and request_record.status in ('pending', 'waitlisted', 'confirmed');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', announcement.id,
    'body', announcement.body,
    'createdAt', announcement.created_at,
    'author', coalesce(profile.display_name, match_row.home_team_name)
  ) order by announcement.created_at desc), '[]'::jsonb)
  into announcement_json
  from public.match_announcements as announcement
  left join public.profiles as profile on profile.id = announcement.created_by
  where announcement.match_id = p_match_id;

  if viewer_is_manager or viewer_is_confirmed then
    select jsonb_build_object(
      'name', coalesce(captain_profile.display_name, match_row.home_team_name),
      'phone', private_contact.contact_number
    ) into organizer_contact_json
    from public.profiles as captain_profile
    left join public.profile_private_contacts as private_contact
      on private_contact.user_id = captain_profile.id
    where captain_profile.id = match_row.captain_id;
  end if;

  return jsonb_build_object(
    'match', jsonb_build_object(
      'id', match_row.match_id,
      'status', match_row.match_status,
      'title', match_row.title,
      'venue', match_row.venue,
      'area', match_row.area,
      'startsAt', match_row.starts_at,
      'format', match_row.format,
      'level', match_row.level,
      'openPlayerSlots', match_row.open_player_slots,
      'openTeamSlots', match_row.open_team_slots,
      'costAmount', match_row.cost_amount,
      'costUnit', match_row.cost_unit,
      'durationMinutes', match_row.duration_minutes,
      'courtType', match_row.court_type,
      'notes', match_row.notes,
      'homeTeamId', match_row.home_team_id,
      'teamName', match_row.home_team_name,
      'teamLogoPath', match_row.home_team_logo_path,
      'awayTeamId', match_row.away_team_id,
      'awayTeamName', match_row.away_team_name,
      'latitude', match_row.latitude,
      'longitude', match_row.longitude
    ),
    'isManager', viewer_is_manager,
    'confirmed', confirmed_json,
    'requests', request_json,
    'announcements', announcement_json,
    'organizerContact', organizer_contact_json
  );
end;
$$;

revoke all on function public._sync_match_away_team() from public, anon, authenticated;
revoke all on function public._match_reporting_team(uuid, uuid) from public, anon, authenticated;
revoke all on function public._notify_match_people(uuid, text, jsonb, text, uuid, boolean) from public, anon, authenticated;
revoke all on function public._notify_result_managers(uuid, text, jsonb, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public._open_mvp_voting_if_ready(uuid) from public, anon, authenticated;
revoke all on function public._reconcile_match_result_round(uuid) from public, anon, authenticated;
revoke all on function public.rpc_submit_match_result(uuid, text, integer, integer) from public, anon;
revoke all on function public.rpc_start_match_result_correction(uuid, text, integer, integer) from public, anon;
revoke all on function public.rpc_vote_match_mvp(uuid, uuid) from public, anon;
revoke all on function public.rpc_get_post_match_state(uuid) from public;
revoke all on function public.rpc_get_my_match_history(integer, timestamptz) from public, anon;
revoke all on function public.rpc_get_team_match_history(uuid, integer, timestamptz) from public;

grant execute on function public.rpc_submit_match_result(uuid, text, integer, integer) to authenticated;
grant execute on function public.rpc_start_match_result_correction(uuid, text, integer, integer) to authenticated;
grant execute on function public.rpc_vote_match_mvp(uuid, uuid) to authenticated;
grant execute on function public.rpc_get_post_match_state(uuid) to anon, authenticated;
grant execute on function public.rpc_get_my_match_history(integer, timestamptz) to authenticated;
grant execute on function public.rpc_get_team_match_history(uuid, integer, timestamptz) to anon, authenticated;
