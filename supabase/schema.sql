-- Digital Legends Agency: admin backend schema
-- Run in Supabase: Dashboard > SQL Editor > New query > paste everything > Run.
-- It is safe to run again whenever this file changes.

-- ============================================================
-- Tables
-- ============================================================
create table if not exists public.leads (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name       text not null check (char_length(name) between 1 and 200),
  email      text not null check (char_length(email) between 3 and 320),
  message    text check (char_length(message) <= 5000),
  status     text not null default 'new' check (status in ('new', 'contacted', 'closed')),
  note       text check (char_length(note) <= 5000)
);

create table if not exists public.site_content (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

-- Roles: 'super_admin' (can see Log and Users, and grant access) or 'admin' (everything else).
alter table public.admins add column if not exists role text not null default 'admin';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'admins_role_check') then
    alter table public.admins add constraint admins_role_check check (role in ('admin', 'super_admin'));
  end if;
end $$;

create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null check (char_length(name) between 1 and 200),
  description text check (char_length(description) <= 5000),
  category    text check (char_length(category) <= 60),
  due_date    date
);

create table if not exists public.tasks (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  project_id   uuid references public.projects (id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 300),
  description  text check (char_length(description) <= 5000),
  status       text not null default 'open' check (status in ('open', 'in_progress', 'blocked', 'done')),
  priority     text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  due_date     date,
  tags         text[] not null default '{}',
  completed_at timestamptz
);
create index if not exists tasks_project_idx on public.tasks (project_id);

-- Who created each project and task. Filled automatically from the signed-in user's email.
alter table public.projects add column if not exists created_by_email text default (auth.jwt() ->> 'email');
alter table public.tasks    add column if not exists created_by_email text default (auth.jwt() ->> 'email');

-- Archived tasks (done cards can be archived out of the board).
alter table public.tasks add column if not exists archived_at timestamptz;

-- Card order on the project board (lower shows higher). Existing tasks keep their created order.
alter table public.tasks add column if not exists position double precision;
update public.tasks set position = extract(epoch from created_at) where position is null;
alter table public.tasks alter column position set default extract(epoch from now());

-- Task assignment: who is responsible for a task.
alter table public.tasks add column if not exists assignee_id uuid references auth.users (id) on delete set null;
alter table public.tasks add column if not exists assignee_email text;

-- Project categories, managed from the dashboard.
create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name       text not null unique check (char_length(name) between 1 and 60),
  color      text not null default 'sky' check (color in ('sky', 'violet', 'pink', 'emerald', 'amber', 'slate'))
);
insert into public.categories (name, color) values
  ('Website', 'sky'), ('Client', 'violet'), ('Marketing', 'pink'), ('Internal', 'amber'), ('Product', 'emerald')
on conflict (name) do nothing;

-- Time log: each person logs their own time. Feeds the Insights page. Only you can see your entries.
create table if not exists public.time_entries (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid default auth.uid(),
  user_email  text default (auth.jwt() ->> 'email'),
  entry_date  date not null default current_date,
  minutes     int not null check (minutes between 1 and 1440),
  category    text not null check (char_length(category) between 1 and 60),
  note        text check (char_length(note) <= 500)
);
alter table public.time_entries add column if not exists user_id uuid default auth.uid();
alter table public.time_entries add column if not exists user_email text default (auth.jwt() ->> 'email');
create index if not exists time_entries_user_idx on public.time_entries (user_id, entry_date desc);
-- Which task the time was spent on (set when you use the task timer).
alter table public.time_entries add column if not exists task_id uuid references public.tasks (id) on delete set null;
create index if not exists time_entries_task_idx on public.time_entries (task_id);

-- A running task timer. One per person: starting a new one logs the old one first.
create table if not exists public.timers (
  user_id    uuid primary key default auth.uid(),
  task_id    uuid not null references public.tasks (id) on delete cascade,
  task_title text not null check (char_length(task_title) <= 300),
  category   text check (char_length(category) <= 60),
  started_at timestamptz not null default now()
);

