-- Team metadata and the co-captain enum value are kept separate from the
-- functions that use it. Postgres makes newly-added enum values available only
-- after this migration commits.
alter type public.member_role add value if not exists 'co_captain';

alter table public.teams
  add column if not exists logo_path text,
  add column if not exists skill_level text,
  add column if not exists looking_for_players boolean not null default false;

alter table public.teams
  drop constraint if exists teams_skill_level_check;

alter table public.teams
  add constraint teams_skill_level_check
  check (skill_level is null or skill_level in ('Beginner', 'Intermediate', 'Competitive'));

create index if not exists teams_looking_location_level_idx
  on public.teams (location_id, skill_level)
  where status = 'active' and looking_for_players;

create index if not exists team_members_active_user_team_idx
  on public.team_members (user_id, team_id)
  where status = 'active';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'team-logos',
  'team-logos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
