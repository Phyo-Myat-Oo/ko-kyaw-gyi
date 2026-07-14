create table public.match_announcements (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 600),
  created_at timestamptz not null default now()
);

create index match_announcements_match_created_idx
  on public.match_announcements (match_id, created_at desc);

alter table public.match_announcements enable row level security;
revoke all on table public.match_announcements from public, anon, authenticated;

create or replace function public.rpc_get_match_room_details(p_match_id uuid)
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
    match_record.id as match_id,
    match_record.status as match_status,
    match_record.title,
    match_record.venue,
    match_record.area,
    match_record.starts_at,
    match_record.format,
    match_record.level,
    match_record.open_player_slots,
    match_record.open_team_slots,
    match_record.cost_amount,
    match_record.cost_unit,
    match_record.duration_minutes,
    match_record.court_type,
    match_record.notes,
    host_team.id as home_team_id,
    host_team.name as home_team_name,
    host_team.logo_path as home_team_logo_path,
    host_team.captain_id as captain_id,
    location_record.latitude,
    location_record.longitude
  into match_row
  from public.matches as match_record
  join public.teams as host_team on host_team.id = match_record.home_team_id
  left join public.locations as location_record on location_record.id = match_record.location_id
  where match_record.id = p_match_id;

  if not found or match_row.match_status not in ('open', 'scheduled') then
    raise exception 'match_not_available';
  end if;

  if viewer_id is not null then
    viewer_is_manager := public.is_team_manager(match_row.home_team_id, viewer_id);

    select exists (
      select 1
      from public.match_participants as participant
      where participant.match_id = p_match_id
        and participant.status = 'confirmed'
        and (
          participant.user_id = viewer_id
          or (
            participant.team_id is not null
            and public.is_active_team_member(participant.team_id, viewer_id)
          )
        )
    )
    into viewer_is_confirmed;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', participant.id,
    'requestId', participant.request_id,
    'type', participant.participant_type,
    'name', case
      when participant.participant_type = 'team' then coalesce(team.name, 'Team')
      else coalesce(profile.display_name, 'Player')
    end,
    'confirmedAt', participant.confirmed_at
  ) order by participant.confirmed_at), '[]'::jsonb)
  into confirmed_json
  from public.match_participants as participant
  left join public.profiles as profile on profile.id = participant.user_id
  left join public.teams as team on team.id = participant.team_id
  where participant.match_id = p_match_id
    and participant.status = 'confirmed';

  if viewer_id is null then
    request_json := '[]'::jsonb;
  else
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', request_record.id,
      'type', request_record.request_type,
      'status', request_record.status,
      'name', case
        when request_record.request_type = 'team' then coalesce(team.name, 'Team')
        else coalesce(profile.display_name, 'Player')
      end,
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
    )
    into organizer_contact_json
    from public.profiles as captain_profile
    left join public.profile_private_contacts as private_contact on private_contact.user_id = captain_profile.id
    where captain_profile.id = match_row.captain_id;
  end if;

  return jsonb_build_object(
    'match', jsonb_build_object(
      'id', match_row.match_id,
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
      'teamName', match_row.home_team_name,
      'teamLogoPath', match_row.home_team_logo_path,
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
  normalized_body text := trim(p_body);
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select home_team_id
  into home_team_id
  from public.matches
  where id = p_match_id
    and status in ('open', 'scheduled');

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

  return announcement_id;
end;
$$;

revoke all on function public.rpc_get_match_room_details(uuid) from public;
revoke all on function public.rpc_post_match_announcement(uuid, text) from public, anon;
grant execute on function public.rpc_get_match_room_details(uuid) to anon, authenticated;
grant execute on function public.rpc_post_match_announcement(uuid, text) to authenticated;
