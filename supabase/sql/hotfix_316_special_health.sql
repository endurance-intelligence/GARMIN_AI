-- Explicitly enabled narrow Garmin supplement. Intervals-only core remains.
alter table public.garmin_health_source_policy add column if not exists garmin_special_enabled boolean not null default false;
create table if not exists public.garmin_special_health_gate(id boolean primary key default true check(id),last_attempt_day date);
alter table public.garmin_special_health_gate enable row level security;
revoke all on public.garmin_special_health_gate from public,anon,authenticated,service_role;
grant select on public.garmin_special_health_gate to service_role;
grant update(last_attempt_day) on public.garmin_special_health_gate to service_role;
insert into public.garmin_special_health_gate(id) values(true) on conflict do nothing;
create or replace function public.garmin_special_health_missing(p_at timestamptz)
returns text[] language sql stable security invoker set search_path='' as $$
 select array_remove(array[
  case when not exists(select 1 from public.garmin_daily_metrics where metric_date=(p_at at time zone 'Europe/Berlin')::date and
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
   and public.garmin_intervals_morning_complete(p_at)
   and exists(select 1 from public.garmin_special_health_gate where id and last_attempt_day is distinct from (p_at at time zone 'Europe/Berlin')::date)
   and cardinality(public.garmin_special_health_missing(p_at))>0
   and exists(select 1 from public.garmin_personal_api_state where generation is not null and expires_at>p_at+interval '5 minutes' and (blocked_until is null or blocked_until<=p_at)),false);
$$;
create or replace function public.garmin_special_health_claim()
returns boolean language sql security invoker set search_path='' as $$
 with claimed as (
  update public.garmin_special_health_gate set last_attempt_day=(clock_timestamp() at time zone 'Europe/Berlin')::date
  where id and last_attempt_day is distinct from (clock_timestamp() at time zone 'Europe/Berlin')::date
    and public.garmin_special_health_due(clock_timestamp()) returning id
 ) select exists(select 1 from claimed);
$$;
revoke all on function public.garmin_special_health_missing(timestamptz),public.garmin_special_health_due(timestamptz),public.garmin_special_health_claim() from public,anon,authenticated;
grant execute on function public.garmin_special_health_missing(timestamptz),public.garmin_special_health_due(timestamptz),public.garmin_special_health_claim() to service_role;
create or replace function public.garmin_merge_health_sources(p_source text,p_days jsonb,p_observed_at timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 item jsonb; k text; v numeric; lower_bound numeric; upper_bound numeric;
 d date; old_row public.garmin_daily_metrics%rowtype;
 fields jsonb; raw jsonb; sources jsonb; details jsonb; incoming_details jsonb;
 accepted boolean; changed_days integer:=0; today_count integer:=0;
 today date:=(now() at time zone 'Europe/Berlin')::date;
 meta jsonb; score_old jsonb; score_meta jsonb; existing_source text;
 preferred_since date; preferred_fields text[]; comparable boolean; same_measurement boolean;
 only_since date; special boolean; special_enabled boolean; stage_snapshot jsonb; old_stages jsonb; stage_meta jsonb; stage_count integer; stage_total numeric; sleep_stress_meta jsonb;
begin
 if p_source not in ('garmin','intervals') or p_source is null or p_observed_at is null
 or p_observed_at>now()+interval '1 minute' or p_observed_at<now()-interval '15 minutes'
 or jsonb_typeof(p_days) is distinct from 'array' or jsonb_array_length(p_days)>16 then
  raise exception 'invalid health observation';
 end if;
 -- All ingestion workers use the same transaction lock. Row-level upsert
 -- plus sorted dates prevents lost fields even when two providers arrive at once.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('garmin-health-source-v1',0));
 select effective_from,intervals_preferred_fields,intervals_only_from,garmin_special_enabled into strict preferred_since,preferred_fields,only_since,special_enabled from public.garmin_health_source_policy where id;
 special:=p_source='garmin' and only_since is not null and special_enabled;
 if p_source='garmin' and only_since is not null and not special then return jsonb_build_object('saved',false,'disabled',true,'updatedDays',0); end if;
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
   if special and (k not in ('stress_avg','body_battery_max') or d<>today-1 or fields->>k is not null) then continue; end if;
   -- Additional fields are validated upstream against exact documented codes;
   -- day stress/battery must describe a completed day, never a partial day.
   if p_source='intervals' and k in ('stress_avg','body_battery_max') and d>=today then continue; end if;
   lower_bound:=case k when 'hrv_ms' then 1 when 'resting_heart_rate' then 20 when 'sleep_seconds' then 1 else 0 end;
   upper_bound:=case k when 'hrv_ms' then 500 when 'resting_heart_rate' then 220 when 'sleep_seconds' then 86400 else 100 end;
   v:=(item->>k)::numeric;
   if v<lower_bound or v>upper_bound then raise exception 'invalid health measurement'; end if;
   existing_source:=sources->k->>'source';
   if existing_source=p_source and (sources->k->>'importedAt')::timestamptz>p_observed_at then continue; end if;
   comparable:=jsonb_typeof(fields->k)='number'
      and coalesce(existing_source,'garmin') in ('garmin','intervals')
      and coalesce(existing_source,'garmin')<>p_source;
   same_measurement:=case when comparable then abs((fields->>k)::numeric-v)<=case when k='sleep_seconds' then 60 else 1 end else null end;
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
    if p_source='intervals' and only_since is not null then
     -- Historical non-null readings retain their source. After cutover no
     -- direct Garmin reading can displace an actual Intervals observation.
     if d<only_since and coalesce(existing_source,'garmin')<>'intervals' then continue; end if;
    elsif k=any(preferred_fields) then
     -- Do not switch historical non-null observations across providers.
     if d<preferred_since and coalesce(existing_source,'garmin')<>p_source then continue; end if;
     -- For fields with known measurement-definition risks, preserve the
     -- direct Garmin reading on a same-day conflict, regardless of arrival
     -- order. Do not relax the existing comparison thresholds. Intervals
     -- remains the preferred source when no contrary observation is known.
     if d>=preferred_since then
      if k in ('resting_heart_rate','sleep_seconds') and comparable and not same_measurement then
       if p_source='intervals' then continue; end if;
       -- Garmin may replace a conflicting Intervals value on this date.
      elsif p_source='garmin' and existing_source='intervals' then continue;
      end if;
     end if;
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
   if p_source='garmin' and not special then
    if not exists(select 1 from jsonb_each(incoming_details) as x(key,value) where key not in ('score','deepSeconds','lightSeconds','remSeconds','awakeSeconds','sleepStress') or jsonb_typeof(value)<>'number' or (value#>>'{}')::numeric<0 or (value#>>'{}')::numeric>case when key in ('score','sleepStress') then 100 else 86400 end)
      and (incoming_details-'score')<>'{}'::jsonb then
     details:=(incoming_details-'score');
     if score_old is not null then details:=jsonb_set(details,'{score}',score_old,true); end if;
     accepted:=true;
    end if;
   end if;
   if p_source='intervals' or (special and d=today) then
    -- Sleep phases are one coherent snapshot; never invent missing stages or
    -- mix partial snapshots from different providers. A full valid snapshot
    -- can supersede an incomplete one; an incomplete snapshot cannot erase it.
    stage_snapshot:='{}'::jsonb; old_stages:='{}'::jsonb;
    foreach k in array array['deepSeconds','lightSeconds','remSeconds','awakeSeconds'] loop
     if jsonb_typeof(incoming_details->k)='number' then
      v:=(incoming_details->>k)::numeric;
      if v<0 or v>86400 then raise exception 'invalid sleep stage'; end if;
      stage_snapshot:=jsonb_set(stage_snapshot,array[k],to_jsonb(round(v)),true);
     end if;
     if jsonb_typeof(details->k)='number' then old_stages:=jsonb_set(old_stages,array[k],details->k,true); end if;
    end loop;
    select count(*),coalesce(sum((value#>>'{}')::numeric),0) into stage_count,stage_total from jsonb_each(stage_snapshot);
    stage_meta:=sources->'sleep_stages';
    if stage_count>0 and stage_total>0 and stage_total<=86400
       and (old_stages='{}'::jsonb or
            (not special and stage_count=4 and (stage_meta->>'source'='intervals' or (only_since is not null and d>=only_since))))
       and not coalesce(stage_meta->>'source'='intervals' and (stage_meta->>'importedAt')::timestamptz>p_observed_at,false) then
      details:=(details-array['deepSeconds','lightSeconds','remSeconds','awakeSeconds'])||stage_snapshot;
      sources:=jsonb_set(sources,'{sleep_stages}',meta,true); accepted:=true;
    end if;
    sleep_stress_meta:=sources->'sleep_stress';
    if jsonb_typeof(incoming_details->'sleepStress')='number' then
     v:=(incoming_details->>'sleepStress')::numeric;
     if v<0 or v>100 then raise exception 'invalid sleep stress'; end if;
     if (jsonb_typeof(details->'sleepStress') is distinct from 'number' or (not special and (sleep_stress_meta->>'source'='intervals' or (only_since is not null and d>=only_since))))
        and not coalesce(sleep_stress_meta->>'source'='intervals' and (sleep_stress_meta->>'importedAt')::timestamptz>p_observed_at,false) then
      details:=jsonb_set(details,'{sleepStress}',to_jsonb(round(v)),true);
      sources:=jsonb_set(sources,'{sleep_stress}',meta,true); accepted:=true;
     end if;
    end if;
   end if;
   if not special and jsonb_typeof(incoming_details->'score')='number' then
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
        case when p_source='intervals' and only_since is not null then
         d>=only_since or existing_source='intervals'
        when 'sleep_score'=any(preferred_fields) then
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

