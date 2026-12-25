-- Run once in the Supabase SQL editor, after replacing the two values. Never commit the real secret key.
create extension if not exists pg_cron; create extension if not exists pg_net;
select vault.create_secret('https://YOUR-PROJECT.supabase.co', 'project_url');
select vault.create_secret('sb_secret_REPLACE_ME', 'secret_key');
-- Sunday 7:00 pm India time (13:30 UTC)
select cron.schedule('weekly-drafts', '30 13 * * 0', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/weekly-drafts',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'secret_key')),
    body := '{}'::jsonb, timeout_milliseconds := 150000) $$);
-- Food tips, every evening at 9:00 pm India time (15:30 UTC). Already ran the lines above before? Run only this part.
select cron.schedule('meal-drafts', '30 15 * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/meal-drafts',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'secret_key')),
    body := '{}'::jsonb, timeout_milliseconds := 150000) $$);
