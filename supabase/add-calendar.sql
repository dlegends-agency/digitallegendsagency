-- Meetings shown under "Today's meetings". Added by hand now; Google Calendar can fill the same table later
-- (source = 'google'). Each person sees only their own. Safe to run more than once.
create table if not exists public.calendar_events (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  starts_at   timestamptz not null,
  ends_at     timestamptz,
  attendees   text check (char_length(attendees) <= 300),
  link        text check (char_length(link) <= 500),
  source      text not null default 'manual' check (source in ('manual', 'google')),
  external_id text,
  unique (user_id, source, external_id)
);
create index if not exists calendar_events_user_idx on public.calendar_events (user_id, starts_at);
grant select, insert, update, delete on public.calendar_events to authenticated;
alter table public.calendar_events enable row level security;
drop policy if exists "own calendar events" on public.calendar_events;
create policy "own calendar events" on public.calendar_events
  for all to authenticated
  using (public.is_admin() and user_id = auth.uid())
  with check (public.is_admin() and user_id = auth.uid());