-- Blog posts. Written in Markdown. Visitors can read published posts only.
create table if not exists public.blog_posts (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  published_at    timestamptz,
  status          text not null default 'draft' check (status in ('draft', 'published')),
  title           text not null check (char_length(title) between 1 and 200),
  slug            text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 120),
  excerpt         text check (char_length(excerpt) <= 400),
  content         text not null default '' check (char_length(content) <= 200000),
  cover_image     text check (char_length(cover_image) <= 1000),
  category        text check (char_length(category) <= 60),
  tags            text[] not null default '{}',
  seo_description text check (char_length(seo_description) <= 200),
  author_name     text check (char_length(author_name) <= 100),
  author_email    text default (auth.jwt() ->> 'email')
);
create index if not exists blog_posts_published_idx on public.blog_posts (status, published_at desc);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists blog_posts_touch on public.blog_posts;
create trigger blog_posts_touch before update on public.blog_posts
  for each row execute function public.touch_updated_at();

-- Public storage bucket for blog images (5 MB, images only). Only admins can upload.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('blog-images', 'blog-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Resources: a curated list of tools and repositories, with GitHub details. Visitors can read published ones only.
create table if not exists public.resources (
  id                uuid primary key default gen_random_uuid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  published_at      timestamptz,
  status            text not null default 'draft' check (status in ('draft', 'published')),
  title             text not null check (char_length(title) between 1 and 200),
  slug              text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 120),
  summary           text check (char_length(summary) <= 200),
  body              text not null default '' check (char_length(body) <= 100000),
  tags              text[] not null default '{}',
  github_url        text check (char_length(github_url) <= 300),
  github_stars      int,
  github_language   text check (char_length(github_language) <= 60),
  github_license    text check (char_length(github_license) <= 60),
  github_updated_at timestamptz,
  created_by_email  text default (auth.jwt() ->> 'email')
);
create index if not exists resources_published_idx on public.resources (status, published_at desc);
drop trigger if exists resources_touch on public.resources;
create trigger resources_touch before update on public.resources
  for each row execute function public.touch_updated_at();

-- Checklist items and comments on a task.
create table if not exists public.task_checklist_items (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  task_id    uuid not null references public.tasks (id) on delete cascade,
  text       text not null check (char_length(text) between 1 and 300),
  done       boolean not null default false,
  position   int not null default 0
);
create index if not exists checklist_task_idx on public.task_checklist_items (task_id);

create table if not exists public.task_comments (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  task_id      uuid not null references public.tasks (id) on delete cascade,
  body         text not null check (char_length(body) between 1 and 5000),
  author_id    uuid default auth.uid(),
  author_email text default (auth.jwt() ->> 'email')
);
create index if not exists comments_task_idx on public.task_comments (task_id);

-- Privacy-friendly analytics: no cookies, no IP addresses, no personal data.
create table if not exists public.analytics_events (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  session_id  text not null check (char_length(session_id) <= 64),
  type        text not null check (type in ('pageview', 'section', 'cta_click', 'click_out', 'form_submit')),
  path        text check (char_length(path) <= 300),
  label       text check (char_length(label) <= 200),
  referrer    text check (char_length(referrer) <= 200),
  device      text check (device in ('desktop', 'tablet', 'mobile')),
  utm_source   text check (char_length(utm_source) <= 100),
  utm_medium   text check (char_length(utm_medium) <= 100),
  utm_campaign text check (char_length(utm_campaign) <= 100)
);
create index if not exists analytics_created_idx on public.analytics_events (created_at desc);

-- Activity log: filled automatically by triggers below. Nobody writes to it directly.
create table if not exists public.activity_log (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  actor_email text,
  action      text not null,
  entity      text not null,
  summary     text not null
);
create index if not exists activity_created_idx on public.activity_log (created_at desc);

