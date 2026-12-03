-- Allows project descriptions up to 20,000 characters. Safe to run more than once.
alter table public.projects drop constraint if exists projects_description_check;
alter table public.projects add constraint projects_description_check check (char_length(description) <= 20000);
