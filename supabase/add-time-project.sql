-- Lets a time entry say which project it was for. Safe to run more than once.
alter table public.time_entries add column if not exists project_id uuid references public.projects (id) on delete set null;
create index if not exists time_entries_project_idx on public.time_entries (project_id);
notify pgrst, 'reload schema';
