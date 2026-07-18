-- Generate in-app reminders independently of client visits. The exact start
-- timestamp is part of the dedupe key so rescheduled matches receive a fresh
-- reminder while repeated cron runs remain idempotent.
create or replace function public._generate_scheduled_match_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  created_count integer := 0;
begin
  with upcoming_matches as (
    select
      match_row.id,
      match_row.home_team_id,
      coalesce(nullif(trim(match_row.title), ''), match_row.venue, 'Match') as title,
      match_row.starts_at,
      match_row.venue,
      match_row.area
    from public.matches as match_row
    where match_row.status in ('open', 'scheduled')
      and match_row.starts_at > now()
      and match_row.starts_at <= now() + interval '24 hours'
  ),
  reminder_recipients as (
    select upcoming.id as match_id, team_member.user_id
    from upcoming_matches as upcoming
    join public.team_members as team_member
      on team_member.team_id = upcoming.home_team_id
    where team_member.status = 'active'
      and team_member.role in ('captain', 'co_captain')

    union

    select upcoming.id as match_id, participant.user_id
    from upcoming_matches as upcoming
    join public.match_participants as participant
      on participant.match_id = upcoming.id
    where participant.status = 'confirmed'
      and participant.user_id is not null

    union

    select upcoming.id as match_id, team_member.user_id
    from upcoming_matches as upcoming
    join public.match_participants as participant
      on participant.match_id = upcoming.id
    join public.team_members as team_member
      on team_member.team_id = participant.team_id
    where participant.status = 'confirmed'
      and participant.team_id is not null
      and team_member.status = 'active'
  )
  insert into public.notifications (
    user_id,
    kind,
    match_id,
    request_id,
    payload,
    dedupe_key
  )
  select
    recipient.user_id,
    'match_reminder',
    upcoming.id,
    null,
    jsonb_build_object(
      'matchTitle', upcoming.title,
      'startsAt', upcoming.starts_at,
      'venue', upcoming.venue,
      'area', upcoming.area
    ),
    'match-reminder:' || upcoming.id::text || ':' ||
      extract(epoch from upcoming.starts_at)::bigint::text
  from reminder_recipients as recipient
  join upcoming_matches as upcoming on upcoming.id = recipient.match_id
  where recipient.user_id is not null
  on conflict do nothing;

  get diagnostics created_count = row_count;
  return created_count;
end;
$$;

-- Keep the client-side sync as a fallback, but use the same exact-time key as
-- the scheduled generator so the two paths cannot create duplicate reminders.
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
        extract(epoch from match_record.starts_at)::bigint::text
    );

    if notification_id is not null then
      created_count := created_count + 1;
    end if;
  end loop;

  return created_count;
end;
$$;

revoke all on function public._generate_scheduled_match_reminders()
  from public, anon, authenticated;
revoke all on function public.rpc_sync_my_match_reminders()
  from public, anon;
grant execute on function public.rpc_sync_my_match_reminders()
  to authenticated;

-- Supabase Cron uses pg_cron and records every run in cron.job_run_details.
create extension if not exists pg_cron;

select cron.schedule(
  'ko-kyaw-gyi-match-reminders',
  '*/15 * * * *',
  'select public._generate_scheduled_match_reminders();'
);
