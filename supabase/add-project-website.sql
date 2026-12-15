-- Links a project to its website so the SEO page can show that project's Search Console report.
-- Safe to run more than once.
alter table public.projects add column if not exists website text check (website is null or char_length(website) <= 300);
notify pgrst, 'reload schema';
