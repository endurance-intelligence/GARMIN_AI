-- #316 follow-up: compare real same-date measurements before activating
-- the per-field Intervals preference. No public/user API and no test data.
-- Initial policy is conservative; enable only reviewed fields after evidence.
create table if not exists public.garmin_health_source_policy (
 id boolean primary key default true check(id),
 effective_from date not null,
 intervals_preferred_fields text[] not null default '{}'::text[],
 check(intervals_preferred_fields <@ array['hrv_ms','resting_heart_rate','sleep_seconds','sleep_score']::text[])
);
alter table public.garmin_health_source_policy enable row level security;
revoke all on public.garmin_health_source_policy from public,anon,authenticated,service_role;
grant select on public.garmin_health_source_policy to service_role;
insert into public.garmin_health_source_policy(id,effective_from)
values(true,(now() at time zone 'Europe/Berlin')::date) on conflict(id) do nothing;

-- Private evidence, not a second health time series: a boolean comparison
-- per day and field only, no duplicate numeric measurement, API payload or key.
create table if not exists public.garmin_health_source_comparisons (
 metric_date date not null,
 field text not null check(field in ('hrv_ms','resting_heart_rate','sleep_seconds','sleep_score')),
 within_rounding boolean not null,
 checked_at timestamptz not null,
 primary key(metric_date,field)
);
alter table public.garmin_health_source_comparisons enable row level security;
revoke all on public.garmin_health_source_comparisons from public,anon,authenticated,service_role;
grant select,insert,update on public.garmin_health_source_comparisons to service_role;

