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