-- ============================================================
-- Table privileges (new Supabase projects do not grant these automatically).
-- Row-level security below decides which rows each role can touch.
-- ============================================================
grant usage on schema public to anon, authenticated;
grant insert                         on public.leads            to anon;
grant select, insert, update, delete on public.leads            to authenticated;
grant select                         on public.site_content     to anon;
grant select, insert, update, delete on public.site_content     to authenticated;
grant select                         on public.admins           to authenticated;
grant select, insert, update, delete on public.projects         to authenticated;
grant select, insert, update, delete on public.tasks            to authenticated;
grant insert                         on public.analytics_events to anon, authenticated;
grant select, delete                 on public.analytics_events to authenticated;
grant select                         on public.activity_log     to authenticated;
grant select, insert, update, delete on public.categories       to authenticated;
grant select, insert, update, delete on public.task_checklist_items to authenticated;
grant select, insert, delete         on public.task_comments    to authenticated;
-- Visitors may read these columns of published posts only (author_email stays private).
grant select (id, created_at, updated_at, published_at, status, title, slug, excerpt, content, cover_image, category, tags, seo_description, author_name)
  on public.blog_posts to anon;
grant select, insert, update, delete on public.blog_posts       to authenticated;
grant select, insert, update, delete on public.time_entries     to authenticated;
grant select, insert, update, delete on public.timers           to authenticated;
-- Visitors may read these columns of published resources only (created_by_email stays private).
grant select (id, created_at, updated_at, published_at, status, title, slug, summary, body, tags, github_url, github_stars, github_language, github_license, github_updated_at)
  on public.resources to anon;
grant select, insert, update, delete on public.resources        to authenticated;

-- ============================================================
-- Row-level security
-- ============================================================
alter table public.leads            enable row level security;
alter table public.site_content     enable row level security;
alter table public.admins           enable row level security;
alter table public.projects         enable row level security;
alter table public.tasks            enable row level security;
alter table public.analytics_events enable row level security;
alter table public.activity_log     enable row level security;
alter table public.categories       enable row level security;
alter table public.task_checklist_items enable row level security;
alter table public.task_comments    enable row level security;
alter table public.blog_posts       enable row level security;
alter table public.time_entries     enable row level security;
alter table public.timers           enable row level security;
alter table public.resources        enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid() and role = 'super_admin');
$$;

-- leads: the public site may only INSERT a new lead. Only admins read or change them.
drop policy if exists "public can submit leads" on public.leads;
create policy "public can submit leads" on public.leads
  for insert to anon, authenticated
  with check (status = 'new' and note is null);

drop policy if exists "admins read leads" on public.leads;
create policy "admins read leads" on public.leads
  for select to authenticated using (public.is_admin());

drop policy if exists "admins update leads" on public.leads;
create policy "admins update leads" on public.leads
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins delete leads" on public.leads;
create policy "admins delete leads" on public.leads
  for delete to authenticated using (public.is_admin());

-- site_content: everyone reads (the site needs it). Only admins write.
drop policy if exists "public read content" on public.site_content;
create policy "public read content" on public.site_content
  for select to anon, authenticated using (true);

drop policy if exists "admins insert content" on public.site_content;
create policy "admins insert content" on public.site_content
  for insert to authenticated with check (public.is_admin());

drop policy if exists "admins update content" on public.site_content;
create policy "admins update content" on public.site_content
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins delete content" on public.site_content;
create policy "admins delete content" on public.site_content
  for delete to authenticated using (public.is_admin());

-- admins: a signed-in user sees only their own row. Rows are added in the SQL editor only.
drop policy if exists "read own admin row" on public.admins;
create policy "read own admin row" on public.admins
  for select to authenticated using (user_id = auth.uid());

-- projects and tasks: admins only.
drop policy if exists "admins manage projects" on public.projects;
create policy "admins manage projects" on public.projects
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins manage tasks" on public.tasks;
create policy "admins manage tasks" on public.tasks
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- analytics: the public site may only INSERT events. Only admins read or delete them.
drop policy if exists "public can record events" on public.analytics_events;
create policy "public can record events" on public.analytics_events
  for insert to anon, authenticated with check (true);

drop policy if exists "admins read events" on public.analytics_events;
create policy "admins read events" on public.analytics_events
  for select to authenticated using (public.is_admin());

drop policy if exists "admins delete events" on public.analytics_events;
create policy "admins delete events" on public.analytics_events
  for delete to authenticated using (public.is_admin());

