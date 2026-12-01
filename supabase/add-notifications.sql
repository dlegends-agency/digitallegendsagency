-- In-dashboard notifications: you are told when someone assigns you a task or tags you with @. Safe to run more than once.
alter table public.tasks add column if not exists assignee_ids uuid[] not null default '{}';

create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  task_id     uuid references public.tasks (id) on delete cascade,
  kind        text not null check (kind in ('assigned', 'mentioned')),
  message     text not null,
  actor_email text,
  read_at     timestamptz
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

-- Rows are created by the triggers below only. People can read, mark read and clear their own.
revoke all on public.notifications from anon, authenticated;
grant select, delete   on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
alter table public.notifications enable row level security;
drop policy if exists "read own notifications" on public.notifications;
create policy "read own notifications" on public.notifications
  for select to authenticated using (public.is_admin() and user_id = auth.uid());
drop policy if exists "update own notifications" on public.notifications;
create policy "update own notifications" on public.notifications
  for update to authenticated using (public.is_admin() and user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "delete own notifications" on public.notifications;
create policy "delete own notifications" on public.notifications
  for delete to authenticated using (public.is_admin() and user_id = auth.uid());

-- Team members whose "@Name" (or "@email-name") appears in the text.
create or replace function public.mentioned_users(txt text)
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select a.user_id
  from public.admins a
  join auth.users u on u.id = a.user_id
  cross join lateral (select lower(coalesce(nullif(u.raw_user_meta_data ->> 'full_name', ''), split_part(u.email, '@', 1))) as handle) h
  where lower(coalesce(txt, '')) ~ ('@' || regexp_replace(h.handle, '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') || '($|[^a-z0-9_])');
$$;
revoke all on function public.mentioned_users(text) from public, anon, authenticated;

-- Tasks approved from Donna are marked, so every assignee is told, including the person who approved them.
alter table public.tasks add column if not exists created_via text;

create or replace function public.notify_task()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  actor text := auth.jwt() ->> 'email';
  now_ids uuid[];
  old_ids uuid[] := '{}';
  now_text text := concat_ws(' ', new.description, array_to_string(new.tags, ', '));
  old_text text := '';
  from_donna boolean := tg_op = 'INSERT' and coalesce(to_jsonb(new) ->> 'created_via', '') = 'donna';
begin
  now_ids := case when cardinality(new.assignee_ids) > 0 then new.assignee_ids else array_remove(array[new.assignee_id], null) end;
  if tg_op = 'UPDATE' then
    old_ids := case when cardinality(old.assignee_ids) > 0 then old.assignee_ids else array_remove(array[old.assignee_id], null) end;
    old_text := concat_ws(' ', old.description, array_to_string(old.tags, ', '));
  end if;

  insert into public.notifications (user_id, task_id, kind, message, actor_email)
  select a.user_id, new.id, 'assigned', 'assigned you to "' || new.title || '"', case when from_donna then 'donna' else actor end
  from public.admins a
  where a.user_id = any (now_ids) and not a.user_id = any (old_ids) and (from_donna or a.user_id is distinct from auth.uid());

  insert into public.notifications (user_id, task_id, kind, message, actor_email)
  select m, new.id, 'mentioned', 'tagged you in "' || new.title || '"', actor
  from (select public.mentioned_users(now_text) except select public.mentioned_users(old_text)) as hits(m)
  where m is distinct from auth.uid();

  return null;
exception when others then
  raise warning 'notify_task failed: %', sqlerrm;  -- never block saving a task
  return null;
end;
$$;
drop trigger if exists notify_tasks on public.tasks;
create trigger notify_tasks after insert or update of assignee_id, assignee_ids, description, tags on public.tasks
  for each row execute function public.notify_task();

create or replace function public.notify_comment()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.notifications (user_id, task_id, kind, message, actor_email)
  select m, new.task_id, 'mentioned', 'tagged you in a comment on "' || t.title || '"', auth.jwt() ->> 'email'
  from public.mentioned_users(new.body) as m
  join public.tasks t on t.id = new.task_id
  where m is distinct from auth.uid();
  return null;
exception when others then
  raise warning 'notify_comment failed: %', sqlerrm;
  return null;
end;
$$;
drop trigger if exists notify_comments on public.task_comments;
create trigger notify_comments after insert on public.task_comments
  for each row execute function public.notify_comment();
