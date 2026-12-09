-- Separate Intervals wellness scheduler; render __PROJECT_URL__ and
-- __MINUTE__ separately for each isolated project, never reuse the other
-- project's Vault values. Apply only after reviewed Edge deployment.
-- Use the existing private cron token, never expose it in the command/log.
create or replace function garmin_private.dispatch_intervals_health_sync()
returns bigint language plpgsql security definer set search_path='' as $$
declare token_value text; request_id bigint;
begin
 select decrypted_secret into token_value from vault.decrypted_secrets where name='garmin_ai_cron_token';
 if token_value is null or length(token_value)<>64 then raise exception 'scheduler token missing'; end if;
 select net.http_post(url:='__PROJECT_URL__/functions/v1/sync-intervals-health',
  headers:=jsonb_build_object('Content-Type','application/json','x-garmin-sync-secret',token_value),
  body:='{}'::jsonb,timeout_milliseconds:=45000) into request_id;
 return request_id;
end;
$$;
revoke all on function garmin_private.dispatch_intervals_health_sync() from public,anon,authenticated;
-- Independent of Garmin API token/lease. Failed 429 is not retried until the
-- worker's own source-specific next-attempt gate expires.
select cron.schedule('garmin-ai-intervals-health-hourly','__MINUTE__ 5-21 * * *',
 'select garmin_private.dispatch_intervals_health_sync();');