-- activity log: super admin can read. Rows are written only by the trigger function below.
drop policy if exists "admins read activity" on public.activity_log;
drop policy if exists "super admin reads activity" on public.activity_log;
create policy "super admin reads activity" on public.activity_log
  for select to authenticated using (public.is_super_admin());

-- categories and checklists: any admin.
drop policy if exists "admins manage categories" on public.categories;
create policy "admins manage categories" on public.categories
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins manage checklists" on public.task_checklist_items;
create policy "admins manage checklists" on public.task_checklist_items
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- comments: any admin can read and write. You can delete your own; the super admin can delete any.
drop policy if exists "admins read comments" on public.task_comments;
create policy "admins read comments" on public.task_comments
  for select to authenticated using (public.is_admin());

drop policy if exists "admins add comments" on public.task_comments;
create policy "admins add comments" on public.task_comments
  for insert to authenticated with check (public.is_admin() and author_id = auth.uid());

drop policy if exists "delete own comments" on public.task_comments;
create policy "delete own comments" on public.task_comments
  for delete to authenticated using (public.is_admin() and (author_id = auth.uid() or public.is_super_admin()));

-- time log: you can see and change only your own entries.
drop policy if exists "super admin manages time" on public.time_entries;
drop policy if exists "admins manage time" on public.time_entries;
drop policy if exists "own time entries" on public.time_entries;
create policy "own time entries" on public.time_entries
  for all to authenticated
  using (public.is_admin() and user_id = auth.uid())
  with check (public.is_admin() and user_id = auth.uid());

-- timers: you can see and change only your own running timer.
drop policy if exists "own timer" on public.timers;
create policy "own timer" on public.timers
  for all to authenticated
  using (public.is_admin() and user_id = auth.uid())
  with check (public.is_admin() and user_id = auth.uid());

-- Total minutes tracked on tasks by everyone. Totals only: other people's entries stay private.
create or replace function public.task_time(task_ids uuid[])
returns table (task_id uuid, minutes bigint)
language sql
stable
security definer
set search_path = public
as $$
  select t.task_id, sum(t.minutes)::bigint
  from public.time_entries t
  where t.task_id = any(task_ids) and public.is_admin()
  group by t.task_id;
$$;
revoke all on function public.task_time(uuid[]) from public, anon;
grant execute on function public.task_time(uuid[]) to authenticated;

-- resources: the public reads published ones; any admin reads everything and manages them.
drop policy if exists "public read published resources" on public.resources;
create policy "public read published resources" on public.resources
  for select to anon, authenticated using (status = 'published' and published_at <= now());

drop policy if exists "admins manage resources" on public.resources;
create policy "admins manage resources" on public.resources
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- blog: the public reads published posts; any admin reads everything and manages posts.
drop policy if exists "public read published posts" on public.blog_posts;
create policy "public read published posts" on public.blog_posts
  for select to anon, authenticated using (status = 'published' and published_at <= now());

drop policy if exists "admins read all posts" on public.blog_posts;
create policy "admins read all posts" on public.blog_posts
  for select to authenticated using (public.is_admin());

drop policy if exists "admins insert posts" on public.blog_posts;
create policy "admins insert posts" on public.blog_posts
  for insert to authenticated with check (public.is_admin());

drop policy if exists "admins update posts" on public.blog_posts;
create policy "admins update posts" on public.blog_posts
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins delete posts" on public.blog_posts;
create policy "admins delete posts" on public.blog_posts
  for delete to authenticated using (public.is_admin());

-- blog images in storage: anyone can read, only admins can upload, replace or delete.
drop policy if exists "public read blog images" on storage.objects;
create policy "public read blog images" on storage.objects
  for select to anon, authenticated using (bucket_id = 'blog-images');

drop policy if exists "admins upload blog images" on storage.objects;
create policy "admins upload blog images" on storage.objects
  for insert to authenticated with check (bucket_id = 'blog-images' and public.is_admin());

drop policy if exists "admins update blog images" on storage.objects;
create policy "admins update blog images" on storage.objects
  for update to authenticated using (bucket_id = 'blog-images' and public.is_admin());

