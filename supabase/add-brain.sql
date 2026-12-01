-- Donna's brain: short linked notes the team has approved. Admins only. Safe to run more than once.
create table if not exists public.brain_notes (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  title            text not null check (char_length(title) between 1 and 150),
  kind             text not null default 'note' check (kind in ('client', 'project', 'person', 'decision', 'meeting', 'note')),
  body             text not null default '' check (char_length(body) <= 20000),
  source           text check (char_length(source) <= 300),
  created_by_email text default (auth.jwt() ->> 'email')
);
create unique index if not exists brain_title_idx on public.brain_notes (lower(title));

create or replace function public.brain_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists brain_touch on public.brain_notes;
create trigger brain_touch before update on public.brain_notes
  for each row execute function public.brain_touch();

grant select, insert, update, delete on public.brain_notes to authenticated;
alter table public.brain_notes enable row level security;
drop policy if exists "admins manage brain" on public.brain_notes;
create policy "admins manage brain" on public.brain_notes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
