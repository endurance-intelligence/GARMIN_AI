-- Preserve the two retired original jobs; use a distinct conditional job.
-- Project-local dispatch expression inserted only after verified deployment.
select cron.schedule('garmin-ai-special-health','__MINUTES__ 3-20 * * *',
 'select case when public.garmin_special_health_due(clock_timestamp()) then __DISPATCH__ else null end;');
