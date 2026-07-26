-- Beta roster planning, private birthdays, captain-owned team retirement, and
-- public player-slot reopening. All mutations remain behind authenticated RPCs.

begin;

alter table public.profile_private_contacts
  add column if not exists date_of_birth date;

create or replace function public.enforce_private_profile_birth_date()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.date_of_birth is not null
    and (new.date_of_birth < date '1900-01-01' or new.date_of_birth > current_date) then
    raise exception 'invalid_birth_date';
  end if;
  return new;
end;
$$;

drop trigger if exists profile_private_contacts_birth_date_guard
  on public.profile_private_contacts;
create trigger profile_private_contacts_birth_date_guard
before insert or update of date_of_birth on public.profile_private_contacts
for each row execute function public.enforce_private_profile_birth_date();

create table if not exists public.match_roster_responses (
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'attending', 'not_attending', 'excluded')),
  responded_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (match_id, user_id)
);

create index if not exists match_roster_responses_team_match_idx
  on public.match_roster_responses (team_id, match_id, status);

alter table public.match_roster_responses enable row level security;
revoke all on table public.match_roster_responses from public, anon, authenticated;

create or replace function public._match_involves_team(p_match_id uuid, p_team_id uuid)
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
        p_team_id in (match_record.home_team_id, match_record.away_team_id)
        or exists (
          select 1
          from public.match_participants as participant
          where participant.match_id = match_record.id
            and participant.team_id = p_team_id
            and participant.participant_type = 'team'
            and participant.status = 'confirmed'
            and participant.cancelled_at is null
        )
      )
  );
$$;

