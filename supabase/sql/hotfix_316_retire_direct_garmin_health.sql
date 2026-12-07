-- Activate only after exact extended writer/reader bundles and tests are
-- verified in both isolated projects. Reversible: preserve job IDs, schedules,
-- history, existing data, activity imports and workout transfers.
do $$
begin
 if (select count(*) from cron.job where jobname in ('garmin-ai-health-daily','garmin-ai-health-missing-night-retry') and username=current_user)<>2 then
  raise exception 'expected exactly two owned Garmin health jobs';
 end if;
 if not exists(select 1 from public.garmin_health_source_policy where id and cardinality(intervals_preferred_fields)=4) then
  raise exception 'existing wellness policy incomplete';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('garmin-health-source-v1',0));
 update public.garmin_health_source_policy set intervals_only_from=coalesce(intervals_only_from,(now() at time zone 'Europe/Berlin')::date) where id;
 perform cron.alter_job(jobid,active:=false) from cron.job
 where jobname in ('garmin-ai-health-daily','garmin-ai-health-missing-night-retry') and username=current_user;
end;
$$;
