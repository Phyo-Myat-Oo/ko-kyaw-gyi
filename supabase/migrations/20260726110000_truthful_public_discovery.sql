-- Aggregate-only public discovery statistics. These values replace the
-- hard-coded launch metrics and deliberately exclude archived or suspended
-- records without exposing profile or moderation details.

create or replace function public.rpc_get_public_discovery_stats()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'gamesThisWeek', (
      select count(*)::integer
      from public.matches as match_record
      join public.teams as home_team on home_team.id = match_record.home_team_id
      where match_record.visibility = 'public'
        and match_record.status in ('open', 'scheduled')
        and match_record.starts_at >= now()
        and match_record.starts_at < now() + interval '7 days'
        and home_team.status = 'active'
    ),
    'activePlayers', (
      select count(*)::integer
      from public.profiles as profile
      where not exists (
        select 1
        from public.user_moderation_states as moderation
        where moderation.user_id = profile.id
          and moderation.status = 'suspended'
          and (moderation.suspended_until is null or moderation.suspended_until > now())
      )
    ),
    'verifiedVenues', (
      select count(*)::integer
      from public.venues as venue
      where venue.status = 'active'
    )
  );
$$;

revoke all on function public.rpc_get_public_discovery_stats() from public;
grant execute on function public.rpc_get_public_discovery_stats() to anon, authenticated;

