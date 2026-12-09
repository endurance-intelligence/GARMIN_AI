-- Morning-only Intervals wellness completion. No external API or credential
-- access here; the existing authenticated worker and merge remain unchanged.
-- Keep existing next_allowed_at (including any provider backoff) untouched.
create or replace function public.garmin_intervals_morning_complete(p_at timestamptz)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(
  select 1 from public.garmin_daily_metrics m
  where m.metric_date=(p_at at time zone 'Europe/Berlin')::date
   and m.hrv_ms between 1 and 500
   and m.resting_heart_rate between 20 and 220
   and m.sleep_seconds between 1 and 86400
   and case when jsonb_typeof(m.raw_metrics#>'{recovery_sleep_v1,score}')='number'
      then (m.raw_metrics#>>'{recovery_sleep_v1,score}')::numeric between 0 and 100
      else false end
 ) and exists(
  select 1 from public.garmin_sync_runs r
  where r.source='intervals-health' and r.result='success'
    and r.finished_at>=((p_at at time zone 'Europe/Berlin')::date::timestamp at time zone 'Europe/Berlin')
    and r.finished_at<=p_at
 );
$$;
revoke all on function public.garmin_intervals_morning_complete(timestamptz) from public,anon,authenticated;
grant execute on function public.garmin_intervals_morning_complete(timestamptz) to service_role;

-- Local wall clock, including daylight-saving changes. SQL checks are cheap;
-- complete days must not dispatch the Edge Function or reach Intervals.
create or replace function public.garmin_intervals_health_due(p_at timestamptz)
returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce((p_at at time zone 'Europe/Berlin')::time>=time '04:30'
     and (p_at at time zone 'Europe/Berlin')::time<time '21:00'
     and exists(select 1 from public.garmin_intervals_health_gate where id and next_allowed_at<=p_at)
     and not public.garmin_intervals_morning_complete(p_at),false);
$$;
revoke all on function public.garmin_intervals_health_due(timestamptz) from public,anon,authenticated;
grant execute on function public.garmin_intervals_health_due(timestamptz) to service_role;

-- Ordinary retry every 15 scheduled minutes; 14-minute atomic lease allows
-- small dispatch jitter. Existing 429/5xx Retry-After (>=1h) is unchanged.
-- Recheck inside the authorized worker to suppress stale/duplicate dispatches.
create or replace function public.garmin_intervals_health_claim()
returns boolean language sql security invoker set search_path='' as $$
 with claimed as (
  update public.garmin_intervals_health_gate set next_allowed_at=clock_timestamp()+interval '14 minutes'
  where id and next_allowed_at<=clock_timestamp()
    and public.garmin_intervals_health_due(clock_timestamp()) returning id
 ) select exists(select 1 from claimed);
$$;
revoke all on function public.garmin_intervals_health_claim() from public,anon,authenticated;
grant execute on function public.garmin_intervals_health_claim() to service_role;
