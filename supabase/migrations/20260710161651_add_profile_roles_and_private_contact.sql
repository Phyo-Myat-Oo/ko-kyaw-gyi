alter table public.profiles
  add column if not exists profile_role text not null default 'player',
  add column if not exists skill_level text,
  add column if not exists emergency_contact_name text,
  add column if not exists emergency_contact_phone text;

alter table public.profiles
  drop constraint if exists profiles_profile_role_check,
  add constraint profiles_profile_role_check
    check (profile_role in ('player', 'captain', 'both'));

alter table public.profiles
  drop constraint if exists profiles_skill_level_check,
  add constraint profiles_skill_level_check
    check (skill_level is null or skill_level in ('Beginner', 'Intermediate', 'Competitive'));

comment on column public.profiles.emergency_contact_name is
  'Private emergency contact name. Only the profile owner should update/read this through app flows.';

comment on column public.profiles.emergency_contact_phone is
  'Private emergency contact phone. Only the profile owner should update/read this through app flows.';
