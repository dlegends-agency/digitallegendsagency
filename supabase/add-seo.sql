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
