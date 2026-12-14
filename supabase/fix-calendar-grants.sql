grant all on public.calendar_links to service_role;
grant all on public.calendar_events to service_role;
notify pgrst, 'reload schema';
