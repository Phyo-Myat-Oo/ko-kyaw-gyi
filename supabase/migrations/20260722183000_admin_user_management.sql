-- Admin user management built on the existing moderation state and append-only
-- moderation action tables. These RPCs intentionally exclude private profile
-- contacts, raw authentication metadata, password data, and report details.

create or replace function public.rpc_admin_search_users(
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
  total_count integer := 0;
  items_json jsonb := '[]'::jsonb;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_app_admin(viewer_id) then raise exception 'admin_required'; end if;
  if normalized_status not in ('all', 'active', 'suspended') then
    raise exception 'invalid_user_status_filter';
  end if;
  if char_length(coalesce(normalized_query, '')) > 100 then
    raise exception 'user_search_too_long';
  end if;

  with filtered_users as materialized (
    select
      auth_user.id,
      auth_user.email,
      auth_user.email_confirmed_at,
      auth_user.created_at,
      auth_user.last_sign_in_at,
      profile.display_name,
      profile.photo_url,
      location.township,
      coalesce((auth_user.raw_app_meta_data ->> 'is_admin')::boolean, false)
        or auth_user.raw_app_meta_data ->> 'role' = 'admin' as is_admin,
      case
        when moderation.status = 'suspended'
          and (moderation.suspended_until is null or moderation.suspended_until > now())
        then 'suspended'
        else 'active'
      end as effective_status,
      moderation.reason as moderation_reason,
      moderation.suspended_until,
      moderation.updated_at as moderation_updated_at
    from auth.users as auth_user
    left join public.profiles as profile on profile.id = auth_user.id
    left join public.locations as location on location.id = profile.location_id
    left join public.user_moderation_states as moderation on moderation.user_id = auth_user.id
    where normalized_query is null
      or coalesce(profile.display_name, '') ilike '%' || normalized_query || '%'
      or coalesce(auth_user.email, '') ilike '%' || normalized_query || '%'
  ), status_filtered as materialized (
    select *
    from filtered_users
    where normalized_status = 'all' or effective_status = normalized_status
  ), page as (
    select *
    from status_filtered
    order by created_at desc, id
    limit safe_limit offset safe_offset
  ), page_items as (
    select page.created_at, page.id, jsonb_build_object(
      'id', page.id,
      'displayName', coalesce(nullif(trim(page.display_name), ''), split_part(coalesce(page.email, 'Player'), '@', 1)),
      'photoUrl', page.photo_url,
      'email', page.email,
      'emailVerified', page.email_confirmed_at is not null,
      'township', page.township,
      'createdAt', page.created_at,
      'lastSignInAt', page.last_sign_in_at,
      'isAdmin', page.is_admin,
      'status', page.effective_status,
      'moderationReason', page.moderation_reason,
      'suspendedUntil', page.suspended_until,
      'moderationUpdatedAt', page.moderation_updated_at,
      'teamCount', coalesce(team_stats.team_count, 0),
      'hostedMatchCount', coalesce(match_stats.hosted_match_count, 0),
      'attendedCount', coalesce(attendance_stats.attended_count, 0),
      'noShowCount', coalesce(attendance_stats.no_show_count, 0),
      'reportCount', coalesce(report_stats.report_count, 0)
    ) as data
    from page
    left join lateral (
      select count(*)::integer as team_count
      from public.team_members as member
      where member.user_id = page.id and member.status = 'active'
    ) as team_stats on true
    left join lateral (
      select count(distinct match_record.id)::integer as hosted_match_count
      from public.team_members as manager
      join public.matches as match_record on match_record.home_team_id = manager.team_id
      where manager.user_id = page.id
        and manager.status = 'active'
        and manager.role in ('captain', 'co_captain')
    ) as match_stats on true
    left join lateral (
      select
        count(*) filter (where attendance.status = 'attended')::integer as attended_count,
        count(*) filter (where attendance.status = 'no_show')::integer as no_show_count
      from public.match_attendance as attendance
      where attendance.user_id = page.id
    ) as attendance_stats on true
    left join lateral (
      select count(*)::integer as report_count
      from public.user_reports as report
      where report.reported_user_id = page.id
    ) as report_stats on true
  )
  select
    (select count(*)::integer from status_filtered),
    coalesce((
      select jsonb_agg(page_items.data order by page_items.created_at desc, page_items.id)
      from page_items
    ), '[]'::jsonb)
  into total_count, items_json;

  return jsonb_build_object(
    'items', items_json,
    'total', total_count,
    'limit', safe_limit,
    'offset', safe_offset
  );
end;
$$;

create or replace function public.rpc_admin_get_user_history(
  p_user_id uuid,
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
  result_json jsonb;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_app_admin(viewer_id) then raise exception 'admin_required'; end if;
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'user_not_found';
  end if;

  select coalesce(jsonb_agg(item.data order by item.created_at desc), '[]'::jsonb)
  into result_json
  from (
    select action_record.created_at, jsonb_build_object(
      'id', action_record.id,
      'action', action_record.action,
      'reason', action_record.notes,
      'createdAt', action_record.created_at,
      'reportId', action_record.report_id,
      'moderatorName', coalesce(nullif(trim(moderator.display_name), ''), 'Administrator')
    ) as data
    from public.moderation_actions as action_record
    left join public.profiles as moderator on moderator.id = action_record.moderator_id
    where action_record.subject_user_id = p_user_id
    order by action_record.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
  ) as item;

  return result_json;
end;
$$;

create or replace function public.rpc_admin_set_user_status(
  p_user_id uuid,
  p_action text,
  p_reason text,
  p_suspension_days integer default 7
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
  target_email text;
  next_status text;
  next_suspended_until timestamptz;
  audit_action text;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if not public.is_app_admin(viewer_id) then raise exception 'admin_required'; end if;
  if p_user_id is null then raise exception 'user_not_found'; end if;
  if p_user_id = viewer_id then raise exception 'cannot_moderate_self'; end if;
  if normalized_action not in ('suspend', 'reactivate') then
    raise exception 'invalid_user_status_action';
  end if;
  if char_length(normalized_reason) not between 10 and 1000 then
    raise exception 'moderation_reason_length';
  end if;
  if normalized_action = 'suspend'
    and p_suspension_days is not null
    and p_suspension_days not in (1, 7, 30) then
    raise exception 'invalid_suspension_duration';
  end if;

  select email into target_email
  from auth.users
  where id = p_user_id
  for update;
  if not found then raise exception 'user_not_found'; end if;
  if public.is_app_admin(p_user_id) then raise exception 'cannot_moderate_admin'; end if;

  if normalized_action = 'suspend' then
    next_status := 'suspended';
    next_suspended_until := case
      when p_suspension_days is null then null
      else now() + make_interval(days => p_suspension_days)
    end;
    audit_action := 'suspend';
  else
    next_status := 'active';
    next_suspended_until := null;
    audit_action := 'unsuspend';
  end if;

  insert into public.user_moderation_states (
    user_id, status, reason, suspended_until, updated_by, updated_at
  ) values (
    p_user_id, next_status, normalized_reason, next_suspended_until, viewer_id, now()
  ) on conflict (user_id) do update set
    status = excluded.status,
    reason = excluded.reason,
    suspended_until = excluded.suspended_until,
    updated_by = viewer_id,
    updated_at = now();

  insert into public.moderation_actions (
    report_id, subject_user_id, moderator_id, action, notes
  ) values (
    null, p_user_id, viewer_id, audit_action, normalized_reason
  );

  return jsonb_build_object(
    'userId', p_user_id,
    'email', target_email,
    'status', next_status,
    'suspendedUntil', next_suspended_until,
    'action', normalized_action
  );
end;
$$;

revoke all on function public.rpc_admin_search_users(text, text, integer, integer) from public, anon;
revoke all on function public.rpc_admin_get_user_history(uuid, integer) from public, anon;
revoke all on function public.rpc_admin_set_user_status(uuid, text, text, integer) from public, anon;

grant execute on function public.rpc_admin_search_users(text, text, integer, integer) to authenticated;
grant execute on function public.rpc_admin_get_user_history(uuid, integer) to authenticated;
grant execute on function public.rpc_admin_set_user_status(uuid, text, text, integer) to authenticated;
