-- Bookmarked ("Active") tasks shown in the top bar. Each person has their own, at most 5. Safe to run more than once.
create table if not exists public.task_bookmarks (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id    uuid not null references public.tasks (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, task_id)
);
grant select, insert, delete on public.task_bookmarks to authenticated;
alter table public.task_bookmarks enable row level security;
drop policy if exists "own bookmarks" on public.task_bookmarks;
create policy "own bookmarks" on public.task_bookmarks
  for all to authenticated
  using (public.is_admin() and user_id = auth.uid())
  with check (public.is_admin() and user_id = auth.uid());

-- The limit is enforced here as well as on the page, so it cannot be skipped.
create or replace function public.limit_bookmarks()
returns trigger language plpgsql as $$
begin
  if (select count(*) from public.task_bookmarks where user_id = new.user_id) >= 5 then
    raise exception 'You can bookmark up to 5 tasks. Remove one first.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists limit_bookmarks on public.task_bookmarks;
create trigger limit_bookmarks before insert on public.task_bookmarks
  for each row execute function public.limit_bookmarks();
