create table if not exists public.profile_private_contacts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  contact_number text,
  emergency_contact_name text,
  emergency_contact_phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profile_private_contacts enable row level security;

grant select, insert, update on public.profile_private_contacts to authenticated;

drop policy if exists profile_private_contacts_select_own
  on public.profile_private_contacts;
create policy profile_private_contacts_select_own
  on public.profile_private_contacts
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists profile_private_contacts_insert_own
  on public.profile_private_contacts;
create policy profile_private_contacts_insert_own
  on public.profile_private_contacts
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists profile_private_contacts_update_own
  on public.profile_private_contacts;
create policy profile_private_contacts_update_own
  on public.profile_private_contacts
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop trigger if exists touch_profile_private_contacts_updated_at
  on public.profile_private_contacts;
create trigger touch_profile_private_contacts_updated_at
  before update on public.profile_private_contacts
  for each row execute function public.touch_updated_at();

comment on table public.profile_private_contacts is
  'Owner-only private profile contact details for emergency/contact data.';
