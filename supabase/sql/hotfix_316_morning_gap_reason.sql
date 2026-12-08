-- User-reported reason, not a sensor observation. Each project has one verified owner.
-- No measurement writes and no provider access. Only the authenticated owner Edge action writes.
create table if not exists public.garmin_health_gap_reports(
 user_id uuid not null,
 metric_date date not null,
 reason text not null check(reason in ('not_worn','sync_pending','other')),
 reported_at timestamptz not null default now(),
 primary key(user_id,metric_date)
);
alter table public.garmin_health_gap_reports enable row level security;
revoke all on public.garmin_health_gap_reports from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.garmin_health_gap_reports to service_role;

-- The scheduler is project-scoped (one confirmed athlete), not browser-user scoped.
-- Fail conservative if multiple owners ever have reports for the same date.
create or replace function public.garmin_night_not_recorded(p_at timestamptz)
returns boolean language sql stable security invoker set search_path='' as $$
 select count(*)=1 and coalesce(bool_and(reason='not_worn' and reported_at<=p_at),false)
 from public.garmin_health_gap_reports
 where metric_date=(p_at at time zone 'Europe/Berlin')::date;
$$;
-- Keep morning_complete strictly measured. Settlement is only a scheduling decision.
-- A current measured resting pulse AND successful extended Intervals import still required.
create or replace function public.garmin_intervals_morning_settled(p_at timestamptz)
returns boolean language sql stable security invoker set search_path='' as $$
 select public.garmin_intervals_morning_complete(p_at) or (
  public.garmin_night_not_recorded(p_at)
  and exists(select 1 from public.garmin_daily_metrics m
   where m.metric_date=(p_at at time zone 'Europe/Berlin')::date
     and m.resting_heart_rate between 20 and 220)
  and exists(select 1 from public.garmin_sync_runs r
   where r.source='intervals-health' and r.result='success'
     and r.message like 'wellness-read; extended-v1;%'
     and r.finished_at>=((p_at at time zone 'Europe/Berlin')::date::timestamp at time zone 'Europe/Berlin')
     and r.finished_at<=p_at)
 );
$$;
revoke all on function public.garmin_night_not_recorded(timestamptz),public.garmin_intervals_morning_settled(timestamptz) from public,anon,authenticated;
grant execute on function public.garmin_night_not_recorded(timestamptz),public.garmin_intervals_morning_settled(timestamptz) to service_role;

create or replace function public.garmin_intervals_health_due(p_at timestamptz)
returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce((p_at at time zone 'Europe/Berlin')::time>=time '04:30'
     and (p_at at time zone 'Europe/Berlin')::time<time '21:00'
     and exists(select 1 from public.garmin_intervals_health_gate where id and next_allowed_at<=p_at)
     and (not public.garmin_intervals_morning_settled(p_at)
       or exists(select 1 from public.garmin_intervals_body_battery_setup where id and requested_at is not null and attempted_request_at is distinct from requested_at)),false);
$$;
revoke all on function public.garmin_intervals_health_due(timestamptz) from public,anon,authenticated;
grant execute on function public.garmin_intervals_health_due(timestamptz) to service_role;


create or replace function public.garmin_special_health_missing(p_at timestamptz)
returns text[] language sql stable security invoker set search_path='' as $$
 select array_remove(array[
  case when (not public.garmin_night_not_recorded(p_at) or exists(select 1 from public.garmin_daily_metrics where metric_date=(p_at at time zone 'Europe/Berlin')::date and (sleep_seconds between 1 and 86400 or jsonb_typeof(raw_metrics#>'{recovery_sleep_v1,score}')='number'))) and not exists(select 1 from public.garmin_daily_metrics where metric_date=(p_at at time zone 'Europe/Berlin')::date and
    jsonb_typeof(raw_metrics#>'{recovery_sleep_v1,deepSeconds}')='number' and
    jsonb_typeof(raw_metrics#>'{recovery_sleep_v1,lightSeconds}')='number' and
    jsonb_typeof(raw_metrics#>'{recovery_sleep_v1,remSeconds}')='number' and
    jsonb_typeof(raw_metrics#>'{recovery_sleep_v1,awakeSeconds}')='number') then 'sleep' end,
  case when not exists(select 1 from public.garmin_daily_metrics where metric_date=(p_at at time zone 'Europe/Berlin')::date-1 and stress_avg is not null) then 'stress' end,
  case when not exists(select 1 from public.garmin_daily_metrics where metric_date=(p_at at time zone 'Europe/Berlin')::date-1 and body_battery_max is not null) then 'battery' end
 ]::text[],null);
$$;
create or replace function public.garmin_special_health_due(p_at timestamptz)
returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce((p_at at time zone 'Europe/Berlin')::time>=time '05:00'
   and (p_at at time zone 'Europe/Berlin')::time<time '21:00'
   and exists(select 1 from public.garmin_health_source_policy where id and intervals_only_from is not null and garmin_special_enabled)
   and public.garmin_intervals_morning_settled(p_at)
   and exists(select 1 from public.garmin_special_health_gate where id and last_attempt_day is distinct from (p_at at time zone 'Europe/Berlin')::date)
   and cardinality(public.garmin_special_health_missing(p_at))>0
   and exists(select 1 from public.garmin_personal_api_state where generation is not null and expires_at>p_at+interval '5 minutes' and (blocked_until is null or blocked_until<=p_at)),false);
$$;
revoke all on function public.garmin_special_health_missing(timestamptz),public.garmin_special_health_due(timestamptz) from public,anon,authenticated;
grant execute on function public.garmin_special_health_missing(timestamptz),public.garmin_special_health_due(timestamptz) to service_role;