drop policy if exists "admins delete blog images" on storage.objects;
create policy "admins delete blog images" on storage.objects
  for delete to authenticated using (bucket_id = 'blog-images' and public.is_admin());

-- The people a task can be assigned to. Any admin may list the team (not just the super admin).
create or replace function public.list_team()
returns table (user_id uuid, email text, full_name text, role text)
language sql
stable
security definer
set search_path = public
as $$
  select a.user_id, u.email::text, coalesce(u.raw_user_meta_data ->> 'full_name', ''), a.role
  from public.admins a
  join auth.users u on u.id = a.user_id
  where public.is_admin()
  order by u.email;
$$;
revoke all on function public.list_team() from public, anon;
grant execute on function public.list_team() to authenticated;

-- ============================================================
-- Activity log triggers: record who created, moved, edited or deleted what.
-- ============================================================
create or replace function public.log_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  who text := coalesce(auth.jwt() ->> 'email', 'website visitor');
  ent text := tg_argv[0];
  act text;
  msg text;
  tname text;
begin
  if ent = 'project' then
    if tg_op = 'INSERT' then act := 'created'; msg := 'Created project "' || new.name || '"';
    elsif tg_op = 'UPDATE' then act := 'updated'; msg := 'Updated project "' || new.name || '"';
    else act := 'deleted'; msg := 'Deleted project "' || old.name || '"'; end if;
  elsif ent = 'task' then
    if tg_op = 'INSERT' then act := 'created'; msg := 'Created task "' || new.title || '"';
    elsif tg_op = 'UPDATE' then
      if old.status is distinct from new.status then
        act := 'moved';
        msg := 'Moved task "' || new.title || '" from ' || replace(old.status, '_', ' ') || ' to ' || replace(new.status, '_', ' ');
      elsif old.assignee_email is distinct from new.assignee_email then
        act := 'assigned';
        msg := case when new.assignee_email is null then 'Unassigned task "' || new.title || '"'
                    else 'Assigned task "' || new.title || '" to ' || new.assignee_email end;
      else act := 'updated'; msg := 'Updated task "' || new.title || '"'; end if;
    else act := 'deleted'; msg := 'Deleted task "' || old.title || '"'; end if;
  elsif ent = 'comment' then
    select title into tname from public.tasks where id = new.task_id;
    act := 'commented'; ent := 'task';
    msg := 'Commented on task "' || coalesce(tname, 'deleted task') || '"';
  elsif ent = 'enquiry' then
    if tg_op = 'INSERT' then act := 'created'; msg := 'New enquiry from ' || new.name;
    elsif tg_op = 'UPDATE' then
      if old.status is distinct from new.status then act := 'updated'; msg := 'Marked enquiry from ' || new.name || ' as ' || new.status;
      elsif old.note is distinct from new.note then act := 'updated'; msg := 'Edited the note on the enquiry from ' || new.name;
      else return null; end if;
    else act := 'deleted'; msg := 'Deleted enquiry from ' || old.name; end if;
  elsif ent = 'resource' then
    if tg_op = 'INSERT' then
      act := 'created';
      msg := 'Created resource "' || new.title || '"' || case when new.status = 'published' then ' (published)' else '' end;
    elsif tg_op = 'UPDATE' then
      act := 'updated';
      if old.status is distinct from new.status then
        msg := case when new.status = 'published' then 'Published resource "' else 'Unpublished resource "' end || new.title || '"';
      else
        msg := 'Edited resource "' || new.title || '"';
      end if;
    else act := 'deleted'; msg := 'Deleted resource "' || old.title || '"'; end if;
  elsif ent = 'blog' then
    if tg_op = 'INSERT' then
      act := 'created';
      msg := 'Created blog post "' || new.title || '"' || case when new.status = 'published' then ' (published)' else '' end;
    elsif tg_op = 'UPDATE' then
      act := 'updated';
      if old.status is distinct from new.status then
        msg := case when new.status = 'published' then 'Published blog post "' else 'Unpublished blog post "' end || new.title || '"';
      else
        msg := 'Edited blog post "' || new.title || '"';
      end if;
    else act := 'deleted'; msg := 'Deleted blog post "' || old.title || '"'; end if;
  elsif ent = 'content' then
    if tg_op = 'DELETE' then act := 'deleted'; msg := 'Reset site content "' || old.key || '" to the default';
    else act := 'updated'; msg := 'Edited site content "' || new.key || '"'; end if;
  else
    return null;
  end if;
  insert into public.activity_log (actor_email, action, entity, summary) values (who, act, ent, msg);
  return null;
