-- Donna's company memory: saved meeting notes and one search across everything an admin can see.
-- Run after the earlier Donna files (brain, chats, files). Safe to run more than once.
create table if not exists public.meeting_notes (
  drive_id     text primary key,
  name         text not null check (char_length(name) between 1 and 400),
  meeting_date date,
  content      text not null check (char_length(content) <= 250000),
  synced_at    timestamptz not null default now()
);
grant select, insert, update, delete on public.meeting_notes to authenticated;
alter table public.meeting_notes enable row level security;
drop policy if exists "admins manage meeting notes" on public.meeting_notes;
create policy "admins manage meeting notes" on public.meeting_notes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Finds items containing any of the words. It runs with the caller's own access (security invoker),
-- returns no text (the site removes password lines before Donna sees anything) and skips private docs.
create or replace function public.donna_search(q text, only_kind text default 'all', max_results int default 20)
returns table (kind text, id text, title text, happened timestamptz, rank real)
language sql stable security invoker set search_path = public
as $$
  with words as (
    select string_agg(distinct w, ' | ') as expr
    from regexp_split_to_table(lower(coalesce(q, '')), '[^[:alnum:]]+') as w
    where length(w) > 2
  ),
  query as (select to_tsquery('english', expr) as tsq from words where expr is not null),
  items (kind, id, title, body, happened) as (
    select 'task', t.id::text, t.title,
      concat_ws(' ', t.description,
        (select string_agg(c.body, ' ') from public.task_comments c where c.task_id = t.id),
        (select string_agg(i.text, ' ') from public.task_checklist_items i where i.task_id = t.id),
        (select string_agg(f.name, ' ') from public.task_files f where f.task_id = t.id)),
      t.created_at
    from public.tasks t
    union all select 'project', p.id::text, p.name, p.description, p.created_at from public.projects p
    union all select 'doc', d.id::text, d.title, concat_ws(' ', array_to_string(d.tags, ' '), d.blocks::text), d.updated_at
      from public.docs d where not d.is_private and d.archived_at is null
    union all select 'meeting', m.drive_id, m.name, m.content, m.meeting_date::timestamptz from public.meeting_notes m
    union all select 'note', n.id::text, n.title, n.body, n.updated_at from public.brain_notes n
    union all select 'chat', c.id::text, c.title, c.messages::text, c.updated_at from public.donna_chats c where c.user_id = auth.uid()
  )
  select i.kind, i.id, i.title, i.happened,
    ts_rank(setweight(to_tsvector('english', i.title), 'A') || setweight(to_tsvector('english', left(coalesce(i.body, ''), 200000)), 'D'), query.tsq)
  from items i, query
  where (only_kind = 'all' or i.kind = only_kind)
    and to_tsvector('english', i.title || ' ' || left(coalesce(i.body, ''), 200000)) @@ query.tsq
  order by 5 desc, 4 desc nulls last
  limit least(greatest(max_results, 1), 40);
$$;
revoke all on function public.donna_search(text, text, int) from public, anon;
grant execute on function public.donna_search(text, text, int) to authenticated;
