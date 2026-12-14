-- Google Calendar sync for "Today's meetings". Run after add-calendar.sql. Safe to run more than once.
alter table public.calendar_events add column if not exists all_day boolean not null default false;

-- Which Google calendar belongs to which person. Rows are written by the site's server only, after it has checked
-- that the person may link that calendar, so one person cannot read another's calendar.
create table if not exists public.calendar_links (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  calendar_id text not null unique check (char_length(calendar_id) <= 320),
  linked_by   uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  last_synced timestamptz
);
revoke all on public.calendar_links from anon, authenticated;
grant select on public.calendar_links to authenticated;
alter table public.calendar_links enable row level security;
drop policy if exists "read own calendar link" on public.calendar_links;
create policy "read own calendar link" on public.calendar_links
  for select to authenticated using (public.is_admin() and user_id = auth.uid());

-- Make the new table and column visible to the API right away.
notify pgrst, 'reload schema';
