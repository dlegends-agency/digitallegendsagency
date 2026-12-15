-- Lets the Donna agent API (which uses the server key) run Donna's memory search. Safe to run more than once.
grant execute on function public.donna_search(text, text, int) to service_role;
notify pgrst, 'reload schema';
