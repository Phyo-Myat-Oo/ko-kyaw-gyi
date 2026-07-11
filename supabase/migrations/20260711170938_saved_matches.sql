create table if not exists public.saved_matches (
  user_id uuid not null references auth.users(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, match_id)
);

alter table public.saved_matches enable row level security;

drop policy if exists saved_matches_select_own on public.saved_matches;
create policy saved_matches_select_own
on public.saved_matches for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists saved_matches_insert_own on public.saved_matches;
create policy saved_matches_insert_own
on public.saved_matches for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists saved_matches_delete_own on public.saved_matches;
create policy saved_matches_delete_own
on public.saved_matches for delete
to authenticated
using ((select auth.uid()) = user_id);

revoke all on table public.saved_matches from public, anon;
grant select, insert, delete on table public.saved_matches to authenticated;

create index if not exists saved_matches_user_created_at_idx
  on public.saved_matches (user_id, created_at desc);
