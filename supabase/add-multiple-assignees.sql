-- More than one person per task. assignee_id / assignee_email keep holding the first one. Safe to run more than once.
alter table public.tasks add column if not exists assignee_ids uuid[] not null default '{}';
update public.tasks set assignee_ids = array[assignee_id] where assignee_id is not null and assignee_ids = '{}';
