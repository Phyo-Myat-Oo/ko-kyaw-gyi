-- Protected operational overview for the in-app admin dashboard.
-- The RPC exposes aggregate counts only; no profile, contact, report, or vote
-- details leave the database through this endpoint.

create or replace function public.rpc_get_admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  viewer_id uuid := auth.uid();
  result_json jsonb;
begin
  if viewer_id is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_app_admin(viewer_id) then
    raise exception 'admin_required';
  end if;

  with latest_official_result as (
    select distinct on (result_round.match_id)
      result_round.match_id,
      result_round.outcome
    from public.match_result_rounds as result_round
    where result_round.state = 'confirmed'
    order by result_round.match_id, result_round.version desc
  ), user_metrics as (
    select
      count(*)::integer as total,
      count(*) filter (where created_at >= now() - interval '7 days')::integer as new_7_days,
      count(*) filter (where created_at >= now() - interval '30 days')::integer as new_30_days,
      count(*) filter (where email_confirmed_at is not null)::integer as email_verified
    from auth.users
  ), moderation_metrics as (
    select count(*) filter (
      where status = 'suspended'
        and (suspended_until is null or suspended_until > now())
    )::integer as suspended
    from public.user_moderation_states
  ), team_metrics as (
    select
      count(*)::integer as total,
      count(*) filter (where status = 'active')::integer as active,
      count(*) filter (where created_at >= now() - interval '30 days')::integer as new_30_days,
      count(*) filter (where status = 'active' and looking_for_players)::integer as looking_for_players
    from public.teams
  ), match_metrics as (
    select
      count(*)::integer as total,
      count(*) filter (
        where status in ('open', 'scheduled')
          and starts_at + make_interval(mins => duration_minutes) >= now()
      )::integer as upcoming,
      count(*) filter (where status = 'completed')::integer as completed,
      count(*) filter (where status = 'cancelled')::integer as cancelled,
      count(*) filter (where status = 'disputed')::integer as disputed,
      count(*) filter (where created_at >= now() - interval '30 days')::integer as new_30_days,
      count(*) filter (
        where status = 'completed' and updated_at >= now() - interval '30 days'
      )::integer as completed_30_days,
      count(*) filter (
        where status = 'cancelled' and updated_at >= now() - interval '30 days'
      )::integer as cancelled_30_days,
      count(distinct lower(trim(venue)))::integer as venues,
      count(distinct location_id)::integer as townships
    from public.matches
  ), result_metrics as (
    select
      count(*) filter (where outcome = 'played')::integer as played,
      count(*) filter (where outcome = 'no_contest')::integer as no_contest
    from latest_official_result
  ), post_match_metrics as (
    select count(*)::integer as awaiting_result
    from public.matches as match_record
    where match_record.status <> 'cancelled'
      and match_record.starts_at + make_interval(mins => match_record.duration_minutes) < now()
      and not exists (
        select 1
        from latest_official_result as official
        where official.match_id = match_record.id
      )
  ), attendance_metrics as (
    select
      count(*) filter (where status = 'attended')::integer as attended,
      count(*) filter (where status = 'no_show')::integer as no_shows,
      count(*) filter (where status = 'excused')::integer as excused,
      count(*) filter (where status = 'pending')::integer as pending,
      case
        when count(*) filter (where status in ('attended', 'no_show')) = 0 then 0
        else round(
          100.0 * count(*) filter (where status = 'no_show')
          / count(*) filter (where status in ('attended', 'no_show')),
          1
        )
      end as no_show_rate
    from public.match_attendance
  ), report_metrics as (
    select
      count(*)::integer as total,
      count(*) filter (where status = 'open')::integer as open,
      count(*) filter (where status = 'reviewing')::integer as reviewing,
      count(*) filter (
        where status in ('resolved', 'dismissed')
          and resolved_at >= now() - interval '30 days'
      )::integer as resolved_30_days
    from public.user_reports
  )
  select jsonb_build_object(
    'generatedAt', now(),
    'users', jsonb_build_object(
      'total', users.total,
      'new7Days', users.new_7_days,
      'new30Days', users.new_30_days,
      'emailVerified', users.email_verified,
      'suspended', moderation.suspended
    ),
    'teams', jsonb_build_object(
      'total', teams.total,
      'active', teams.active,
      'new30Days', teams.new_30_days,
      'lookingForPlayers', teams.looking_for_players
    ),
    'matches', jsonb_build_object(
      'total', matches.total,
      'upcoming', matches.upcoming,
      'completed', matches.completed,
      'cancelled', matches.cancelled,
      'disputed', matches.disputed,
      'new30Days', matches.new_30_days,
      'completed30Days', matches.completed_30_days,
      'cancelled30Days', matches.cancelled_30_days,
      'venues', matches.venues,
      'townships', matches.townships,
      'playedResults', results.played,
      'noContests', results.no_contest,
      'awaitingResult', post_matches.awaiting_result
    ),
    'attendance', jsonb_build_object(
      'attended', attendance.attended,
      'noShows', attendance.no_shows,
      'excused', attendance.excused,
      'pending', attendance.pending,
      'noShowRate', attendance.no_show_rate
    ),
    'reports', jsonb_build_object(
      'total', reports.total,
      'open', reports.open,
      'reviewing', reports.reviewing,
      'resolved30Days', reports.resolved_30_days
    )
  ) into result_json
  from user_metrics as users
  cross join moderation_metrics as moderation
  cross join team_metrics as teams
  cross join match_metrics as matches
  cross join result_metrics as results
  cross join post_match_metrics as post_matches
  cross join attendance_metrics as attendance
  cross join report_metrics as reports;

  return result_json;
end;
$$;

revoke all on function public.rpc_get_admin_overview() from public, anon;
grant execute on function public.rpc_get_admin_overview() to authenticated;
