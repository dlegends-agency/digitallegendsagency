-- Files attached to a task (instructions) or to a task comment. Safe to run more than once.
create table if not exists public.task_files (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  task_id    uuid not null references public.tasks (id) on delete cascade,
  comment_id uuid references public.task_comments (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 300),
  path       text not null unique,
  mime       text,
  size       bigint,
  author_id  uuid default auth.uid()
);
create index if not exists task_files_task_idx on public.task_files (task_id);

grant select, insert, delete on public.task_files to authenticated;
alter table public.task_files enable row level security;

drop policy if exists "admins read task files" on public.task_files;
create policy "admins read task files" on public.task_files
  for select to authenticated using (public.is_admin());
drop policy if exists "admins add task files" on public.task_files;
create policy "admins add task files" on public.task_files
  for insert to authenticated with check (public.is_admin() and author_id = auth.uid());
drop policy if exists "admins delete task files" on public.task_files;
create policy "admins delete task files" on public.task_files
  for delete to authenticated using (public.is_admin());

-- PRIVATE storage bucket (10 MB per file): images, PDF, Word, Excel, CSV.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-files', 'task-files', false, 10485760, array[
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/csv',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "admins read task uploads" on storage.objects;
create policy "admins read task uploads" on storage.objects
  for select to authenticated using (bucket_id = 'task-files' and public.is_admin());
drop policy if exists "admins add task uploads" on storage.objects;
create policy "admins add task uploads" on storage.objects
  for insert to authenticated with check (bucket_id = 'task-files' and public.is_admin());
drop policy if exists "admins delete task uploads" on storage.objects;
create policy "admins delete task uploads" on storage.objects
  for delete to authenticated using (bucket_id = 'task-files' and public.is_admin());
