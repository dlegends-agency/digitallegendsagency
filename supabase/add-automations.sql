-- Things Donna does on a schedule (at 8:00 AM Philippine time). Each person manages their own. Safe to run more than once.
create table if not exists public.donna_automations (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120),
  instruction text not null check (char_length(instruction) between 1 and 2000),
  frequency   text not null check (frequency in ('daily', 'weekdays', 'weekly')),
  weekday     int not null default 1 check (weekday between 0 and 6),
  research    boolean not null default false,
  active      boolean not null default true,
  last_run    date
);
grant select, insert, update, delete on public.donna_automations to authenticated;
alter table public.donna_automations enable row level security;
drop policy if exists "own automations" on public.donna_automations;
create policy "own automations" on public.donna_automations
  for all to authenticated
  using (public.is_admin() and user_id = auth.uid())
  with check (public.is_admin() and user_id = auth.uid());

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in ('assigned', 'mentioned', 'brief', 'automation'));
