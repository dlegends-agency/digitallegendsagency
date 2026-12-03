-- Donna's daily report on the Today page. One per person per day; each person sees only their own. Safe to run more than once.
create table if not exists public.daily_briefs (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day        date not null,
  content    text not null check (char_length(content) <= 20000),
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
grant select, insert, update, delete on public.daily_briefs to authenticated;
alter table public.daily_briefs enable row level security;
drop policy if exists "own daily briefs" on public.daily_briefs;
create policy "own daily briefs" on public.daily_briefs
  for all to authenticated
  using (public.is_admin() and user_id = auth.uid())
  with check (public.is_admin() and user_id = auth.uid());

-- Lets the 8 AM report appear in Notifications.
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in ('assigned', 'mentioned', 'brief'));