end;
$$;

drop trigger if exists log_projects on public.projects;
create trigger log_projects after insert or update or delete on public.projects
  for each row execute function public.log_activity('project');

drop trigger if exists log_tasks on public.tasks;
create trigger log_tasks after insert or update or delete on public.tasks
  for each row execute function public.log_activity('task');

drop trigger if exists log_comments on public.task_comments;
create trigger log_comments after insert on public.task_comments
  for each row execute function public.log_activity('comment');

drop trigger if exists log_resources on public.resources;
create trigger log_resources after insert or update or delete on public.resources
  for each row execute function public.log_activity('resource');

drop trigger if exists log_blog on public.blog_posts;
create trigger log_blog after insert or update or delete on public.blog_posts
  for each row execute function public.log_activity('blog');

drop trigger if exists log_leads on public.leads;
create trigger log_leads after insert or update or delete on public.leads
  for each row execute function public.log_activity('enquiry');

drop trigger if exists log_content on public.site_content;
create trigger log_content after insert or update or delete on public.site_content
  for each row execute function public.log_activity('content');

-- ============================================================
-- User management (super admin only). These run with elevated rights but check
-- is_super_admin() first, so nobody else can use them.
-- ============================================================
create or replace function public.list_users()
returns table (user_id uuid, email text, full_name text, role text, created_at timestamptz, last_sign_in_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select u.id,
         u.email::text,
         coalesce(u.raw_user_meta_data ->> 'full_name', ''),
         coalesce(a.role, 'none'),
         u.created_at,
         u.last_sign_in_at
  from auth.users u
  left join public.admins a on a.user_id = u.id
  where public.is_super_admin()
  order by u.created_at;
$$;

create or replace function public.set_user_role(target uuid, new_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_email text;
begin
  if not public.is_super_admin() then
    raise exception 'Only the super admin can change access';
  end if;
  if new_role not in ('admin', 'none') then
    raise exception 'Invalid role';
  end if;
  if exists (select 1 from public.admins where user_id = target and role = 'super_admin') then
    raise exception 'The super admin cannot be changed here';
  end if;
  select email into target_email from auth.users where id = target;
  if target_email is null then
    raise exception 'User not found';
  end if;
  if new_role = 'none' then
    delete from public.admins where user_id = target;
  else
    insert into public.admins (user_id, role) values (target, 'admin')
    on conflict (user_id) do update set role = 'admin';
  end if;
  insert into public.activity_log (actor_email, action, entity, summary)
  values (auth.jwt() ->> 'email', 'updated', 'user',
          case when new_role = 'admin' then 'Gave admin access to ' else 'Removed admin access from ' end || target_email);
end;
$$;

revoke all on function public.list_users() from public, anon;
revoke all on function public.set_user_role(uuid, text) from public, anon;
grant execute on function public.list_users() to authenticated;
grant execute on function public.set_user_role(uuid, text) to authenticated;

-- ---------------------------------------------------------------
-- Set up who can sign in to /admin (the people must already exist under
-- Authentication > Users). Replace the emails and run this separately:
--
-- insert into public.admins (user_id, role)
-- select id, case when email = 'SUPER_ADMIN_EMAIL' then 'super_admin' else 'admin' end
-- from auth.users
-- where email in ('SUPER_ADMIN_EMAIL', 'ADMIN_EMAIL_1', 'ADMIN_EMAIL_2')
-- on conflict (user_id) do update set role = excluded.role;
-- ---------------------------------------------------------------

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

-- More than one person per task. assignee_id / assignee_email keep holding the first one. Safe to run more than once.
alter table public.tasks add column if not exists assignee_ids uuid[] not null default '{}';
update public.tasks set assignee_ids = array[assignee_id] where assignee_id is not null and assignee_ids = '{}';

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

-- Team documents (text and tables), admins only. Safe to run more than once.
create table if not exists public.docs (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  title            text not null default 'Untitled' check (char_length(title) between 1 and 200),
  blocks           jsonb not null default '[]' check (pg_column_size(blocks) <= 1000000),
  tags             text[] not null default '{}',
  is_private       boolean not null default false,
  archived_at      timestamptz,
  owner_id         uuid not null default auth.uid(),
  created_by_email text default (auth.jwt() ->> 'email')
);

create or replace function public.docs_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.owner_id is distinct from old.owner_id then raise exception 'The owner of a document cannot be changed'; end if;
  if new.is_private is distinct from old.is_private and old.owner_id is distinct from auth.uid() then
    raise exception 'Only the owner can change who sees this document';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists docs_guard on public.docs;
create trigger docs_guard before update on public.docs
  for each row execute function public.docs_guard();

grant select, insert, update, delete on public.docs to authenticated;
alter table public.docs enable row level security;

drop policy if exists "admins read docs" on public.docs;
create policy "admins read docs" on public.docs
  for select to authenticated using (public.is_admin() and (not is_private or owner_id = auth.uid()));
drop policy if exists "admins add docs" on public.docs;
create policy "admins add docs" on public.docs
  for insert to authenticated with check (public.is_admin() and owner_id = auth.uid());
drop policy if exists "admins edit docs" on public.docs;
create policy "admins edit docs" on public.docs
  for update to authenticated
  using (public.is_admin() and (not is_private or owner_id = auth.uid()))
  with check (public.is_admin() and (not is_private or owner_id = auth.uid()));
drop policy if exists "delete own docs" on public.docs;
create policy "delete own docs" on public.docs
  for delete to authenticated using (public.is_admin() and (owner_id = auth.uid() or (public.is_super_admin() and not is_private)));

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

-- Allows project descriptions up to 20,000 characters. Safe to run more than once.
alter table public.projects drop constraint if exists projects_description_check;
alter table public.projects add constraint projects_description_check check (char_length(description) <= 20000);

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

notify pgrst, 'reload schema';

-- Lets a time entry say which project it was for. Safe to run more than once.
alter table public.time_entries add column if not exists project_id uuid references public.projects (id) on delete set null;
create index if not exists time_entries_project_idx on public.time_entries (project_id);
notify pgrst, 'reload schema';

-- SEO page: one row per Google Search Console property the site's Google account can see.
-- Written by the server only; every admin can read it. Safe to run more than once.
create table if not exists public.seo_sites (
  site_url   text primary key check (char_length(site_url) <= 300),
  permission text,
  days       jsonb not null default '[]'::jsonb,
  fetched_at timestamptz not null default now()
);
revoke all on public.seo_sites from anon, authenticated;
grant select on public.seo_sites to authenticated;
grant all on public.seo_sites to service_role;
alter table public.seo_sites enable row level security;
drop policy if exists "admins read seo sites" on public.seo_sites;
create policy "admins read seo sites" on public.seo_sites for select to authenticated using (public.is_admin());
notify pgrst, 'reload schema';

-- Google Analytics (GA4) properties for the SEO page. Written by the server only; admins can read. Safe to rerun.
create table if not exists public.seo_analytics (
  property_id text primary key check (char_length(property_id) <= 40),
  name        text not null,
  account     text,
  days        jsonb not null default '[]'::jsonb,
  fetched_at  timestamptz not null default now()
);
revoke all on public.seo_analytics from anon, authenticated;
grant select on public.seo_analytics to authenticated;
grant all on public.seo_analytics to service_role;
alter table public.seo_analytics enable row level security;
drop policy if exists "admins read seo analytics" on public.seo_analytics;
create policy "admins read seo analytics" on public.seo_analytics for select to authenticated using (public.is_admin());
notify pgrst, 'reload schema';