create or replace function public.rpc_get_match_roster_plan(p_match_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  match_row public.matches%rowtype;
  teams_json jsonb;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;

  select * into match_row
  from public.matches
  where id = p_match_id and status in ('open', 'scheduled');
  if not found then raise exception 'match_not_available'; end if;

  with viewer_teams as (
    select member.team_id, member.role
    from public.team_members as member
    where member.user_id = viewer_id
      and member.status = 'active'
      and public._match_involves_team(p_match_id, member.team_id)
  ), payload as (
    select jsonb_build_object(
      'teamId', viewer_team.team_id,
      'teamName', team.name,
      'isManager', viewer_team.role in ('captain', 'co_captain'),
      'myStatus', coalesce(my_response.status, 'pending'),
      'players', coalesce((
        select jsonb_agg(jsonb_build_object(
          'userId', member.user_id,
          'name', coalesce(nullif(trim(profile.display_name), ''), 'Player'),
          'photoUrl', profile.photo_url,
          'position', profile.preferred_position,
          'status', coalesce(response.status, 'pending'),
          'isMe', member.user_id = viewer_id
        ) order by
          case member.role when 'captain' then 0 when 'co_captain' then 1 else 2 end,
          coalesce(nullif(trim(profile.display_name), ''), 'Player'))
        from public.team_members as member
        left join public.profiles as profile on profile.id = member.user_id
        left join public.match_roster_responses as response
          on response.match_id = p_match_id and response.user_id = member.user_id
        where member.team_id = viewer_team.team_id and member.status = 'active'
      ), '[]'::jsonb)
    ) as item
    from viewer_teams as viewer_team
    join public.teams as team on team.id = viewer_team.team_id and team.status = 'active'
    left join public.match_roster_responses as my_response
      on my_response.match_id = p_match_id and my_response.user_id = viewer_id
  )
  select coalesce(jsonb_agg(payload.item), '[]'::jsonb)
  into teams_json
  from payload;

  if jsonb_array_length(teams_json) = 0 then raise exception 'not_involved_team_member'; end if;

  return jsonb_build_object(
    'matchId', p_match_id,
    'startsAt', match_row.starts_at,
    'openPlayerSlots', match_row.open_player_slots,
    'canOpenPlayerSlots', match_row.visibility = 'public'
      and public.is_team_manager(match_row.home_team_id, viewer_id),
    'teams', teams_json
  );
end;
$$;

create or replace function public.rpc_set_my_match_availability(
  p_match_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  match_row public.matches%rowtype;
  viewer_team_id uuid;
  current_status text;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  if p_status not in ('attending', 'not_attending') then raise exception 'invalid_availability'; end if;

  select * into match_row from public.matches
  where id = p_match_id and status in ('open', 'scheduled')
  for update;
  if not found then raise exception 'match_not_available'; end if;
  if match_row.starts_at <= now() then raise exception 'match_already_started'; end if;

  select member.team_id into viewer_team_id
  from public.team_members as member
  where member.user_id = viewer_id and member.status = 'active'
    and public._match_involves_team(p_match_id, member.team_id)
  order by case member.role when 'captain' then 0 when 'co_captain' then 1 else 2 end
  limit 1;
  if viewer_team_id is null then raise exception 'not_involved_team_member'; end if;

  select response.status into current_status
  from public.match_roster_responses as response
  where response.match_id = p_match_id and response.user_id = viewer_id;
  if current_status = 'excluded' then raise exception 'excluded_from_match'; end if;

  insert into public.match_roster_responses (
    match_id, user_id, team_id, status, responded_at, decided_by, updated_at
  ) values (
    p_match_id, viewer_id, viewer_team_id, p_status, now(), viewer_id, now()
  )
  on conflict (match_id, user_id) do update
  set team_id = excluded.team_id, status = excluded.status,
      responded_at = now(), decided_by = viewer_id, updated_at = now();

  return jsonb_build_object('matchId', p_match_id, 'status', p_status);
end;
$$;

create or replace function public.rpc_manage_match_roster_player(
  p_match_id uuid,
  p_user_id uuid,
  p_excluded boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  target_team_id uuid;
  next_status text := case when p_excluded then 'excluded' else 'pending' end;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  if viewer_id = p_user_id then raise exception 'cannot_manage_self'; end if;
  if not exists (
    select 1 from public.matches
    where id = p_match_id and status in ('open', 'scheduled') and starts_at > now()
  ) then raise exception 'match_not_available'; end if;

  select member.team_id into target_team_id
  from public.team_members as member
  where member.user_id = p_user_id and member.status = 'active'
    and public._match_involves_team(p_match_id, member.team_id)
    and public.is_team_manager(member.team_id, viewer_id)
  limit 1;
  if target_team_id is null then raise exception 'not_roster_manager'; end if;

  insert into public.match_roster_responses (
    match_id, user_id, team_id, status, responded_at, decided_by, updated_at
  ) values (
    p_match_id, p_user_id, target_team_id, next_status,
    case when p_excluded then now() else null end, viewer_id, now()
  )
  on conflict (match_id, user_id) do update
  set team_id = excluded.team_id, status = excluded.status,
      responded_at = excluded.responded_at, decided_by = viewer_id, updated_at = now();

  return jsonb_build_object('matchId', p_match_id, 'userId', p_user_id, 'status', next_status);
end;
$$;

create or replace function public.rpc_update_match_player_slots(
  p_match_id uuid,
  p_open_player_slots integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  match_row public.matches%rowtype;
  confirmed_players integer;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  if p_open_player_slots < 0 or p_open_player_slots > 20 then raise exception 'invalid_player_slots'; end if;

  select * into match_row from public.matches
  where id = p_match_id and status in ('open', 'scheduled') and starts_at > now()
  for update;
  if not found then raise exception 'match_not_available'; end if;
  if match_row.visibility <> 'public' then raise exception 'private_match_slots_locked'; end if;
  if not public.is_team_manager(match_row.home_team_id, viewer_id) then
    raise exception 'not_match_manager';
  end if;

  select count(*)::integer into confirmed_players
  from public.match_participants
  where match_id = p_match_id and participant_type = 'player'
    and status = 'confirmed' and cancelled_at is null;
  if p_open_player_slots < confirmed_players then raise exception 'slots_below_confirmed_players'; end if;

  update public.matches
  set open_player_slots = p_open_player_slots, updated_at = now()
  where id = p_match_id;

  return jsonb_build_object(
    'matchId', p_match_id,
    'openPlayerSlots', p_open_player_slots,
    'confirmedPlayers', confirmed_players
  );
end;
$$;

create or replace function public.rpc_delete_my_team(p_team_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  team_row public.teams%rowtype;
begin
  if viewer_id is null then raise exception 'not_authenticated'; end if;
  if public.is_user_suspended(viewer_id) then raise exception 'account_suspended'; end if;
  select * into team_row from public.teams where id = p_team_id for update;
  if not found then raise exception 'team_not_found'; end if;
  if team_row.captain_id <> viewer_id then raise exception 'not_team_captain'; end if;
  if team_row.status <> 'active' then raise exception 'team_not_active'; end if;

  if exists (
    select 1 from public.matches
    where p_team_id in (home_team_id, away_team_id)
      and status in ('open', 'scheduled')
      and starts_at + make_interval(mins => duration_minutes) >= now()
  ) then raise exception 'active_match_exists'; end if;
  if exists (
    select 1 from public.team_challenges
    where p_team_id in (challenger_team_id, challenged_team_id)
      and status in ('pending', 'changes_requested')
  ) then raise exception 'active_challenge_exists'; end if;

  update public.teams
  set status = 'archived', looking_for_players = false, archived_at = now()
  where id = p_team_id;
  update public.join_requests
  set status = 'rejected', decided_by = viewer_id, decided_at = now()
  where team_id = p_team_id and status = 'pending';

  return jsonb_build_object('teamId', p_team_id, 'status', 'archived');
end;
$$;

-- Post-match attendance now includes confirmed independent players plus team
-- members who explicitly marked themselves as playing. A declined or pending
-- RSVP can never become an accidental no-show.
create or replace function public._match_eligible_players(p_match_id uuid)
returns table (user_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select distinct eligible.user_id
  from (
    select response.user_id
    from public.match_roster_responses as response
    join public.team_members as member
      on member.team_id = response.team_id and member.user_id = response.user_id
    where response.match_id = p_match_id
      and response.status = 'attending'
      and member.status = 'active'
      and public._match_involves_team(p_match_id, response.team_id)

    union

    select participant.user_id
    from public.match_participants as participant
    where participant.match_id = p_match_id
      and participant.participant_type = 'player'
      and participant.status = 'confirmed'
      and participant.cancelled_at is null
      and participant.user_id is not null
  ) as eligible
  where eligible.user_id is not null;
$$;

revoke all on function public.enforce_private_profile_birth_date() from public, anon, authenticated;
revoke all on function public._match_involves_team(uuid, uuid) from public, anon, authenticated;
revoke all on function public.rpc_get_match_roster_plan(uuid) from public, anon;
revoke all on function public.rpc_set_my_match_availability(uuid, text) from public, anon;
revoke all on function public.rpc_manage_match_roster_player(uuid, uuid, boolean) from public, anon;
revoke all on function public.rpc_update_match_player_slots(uuid, integer) from public, anon;
revoke all on function public.rpc_delete_my_team(uuid) from public, anon;
revoke all on function public._match_eligible_players(uuid) from public, anon, authenticated;

grant execute on function public.rpc_get_match_roster_plan(uuid) to authenticated;
grant execute on function public.rpc_set_my_match_availability(uuid, text) to authenticated;
grant execute on function public.rpc_manage_match_roster_player(uuid, uuid, boolean) to authenticated;
grant execute on function public.rpc_update_match_player_slots(uuid, integer) to authenticated;
grant execute on function public.rpc_delete_my_team(uuid) to authenticated;

commit;
