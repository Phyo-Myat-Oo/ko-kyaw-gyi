create or replace function public.rpc_get_match_room_state(
  p_match_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  viewer_id uuid := auth.uid();
  match_home_team_id uuid;
  match_status text;
  viewer_is_manager boolean := false;
  confirmed_json jsonb;
  request_json jsonb;
begin
  select match_record.home_team_id, match_record.status
  into match_home_team_id, match_status
  from public.matches as match_record
  where match_record.id = p_match_id;

  if not found or match_status not in ('open', 'scheduled') then
    raise exception 'match_not_available';
  end if;

  if viewer_id is not null then
    viewer_is_manager := public.is_team_manager(match_home_team_id, viewer_id);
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
  from public.match_participants participant
  left join public.profiles profile on profile.id = participant.user_id
  left join public.teams team on team.id = participant.team_id
  where participant.match_id = p_match_id
    and participant.status = 'confirmed';

  if viewer_id is null then
    request_json := '[]'::jsonb;
  else
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', request.id,
      'type', request.request_type,
      'status', request.status,
      'name', case
        when request.request_type = 'team' then coalesce(team.name, 'Team')
        else coalesce(profile.display_name, 'Player')
      end,
      'requestedAt', request.requested_at,
      'isMine', request.requester_id = viewer_id
    ) order by request.requested_at), '[]'::jsonb)
    into request_json
    from public.match_join_requests request
    left join public.profiles profile on profile.id = request.requester_id
    left join public.teams team on team.id = request.requested_team_id
    where request.match_id = p_match_id
      and (viewer_is_manager or request.requester_id = viewer_id)
      and request.status in ('pending', 'waitlisted', 'confirmed');
  end if;

  return jsonb_build_object(
    'isManager', viewer_is_manager,
    'confirmed', confirmed_json,
    'requests', request_json
  );
end;
$$;
