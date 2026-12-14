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
