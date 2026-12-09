-- Replace the same existing job in place; keep the private dispatcher,
-- original project-specific URL/Vault binding and backoff intact.
-- pg_cron is UTC: broad UTC coverage + Berlin wall-clock predicate handles DST.
-- Primary __MINUTES__=0,15,30,45; secondary=5,20,35,50.
-- Only local DB checks repeat; no Edge invocation once four morning values
-- and a successful same-day Intervals import are present.
select cron.schedule('garmin-ai-intervals-health-hourly','__MINUTES__ 2-20 * * *',
 'select case when public.garmin_intervals_health_due(clock_timestamp()) then garmin_private.dispatch_intervals_health_sync() else null end;');
