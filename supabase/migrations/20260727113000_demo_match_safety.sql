-- Presentation fixtures must be unmistakable and must never accept real join requests.

alter table public.matches
  add column if not exists is_demo boolean not null default false;

update public.matches
set is_demo = true
where id::text like '91000000-%';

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
  viewer_id uuid := auth.uid();
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  if exists (
    select 1 from public.matches as match_record
    where match_record.id = p_match_id and match_record.is_demo
  ) then raise exception 'demo_match_joining_disabled'; end if;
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

create or replace function public.rpc_get_match_room_details(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  payload jsonb;
  demo_match boolean := false;
begin
  if not public.can_view_match(p_match_id, auth.uid()) then
    raise exception 'match_not_available';
  end if;

  select coalesce(match_record.is_demo, false)
  into demo_match
  from public.matches as match_record
  where match_record.id = p_match_id;

  payload := public._rpc_get_match_room_details_unchecked(p_match_id);
  return jsonb_set(payload, '{match,isDemo}', to_jsonb(demo_match), true);
end;
$$;

revoke all on function public.rpc_request_match_join(uuid, text, uuid) from public, anon;
revoke all on function public.rpc_get_match_room_details(uuid) from public;
grant execute on function public.rpc_request_match_join(uuid, text, uuid) to authenticated;
grant execute on function public.rpc_get_match_room_details(uuid) to anon, authenticated;