-- Replace the same atomic ingestion RPC; worker interface remains unchanged.
create or replace function public.garmin_merge_health_sources(p_source text,p_days jsonb,p_observed_at timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 item jsonb; k text; v numeric; lower_bound numeric; upper_bound numeric;
 d date; old_row public.garmin_daily_metrics%rowtype;
 fields jsonb; raw jsonb; sources jsonb; details jsonb; incoming_details jsonb;
 accepted boolean; changed_days integer:=0; today_count integer:=0;
 today date:=(now() at time zone 'Europe/Berlin')::date;
 meta jsonb; score_old jsonb; score_meta jsonb; existing_source text;
 preferred_since date; preferred_fields text[];
begin
 if p_source not in ('garmin','intervals') or p_source is null or p_observed_at is null
 or p_observed_at>now()+interval '1 minute' or p_observed_at<now()-interval '15 minutes'
 or jsonb_typeof(p_days) is distinct from 'array' or jsonb_array_length(p_days)>16 then
  raise exception 'invalid health observation';
 end if;
 -- All ingestion workers use the same transaction lock. Row-level upsert
 -- plus sorted dates prevents lost fields even when two providers arrive at once.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('garmin-health-source-v1',0));
 select effective_from,intervals_preferred_fields into strict preferred_since,preferred_fields from public.garmin_health_source_policy where id;
 for item in select value from jsonb_array_elements(p_days) order by value->>'metric_date' loop
  if jsonb_typeof(item) is distinct from 'object' or coalesce(item->>'metric_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid health date'; end if;
  d:=(item->>'metric_date')::date;
  if d<today-16 or d>today then raise exception 'health date outside ingestion window'; end if;
  if (select count(*) from jsonb_array_elements(p_days) as t(x) where x->>'metric_date'=item->>'metric_date')<>1 then raise exception 'duplicate health day'; end if;
  select * into old_row from public.garmin_daily_metrics where metric_date=d for update;
  fields:=jsonb_build_object('hrv_ms',old_row.hrv_ms,'resting_heart_rate',old_row.resting_heart_rate,'sleep_seconds',old_row.sleep_seconds,'stress_avg',old_row.stress_avg,'body_battery_max',old_row.body_battery_max);
  raw:=coalesce(old_row.raw_metrics,'{}'::jsonb);
  if jsonb_typeof(raw) is distinct from 'object' then raw:='{}'::jsonb; end if;
  sources:=case when jsonb_typeof(raw->'health_sources_v1')='object' then raw->'health_sources_v1' else '{}'::jsonb end;
  details:=case when jsonb_typeof(raw->'recovery_sleep_v1')='object' then raw->'recovery_sleep_v1' else '{}'::jsonb end;
  meta:=jsonb_build_object('source',p_source,'measurementDate',d::text,'importedAt',p_observed_at);
  accepted:=false;
  foreach k in array array['hrv_ms','resting_heart_rate','sleep_seconds','stress_avg','body_battery_max'] loop
   if jsonb_typeof(item->k) is distinct from 'number' then continue; end if;
   if p_source='intervals' and k in ('stress_avg','body_battery_max') then raise exception 'non-equivalent source metric'; end if;
   lower_bound:=case k when 'hrv_ms' then 1 when 'resting_heart_rate' then 20 when 'sleep_seconds' then 1 else 0 end;
   upper_bound:=case k when 'hrv_ms' then 500 when 'resting_heart_rate' then 220 when 'sleep_seconds' then 86400 else 100 end;
   v:=(item->>k)::numeric;
   if v<lower_bound or v>upper_bound then raise exception 'invalid health measurement'; end if;
   existing_source:=sources->k->>'source';
   if existing_source=p_source and (sources->k->>'importedAt')::timestamptz>p_observed_at then continue; end if;
   -- Compare only a numeric, same-day observation from the other provider.
   -- The pre-provenance archive was populated by the original Garmin writer.
   if k in ('hrv_ms','resting_heart_rate','sleep_seconds') and jsonb_typeof(fields->k)='number'
      and coalesce(existing_source,'garmin') in ('garmin','intervals')
      and coalesce(existing_source,'garmin')<>p_source then
    insert into public.garmin_health_source_comparisons(metric_date,field,within_rounding,checked_at)
    values(d,k,abs((fields->>k)::numeric-v)<=case when k='sleep_seconds' then 60 else 1 end,p_observed_at)
    on conflict(metric_date,field) do update set within_rounding=excluded.within_rounding,checked_at=excluded.checked_at
     where garmin_health_source_comparisons.checked_at<=excluded.checked_at;
   end if;
   if fields->>k is not null then
    if k=any(preferred_fields) then
     -- Do not switch historical non-null observations across providers.
     if d<preferred_since and coalesce(existing_source,'garmin')<>p_source then continue; end if;
     -- On/after cutover Intervals wins, Garmin fills only missing fields.
     if d>=preferred_since and p_source='garmin' and existing_source='intervals' then continue; end if;
    elsif p_source='intervals' and existing_source is distinct from 'intervals' then continue;
    end if;
   end if;
   fields:=jsonb_set(fields,array[k],to_jsonb(case when k='sleep_seconds' then round(v) else v end));
   sources:=jsonb_set(sources,array[k],meta,true); accepted:=true;
  end loop;
  incoming_details:=item->'sleepDetail';
  if jsonb_typeof(incoming_details)='object' then
   -- Preserve a Garmin sleep-stage snapshot as a unit. Score is independent.
   score_old:=details->'score'; score_meta:=sources->'sleep_score';
   if p_source='garmin' then
    if not exists(select 1 from jsonb_each(incoming_details) as x(key,value) where key not in ('score','deepSeconds','lightSeconds','remSeconds','awakeSeconds','sleepStress') or jsonb_typeof(value)<>'number' or (value#>>'{}')::numeric<0 or (value#>>'{}')::numeric>case when key in ('score','sleepStress') then 100 else 86400 end)
      and (incoming_details-'score')<>'{}'::jsonb then
     details:=(incoming_details-'score');
     if score_old is not null then details:=jsonb_set(details,'{score}',score_old,true); end if;
     accepted:=true;
    end if;
   end if;
   if jsonb_typeof(incoming_details->'score')='number' then
    v:=(incoming_details->>'score')::numeric;
    if v<0 or v>100 then raise exception 'invalid sleep score'; end if;
    existing_source:=score_meta->>'source';
    if jsonb_typeof(score_old)='number' and coalesce(existing_source,'garmin') in ('garmin','intervals')
       and coalesce(existing_source,'garmin')<>p_source then
     insert into public.garmin_health_source_comparisons(metric_date,field,within_rounding,checked_at)
     values(d,'sleep_score',abs((score_old#>>'{}')::numeric-v)<=1,p_observed_at)
     on conflict(metric_date,field) do update set within_rounding=excluded.within_rounding,checked_at=excluded.checked_at
      where garmin_health_source_comparisons.checked_at<=excluded.checked_at;
    end if;
    if (score_old is null or jsonb_typeof(score_old)='null' or
        case when 'sleep_score'=any(preferred_fields) then
         case when d<preferred_since then coalesce(existing_source,'garmin')=p_source
              else p_source='intervals' or existing_source is distinct from 'intervals' end
        else p_source='garmin' or existing_source='intervals' end)
       and not coalesce(existing_source=p_source and (score_meta->>'importedAt')::timestamptz>p_observed_at,false) then
     details:=jsonb_set(details,'{score}',to_jsonb(round(v)),true);
     sources:=jsonb_set(sources,'{sleep_score}',meta,true);accepted:=true;
    end if;
   end if;
  end if;
  if not accepted then continue; end if;
  raw:=jsonb_set(raw,'{health_sources_v1}',sources,true);
  if details<>'{}'::jsonb then raw:=jsonb_set(raw,'{recovery_sleep_v1}',details,true); end if;
  insert into public.garmin_daily_metrics(metric_date,hrv_ms,resting_heart_rate,sleep_seconds,stress_avg,body_battery_max,raw_metrics,synced_at)
   values(d,(fields->>'hrv_ms')::double precision,(fields->>'resting_heart_rate')::double precision,(fields->>'sleep_seconds')::integer,(fields->>'stress_avg')::double precision,(fields->>'body_battery_max')::double precision,raw,now())
   on conflict(metric_date) do update set hrv_ms=excluded.hrv_ms,resting_heart_rate=excluded.resting_heart_rate,sleep_seconds=excluded.sleep_seconds,stress_avg=excluded.stress_avg,body_battery_max=excluded.body_battery_max,raw_metrics=excluded.raw_metrics,synced_at=excluded.synced_at;
  changed_days:=changed_days+1;
 end loop;
 select (case when hrv_ms is not null then 1 else 0 end)+(case when resting_heart_rate is not null then 1 else 0 end)+(case when sleep_seconds is not null then 1 else 0 end) into today_count from public.garmin_daily_metrics where metric_date=today;
 return jsonb_build_object('saved',true,'updatedDays',changed_days,'morningSaved',coalesce(today_count,0));
end;
$$;
revoke all on function public.garmin_merge_health_sources(text,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.garmin_merge_health_sources(text,jsonb,timestamptz) to service_role;
