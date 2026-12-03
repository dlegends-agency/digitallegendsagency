-- Asks the site to prepare everyone's report every day at 8:00 AM Philippine time (00:00 UTC).
-- Replace PASTE_YOUR_SECRET_HERE with the same value as CRON_SECRET in Cloudflare, then run.
-- Do not commit the real value to GitHub. Running this again replaces the schedule.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('donna-morning-brief', '0 0 * * *', $job$
  select net.http_post(
    url := 'https://digitallegendsagency.com/api/brief',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron-secret', 'PASTE_YOUR_SECRET_HERE'),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
$job$);

-- To check later:   select * from cron.job_run_details order by start_time desc limit 5;
--                   select status_code, content from net._http_response order by created desc limit 5;
-- To stop:          select cron.unschedule('donna-morning-brief');
