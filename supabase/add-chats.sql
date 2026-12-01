-- Saved conversations with Donna. Each person sees only their own. Safe to run more than once.
create table if not exists public.donna_chats (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 120),
  messages   jsonb not null default '[]' check (pg_column_size(messages) <= 1000000)
);
create index if not exists donna_chats_user_idx on public.donna_chats (user_id, updated_at desc);

create or replace function public.donna_chats_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists donna_chats_touch on public.donna_chats;
create trigger donna_chats_touch before update on public.donna_chats
  for each row execute function public.donna_chats_touch();

grant select, insert, update, delete on public.donna_chats to authenticated;
alter table public.donna_chats enable row level security;
drop policy if exists "own donna chats" on public.donna_chats;
create policy "own donna chats" on public.donna_chats
  for all to authenticated
  using (public.is_admin() and user_id = auth.uid())
  with check (public.is_admin() and user_id = auth.uid());
