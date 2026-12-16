-- For the Donna agent API (/api/agent), which uses the server key. Safe to run more than once. Run it again after
-- updates to the API.

-- What the API may touch. It never deletes, and it never returns anyone's chats.
grant select, insert, update on public.projects, public.tasks, public.task_checklist_items, public.task_comments, public.brain_notes to service_role;
grant select on public.admins, public.docs, public.meeting_notes, public.task_files, public.donna_chats to service_role;
grant execute on function public.donna_search(text, text, int) to service_role;

-- Changes made by an agent show its name in the activity log and notifications, not "website visitor".
create or replace function public.label_agent_actor()
returns trigger language plpgsql as $$
declare
  agent text := nullif(current_setting('request.headers', true), '')::json ->> 'x-donna-agent';
  who text := nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role';
begin
  if agent is not null and who = 'service_role' then new.actor_email := agent || '@api'; end if;
  return new;
end;
$$;
drop trigger if exists label_agent_activity on public.activity_log;
create trigger label_agent_activity before insert on public.activity_log for each row execute function public.label_agent_actor();
drop trigger if exists label_agent_notification on public.notifications;
create trigger label_agent_notification before insert on public.notifications for each row execute function public.label_agent_actor();

notify pgrst, 'reload schema';
