-- Public browsing is allowed, while all mutations remain authenticated and RLS-protected.
drop policy if exists matches_public_read on public.matches;
create policy matches_public_read
on public.matches for select
to anon
using (status in ('open'::public.match_status, 'scheduled'::public.match_status));

drop policy if exists teams_public_read on public.teams;
create policy teams_public_read
on public.teams for select
to anon
using (status = 'active'::public.team_status);

-- Trigger-only functions must not be callable through the Data API.
revoke execute on function public.enforce_captain_limits() from public, anon, authenticated;
revoke execute on function public.reconcile_match_score(uuid) from public, anon, authenticated;

-- RLS helper functions are available only to signed-in users.
revoke execute on function public.is_active_team_member(uuid, uuid) from public, anon;
revoke execute on function public.is_match_captain(uuid, uuid) from public, anon;
revoke execute on function public.is_team_captain(uuid, uuid) from public, anon;
revoke execute on function public.user_captains_active_team(uuid) from public, anon;
grant execute on function public.is_active_team_member(uuid, uuid) to authenticated;
grant execute on function public.is_match_captain(uuid, uuid) to authenticated;
grant execute on function public.is_team_captain(uuid, uuid) to authenticated;
grant execute on function public.user_captains_active_team(uuid) to authenticated;

-- Application RPCs require a valid authenticated session.
revoke execute on function public.rpc_accept_captain_transfer(uuid) from public, anon;
revoke execute on function public.rpc_accept_challenge(uuid, uuid) from public, anon;
revoke execute on function public.rpc_create_team(text, text) from public, anon;
revoke execute on function public.rpc_decide_join_request(uuid, boolean) from public, anon;
revoke execute on function public.rpc_post_challenge(uuid, text, timestamptz, text) from public, anon;
revoke execute on function public.rpc_request_captain_transfer(uuid, uuid) from public, anon;
revoke execute on function public.rpc_request_join(uuid) from public, anon;
revoke execute on function public.rpc_submit_score_report(uuid, integer, integer) from public, anon;
grant execute on function public.rpc_accept_captain_transfer(uuid) to authenticated;
grant execute on function public.rpc_accept_challenge(uuid, uuid) to authenticated;
grant execute on function public.rpc_create_team(text, text) to authenticated;
grant execute on function public.rpc_decide_join_request(uuid, boolean) to authenticated;
grant execute on function public.rpc_post_challenge(uuid, text, timestamptz, text) to authenticated;
grant execute on function public.rpc_request_captain_transfer(uuid, uuid) to authenticated;
grant execute on function public.rpc_request_join(uuid) to authenticated;
grant execute on function public.rpc_submit_score_report(uuid, integer, integer) to authenticated;

alter function public.touch_updated_at() set search_path = public;
alter function public.generate_team_code() set search_path = public;

-- Public buckets serve object URLs without a listing policy.
drop policy if exists profile_photos_public_read on storage.objects;
