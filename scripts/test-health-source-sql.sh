#!/usr/bin/env bash
# Synthetic database only. Never read or connect to a production project.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$(pg_config --bindir):$PATH"
unset PGHOST PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS PGHOSTADDR PGSSLMODE
WORK="$(mktemp -d)"
export PGHOST="$WORK"
export PGPORT=55432
export PGUSER="$(id -un)"
export PGDATABASE=postgres
trap 'pg_ctl -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"' EXIT
initdb -D "$WORK/data" --auth=trust --no-locale >/dev/null
pg_ctl -D "$WORK/data" -o "-h '' -k $WORK -p $PGPORT" -w start >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
create role anon;
create role authenticated;
create role service_role;
create table public.garmin_daily_metrics(metric_date date primary key,hrv_ms double precision,resting_heart_rate double precision,sleep_seconds integer,stress_avg double precision,body_battery_max double precision,raw_metrics jsonb not null default '{}'::jsonb,synced_at timestamptz not null default now());
alter table public.garmin_daily_metrics enable row level security;
alter role service_role bypassrls;
grant select,insert,update on public.garmin_daily_metrics to service_role;
SQL
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/hotfix_316_health_sources.sql" -f "$ROOT/supabase/sql/hotfix_316_intervals_gate.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if has_function_privilege('anon','public.garmin_merge_health_sources(text,jsonb,timestamptz)','execute') or has_function_privilege('authenticated','public.garmin_merge_health_sources(text,jsonb,timestamptz)','execute') or not has_function_privilege('service_role','public.garmin_merge_health_sources(text,jsonb,timestamptz)','execute') then raise exception 'merge ACL'; end if;
 if has_table_privilege('authenticated','public.garmin_intervals_health_gate','select') or has_function_privilege('anon','public.garmin_intervals_health_claim()','execute') then raise exception 'gate ACL'; end if;
end $$;
set role service_role;
do $$
declare d date:=(now() at time zone 'Europe/Berlin')::date; r public.garmin_daily_metrics%rowtype; a jsonb; t timestamptz:=now();
begin
 insert into public.garmin_daily_metrics(metric_date,hrv_ms,raw_metrics) values(d,45,'{"private_fixture":true,"recovery_sleep_v1":{"deepSeconds":1200,"score":70}}');
 a:=public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d,'hrv_ms',55,'resting_heart_rate',50,'sleepDetail',jsonb_build_object('score',80))),t);
 select * into r from public.garmin_daily_metrics where metric_date=d;
 if r.hrv_ms is distinct from 45 or r.resting_heart_rate is distinct from 50 or r.raw_metrics#>>'{recovery_sleep_v1,score}' is distinct from '70' or r.raw_metrics#>>'{private_fixture}' is distinct from 'true' or r.raw_metrics#>>'{health_sources_v1,resting_heart_rate,source}' is distinct from 'intervals' or a->>'morningSaved' is distinct from '2' then raise exception 'fallback must retain Garmin and private fields'; end if;
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d,'resting_heart_rate',51,'sleep_seconds',25200)),t);
 perform public.garmin_merge_health_sources('garmin',jsonb_build_array(jsonb_build_object('metric_date',d,'resting_heart_rate',49,'sleepDetail',jsonb_build_object('deepSeconds',1800,'awakeSeconds',300))),t);
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d,'resting_heart_rate',99,'sleep_seconds',null)),t);
 select * into r from public.garmin_daily_metrics where metric_date=d;
 if r.resting_heart_rate is distinct from 49 or r.sleep_seconds is distinct from 25200 or r.raw_metrics#>>'{recovery_sleep_v1,deepSeconds}' is distinct from '1800' or r.raw_metrics#>>'{recovery_sleep_v1,score}' is distinct from '70' then raise exception 'Garmin restoration or partial merge'; end if;
 begin
  perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d,'body_battery_max',99)),t);
  raise exception 'invalid metric accepted' using errcode='XX000';
 exception when raise_exception then null; end;
 begin
  perform public.garmin_merge_health_sources('garmin',jsonb_build_array(jsonb_build_object('metric_date',d,'hrv_ms',45),jsonb_build_object('metric_date',d,'hrv_ms',46)),t);
  raise exception 'duplicate accepted' using errcode='XX000';
 exception when raise_exception then null; end;
 if public.garmin_intervals_health_claim() is distinct from true or public.garmin_intervals_health_claim() is distinct from false then raise exception 'gate repeat'; end if;
 if public.garmin_intervals_health_backoff(7200) is distinct from true then raise exception 'gate backoff'; end if;
 if (select next_allowed_at from public.garmin_intervals_health_gate where id)<clock_timestamp()+interval '119 minutes' then raise exception 'gate duration'; end if;
end $$;
SQL
# Concurrent writers on an initially absent day; both disjoint fields survive.
psql -X -v ON_ERROR_STOP=1 -c "set role service_role; select public.garmin_merge_health_sources('garmin',jsonb_build_array(jsonb_build_object('metric_date',(now() at time zone 'Europe/Berlin')::date-1,'hrv_ms',42)),now());" >/dev/null &
a=$!
psql -X -v ON_ERROR_STOP=1 -c "set role service_role; select public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',(now() at time zone 'Europe/Berlin')::date-1,'sleep_seconds',25200)),now());" >/dev/null &
b=$!
wait "$a"
wait "$b"
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if not exists(select 1 from public.garmin_daily_metrics where metric_date=(now() at time zone 'Europe/Berlin')::date-1 and hrv_ms=42 and sleep_seconds=25200) then raise exception 'concurrent merge lost data'; end if;
end $$;
SQL
echo "Isolated health merge and gate passed."

# Follow-up migration: initially compare without switching the source.
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/hotfix_316_intervals_primary.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if has_table_privilege('anon','public.garmin_health_source_policy','select')
 or has_table_privilege('authenticated','public.garmin_health_source_comparisons','select')
 or has_table_privilege('service_role','public.garmin_health_source_policy','update')
 or not has_table_privilege('service_role','public.garmin_health_source_comparisons','insert')
 or exists(select 1 from pg_class where oid in ('public.garmin_health_source_policy'::regclass,'public.garmin_health_source_comparisons'::regclass) and not relrowsecurity)
 then raise exception 'source preference ACL'; end if;
 if exists(select 1 from public.garmin_health_source_policy where cardinality(intervals_preferred_fields)<>0) then raise exception 'preference must be opt-in after evidence'; end if;
end $$;
truncate public.garmin_daily_metrics;
set role service_role;
do $$
declare d date:=(now() at time zone 'Europe/Berlin')::date; r public.garmin_daily_metrics%rowtype;
begin
 perform public.garmin_merge_health_sources('garmin',jsonb_build_array(jsonb_build_object('metric_date',d-2,'hrv_ms',45,'resting_heart_rate',50,'sleep_seconds',25200,'sleepDetail',jsonb_build_object('score',80))),now());
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d-2,'hrv_ms',46,'resting_heart_rate',50,'sleep_seconds',25260,'sleepDetail',jsonb_build_object('score',90))),now());
 select * into r from public.garmin_daily_metrics where metric_date=d-2;
 if r.hrv_ms<>45 or r.sleep_seconds<>25200 or r.raw_metrics#>>'{recovery_sleep_v1,score}' is distinct from '80' then raise exception 'comparison mode must retain source'; end if;
 if (select count(*) from public.garmin_health_source_comparisons where metric_date=d-2 and within_rounding)<>3
 or (select count(*) from public.garmin_health_source_comparisons where metric_date=d-2 and not within_rounding and field='sleep_score')<>1 then raise exception 'comparison evidence'; end if;
end $$;
reset role;
update public.garmin_health_source_policy set intervals_preferred_fields=array['hrv_ms','resting_heart_rate','sleep_seconds','sleep_score'] where id;
set role service_role;
do $$
declare d date:=(now() at time zone 'Europe/Berlin')::date; r public.garmin_daily_metrics%rowtype; t timestamptz:=now();
begin
 -- A historical day cannot be switched across sources, even with preference active.
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d-2,'hrv_ms',48,'sleep_seconds',26000,'sleepDetail',jsonb_build_object('score',95))),t);
 select * into r from public.garmin_daily_metrics where metric_date=d-2;
 if r.hrv_ms<>45 or r.sleep_seconds<>25200 or r.raw_metrics#>>'{recovery_sleep_v1,score}' is distinct from '80' then raise exception 'historical source protection'; end if;
 -- Garmin may fill current morning before Intervals arrives; Intervals wins
 -- afterwards, but Garmin-only stages/stress survive.
 perform public.garmin_merge_health_sources('garmin',jsonb_build_array(jsonb_build_object('metric_date',d,'hrv_ms',45,'resting_heart_rate',50,'sleep_seconds',25000,'stress_avg',24,'body_battery_max',80,'sleepDetail',jsonb_build_object('score',70,'deepSeconds',1800,'awakeSeconds',300))),t);
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d,'hrv_ms',46,'sleep_seconds',25200,'sleepDetail',jsonb_build_object('score',75))),t);
 perform public.garmin_merge_health_sources('garmin',jsonb_build_array(jsonb_build_object('metric_date',d,'hrv_ms',99,'resting_heart_rate',49,'sleep_seconds',26000,'stress_avg',26,'sleepDetail',jsonb_build_object('score',99,'deepSeconds',1900,'awakeSeconds',400))),t);
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d,'hrv_ms',47,'resting_heart_rate',48,'sleepDetail',jsonb_build_object('score',76))),t);
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d,'hrv_ms',90,'resting_heart_rate',90,'sleep_seconds',10000,'sleepDetail',jsonb_build_object('score',99))),t-interval '1 minute');
 select * into r from public.garmin_daily_metrics where metric_date=d;
 if r.hrv_ms is distinct from 47 or r.resting_heart_rate is distinct from 48 or r.sleep_seconds is distinct from 25200 or r.stress_avg is distinct from 26 or r.body_battery_max is distinct from 80
 or r.raw_metrics#>>'{recovery_sleep_v1,score}' is distinct from '76' or r.raw_metrics#>>'{recovery_sleep_v1,deepSeconds}' is distinct from '1900'
 or r.raw_metrics#>>'{health_sources_v1,hrv_ms,source}' is distinct from 'intervals' or r.raw_metrics#>>'{health_sources_v1,sleep_score,source}' is distinct from 'intervals'
 or r.raw_metrics#>>'{health_sources_v1,stress_avg,source}' is distinct from 'garmin' then raise exception 'Intervals precedence, missing and stale fields, or Garmin-only preservation'; end if;
end $$;
SQL
# Repeat both arrival orders concurrently on the cutover day (pure fixtures).
psql -X -v ON_ERROR_STOP=1 -c "truncate public.garmin_daily_metrics;" >/dev/null
psql -X -v ON_ERROR_STOP=1 -c "set role service_role; select public.garmin_merge_health_sources('garmin',jsonb_build_array(jsonb_build_object('metric_date',(now() at time zone 'Europe/Berlin')::date,'hrv_ms',45,'stress_avg',20)),now());" >/dev/null &
a=$!
psql -X -v ON_ERROR_STOP=1 -c "set role service_role; select public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',(now() at time zone 'Europe/Berlin')::date,'hrv_ms',46,'sleep_seconds',25200)),now());" >/dev/null &
b=$!
wait "$a"
wait "$b"
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if not exists(select 1 from public.garmin_daily_metrics where metric_date=(now() at time zone 'Europe/Berlin')::date and hrv_ms=46 and stress_avg=20 and sleep_seconds=25200 and raw_metrics#>>'{health_sources_v1,hrv_ms,source}'='intervals') then raise exception 'priority must be independent of concurrent arrival order'; end if;
end $$;
SQL
echo "Isolated Intervals preferred field policy passed."

# Guarded provider preference: the same numeric tolerances remain in force.
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/hotfix_316_intervals_conflict_guard.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
truncate public.garmin_daily_metrics;
truncate public.garmin_health_source_comparisons;
update public.garmin_health_source_policy set effective_from=(now() at time zone 'Europe/Berlin')::date-1,intervals_preferred_fields=array['hrv_ms','resting_heart_rate','sleep_seconds','sleep_score'] where id;
set role service_role;
do $$
declare d date:=(now() at time zone 'Europe/Berlin')::date; r public.garmin_daily_metrics%rowtype; t timestamptz:=now();
begin
 -- Garmin first, then conflicting Intervals: direct observations retained.
 perform public.garmin_merge_health_sources('garmin',jsonb_build_array(jsonb_build_object('metric_date',d,'resting_heart_rate',50,'sleep_seconds',25200,'hrv_ms',45,'sleepDetail',jsonb_build_object('score',70,'deepSeconds',1800))),t);
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d,'resting_heart_rate',60,'sleep_seconds',28800,'hrv_ms',46,'sleepDetail',jsonb_build_object('score',75))),t);
 select * into r from public.garmin_daily_metrics where metric_date=d;
 if r.resting_heart_rate is distinct from 50 or r.sleep_seconds is distinct from 25200 or r.hrv_ms is distinct from 46
 or r.raw_metrics#>>'{health_sources_v1,resting_heart_rate,source}' is distinct from 'garmin'
 or r.raw_metrics#>>'{health_sources_v1,sleep_seconds,source}' is distinct from 'garmin'
 or r.raw_metrics#>>'{recovery_sleep_v1,score}' is distinct from '75'
 or (select count(*) from public.garmin_health_source_comparisons where metric_date=d and not within_rounding and field in ('resting_heart_rate','sleep_seconds'))<>2
 then raise exception 'guard must preserve direct values, not disable other priorities'; end if;
 -- Intervals first: actual missing-day measurements remain available, then a
 -- conflicting Garmin observation becomes the direct fallback.
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d-1,'resting_heart_rate',60,'sleep_seconds',28800)),t);
 select * into r from public.garmin_daily_metrics where metric_date=d-1;
 if r.resting_heart_rate is distinct from 60 or r.sleep_seconds is distinct from 28800 then raise exception 'Intervals first must fill missing values'; end if;
 perform public.garmin_merge_health_sources('garmin',jsonb_build_array(jsonb_build_object('metric_date',d-1,'resting_heart_rate',50,'sleep_seconds',25200)),t);
 select * into r from public.garmin_daily_metrics where metric_date=d-1;
 if r.resting_heart_rate is distinct from 50 or r.sleep_seconds is distinct from 25200 or r.raw_metrics#>>'{health_sources_v1,sleep_seconds,source}' is distinct from 'garmin' then raise exception 'conflict must resolve identically in reverse order'; end if;
 -- Agreement after corrected source data restores Intervals priority.
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d,'resting_heart_rate',51,'sleep_seconds',25260)),t);
 perform public.garmin_merge_health_sources('garmin',jsonb_build_array(jsonb_build_object('metric_date',d,'resting_heart_rate',50,'sleep_seconds',25200)),t);
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d,'resting_heart_rate',65,'sleep_seconds',28800)),t-interval '1 minute');
 select * into r from public.garmin_daily_metrics where metric_date=d;
 if r.resting_heart_rate is distinct from 51 or r.sleep_seconds is distinct from 25260 or r.raw_metrics#>>'{health_sources_v1,resting_heart_rate,source}' is distinct from 'intervals' or r.raw_metrics#>>'{health_sources_v1,sleep_seconds,source}' is distinct from 'intervals' or r.raw_metrics#>>'{recovery_sleep_v1,deepSeconds}' is distinct from '1800' then raise exception 'corrected and matching measurements must prefer Intervals, preserve Garmin stages, reject stale same-source data'; end if;
 perform public.garmin_merge_health_sources('garmin',jsonb_build_array(jsonb_build_object('metric_date',d-2,'resting_heart_rate',50,'sleep_seconds',25200)),t);
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d-2,'resting_heart_rate',51,'sleep_seconds',25260)),t);
 select * into r from public.garmin_daily_metrics where metric_date=d-2;
 if r.resting_heart_rate is distinct from 50 or r.sleep_seconds is distinct from 25200 or r.raw_metrics#>>'{health_sources_v1,sleep_seconds,source}' is distinct from 'garmin' then raise exception 'no historical source replacement'; end if;
end $$;
SQL
echo "Isolated guarded Intervals preference passed."

# Morning completion tests use explicit Berlin wall-clock timestamps, not the
# runner's actual time. Mock only local database tables; no network calls.
psql -X -v ON_ERROR_STOP=1 <<'SQL'
create table public.garmin_sync_runs(source text,result text,finished_at timestamptz);
grant select,insert on public.garmin_sync_runs to service_role;
truncate public.garmin_daily_metrics;
update public.garmin_intervals_health_gate set next_allowed_at='-infinity' where id;
SQL
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/hotfix_316_intervals_morning_completion.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if has_function_privilege('anon','public.garmin_intervals_morning_complete(timestamptz)','execute')
 or has_function_privilege('authenticated','public.garmin_intervals_health_due(timestamptz)','execute')
 or has_function_privilege('anon','public.garmin_intervals_health_claim()','execute')
 or not has_function_privilege('service_role','public.garmin_intervals_health_due(timestamptz)','execute') then raise exception 'morning gate ACL'; end if;
end $$;
set role service_role;
do $$
declare winter timestamptz:='2025-01-15 04:30:00+01'; summer timestamptz:='2025-07-15 04:30:00+02'; d date:='2025-01-15';
begin
 if public.garmin_intervals_health_due(winter-interval '1 minute') or public.garmin_intervals_health_due(summer-interval '1 minute')
 or not public.garmin_intervals_health_due(winter) or not public.garmin_intervals_health_due(summer)
 or public.garmin_intervals_health_due(winter+interval '16 hours 30 minutes') then raise exception 'Berlin morning window / DST'; end if;
 insert into public.garmin_daily_metrics(metric_date,hrv_ms,resting_heart_rate,sleep_seconds,raw_metrics) values(d,45,50,25200,'{"recovery_sleep_v1":{"score":"80"}}');
 insert into public.garmin_sync_runs values('intervals-health','success',winter-interval '1 minute');
 if public.garmin_intervals_morning_complete(winter) or not public.garmin_intervals_health_due(winter) then raise exception 'string score must not complete'; end if;
 update public.garmin_daily_metrics set raw_metrics='{"recovery_sleep_v1":{"score":0}}' where metric_date=d;
 if not public.garmin_intervals_morning_complete(winter) or public.garmin_intervals_health_due(winter) or public.garmin_intervals_health_due(winter+interval '8 hours') then raise exception 'complete day must not dispatch; zero score valid'; end if;
 if not public.garmin_intervals_health_due(winter+interval '1 day') then raise exception 'new day resets completion'; end if;
 update public.garmin_daily_metrics set sleep_seconds=null where metric_date=d;
 if not public.garmin_intervals_health_due(winter) then raise exception 'missing field reopens retry'; end if;
 update public.garmin_intervals_health_gate set next_allowed_at=winter+interval '1 hour' where id;
 if public.garmin_intervals_health_due(winter+interval '59 minutes') or not public.garmin_intervals_health_due(winter+interval '1 hour') then raise exception 'provider backoff respected'; end if;
 update public.garmin_intervals_health_gate set next_allowed_at='-infinity' where id;
 insert into public.garmin_daily_metrics(metric_date,hrv_ms,resting_heart_rate,sleep_seconds,raw_metrics) values('2025-07-15',45,50,25200,'{"recovery_sleep_v1":{"score":80}}');
 insert into public.garmin_sync_runs values('garmin-health','success',summer-interval '1 minute'),('intervals-health','error',summer-interval '1 minute'),('intervals-health','success',summer+interval '1 minute');
 if public.garmin_intervals_morning_complete(summer) or not public.garmin_intervals_health_due(summer) then raise exception 'must attempt Intervals once, failure or future success not completion'; end if;
 if public.garmin_intervals_health_due(summer+interval '1 minute') then raise exception 'same-day successful import and complete data stop'; end if;
end $$;
SQL
echo "Isolated Berlin morning completion and retry gate passed."

# The extended Intervals-only policy is enabled explicitly by an administrator.
# Historic rows stay intact; all new data must be actually observed.
psql -X -v ON_ERROR_STOP=1 <<'SQL'
alter table public.garmin_sync_runs add column message text;
truncate public.garmin_daily_metrics;
truncate public.garmin_sync_runs;
update public.garmin_intervals_health_gate set next_allowed_at='-infinity' where id;
SQL
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/hotfix_316_intervals_exclusive_health.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if exists(select 1 from public.garmin_health_source_policy where intervals_only_from is not null)
 or has_table_privilege('service_role','public.garmin_health_source_policy','update')
 or has_function_privilege('anon','public.garmin_merge_health_sources(text,jsonb,timestamptz)','execute')
 or has_function_privilege('authenticated','public.garmin_intervals_morning_complete(timestamptz)','execute') then raise exception 'exclusive policy activation and ACL'; end if;
end $$;
insert into public.garmin_daily_metrics(metric_date,hrv_ms,resting_heart_rate,sleep_seconds,stress_avg,body_battery_max,raw_metrics)
values((now() at time zone 'Europe/Berlin')::date-2,45,50,25000,20,80,'{"recovery_sleep_v1":{"score":70,"deepSeconds":1800}}');
update public.garmin_health_source_policy set intervals_only_from=(now() at time zone 'Europe/Berlin')::date where id;
set role service_role;
do $$
declare d date:=(now() at time zone 'Europe/Berlin')::date; r public.garmin_daily_metrics%rowtype; a jsonb; t timestamptz:=now();
begin
 a:=public.garmin_merge_health_sources('garmin',jsonb_build_array(jsonb_build_object('metric_date',d,'hrv_ms',99)),t);
 if a->>'disabled' is distinct from 'true' or exists(select 1 from public.garmin_daily_metrics where metric_date=d) then raise exception 'direct Garmin write must be retired'; end if;
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(
  jsonb_build_object('metric_date',d-2,'hrv_ms',66,'stress_avg',90,'body_battery_max',10,'sleepDetail',jsonb_build_object('score',99,'deepSeconds',3600,'lightSeconds',12000,'remSeconds',5400,'awakeSeconds',300)),
  jsonb_build_object('metric_date',d-1,'stress_avg',22,'body_battery_max',86),
  jsonb_build_object('metric_date',d,'hrv_ms',46,'resting_heart_rate',50,'sleep_seconds',25200,'stress_avg',99,'body_battery_max',99,'sleepDetail',jsonb_build_object('score',80,'deepSeconds',3600,'sleepStress',15))
 ),t);
 select * into r from public.garmin_daily_metrics where metric_date=d-2;
 if r.hrv_ms<>45 or r.stress_avg<>20 or r.body_battery_max<>80 or r.raw_metrics#>>'{recovery_sleep_v1,deepSeconds}' is distinct from '1800' or r.raw_metrics#>>'{recovery_sleep_v1,score}' is distinct from '70' then raise exception 'historic direct observations preserved'; end if;
 select * into r from public.garmin_daily_metrics where metric_date=d-1;
 if r.stress_avg is distinct from 22 or r.body_battery_max is distinct from 86 or r.raw_metrics#>>'{health_sources_v1,stress_avg,source}' is distinct from 'intervals' or r.raw_metrics#>>'{health_sources_v1,body_battery_max,source}' is distinct from 'intervals' then raise exception 'real completed-day custom fields not saved'; end if;
 select * into r from public.garmin_daily_metrics where metric_date=d;
 if r.stress_avg is not null or r.body_battery_max is not null or r.raw_metrics#>>'{recovery_sleep_v1,deepSeconds}' is distinct from '3600' or r.raw_metrics#>'{recovery_sleep_v1,lightSeconds}' is not null or r.raw_metrics#>>'{health_sources_v1,sleep_stages,source}' is distinct from 'intervals' then raise exception 'partial stage without invented values or unfinished daily totals'; end if;
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d,'sleepDetail',jsonb_build_object('deepSeconds',3600,'lightSeconds',12000,'remSeconds',5400,'awakeSeconds',0))),t);
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d,'sleepDetail',jsonb_build_object('deepSeconds',3000))),t);
 select * into r from public.garmin_daily_metrics where metric_date=d;
 if r.raw_metrics#>>'{recovery_sleep_v1,deepSeconds}' is distinct from '3600' or r.raw_metrics#>>'{recovery_sleep_v1,awakeSeconds}' is distinct from '0' or r.raw_metrics#>>'{recovery_sleep_v1,score}' is distinct from '80' or r.raw_metrics#>>'{recovery_sleep_v1,sleepStress}' is distinct from '15' then raise exception 'full snapshot survives partial response; score and sleep stress independent'; end if;
 insert into public.garmin_sync_runs(source,result,finished_at,message) values('intervals-health','success',t,'wellness-read; persisted-coverage-checked');
 if public.garmin_intervals_morning_complete(t) then raise exception 'one extended inspection required after cutover'; end if;
 insert into public.garmin_sync_runs(source,result,finished_at,message) values('intervals-health','success',t,'wellness-read; extended-v1; body_battery_max=0');
 if not public.garmin_intervals_morning_complete(t) then raise exception 'unsupported optional fields cannot trigger endless polling'; end if;
end $$;
SQL
echo "Isolated Intervals-only extended health passed."

# Owner-approved setup is independent from four-field completion but consumes
# a request once, cannot override provider backoff or authorize itself.
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/hotfix_316_intervals_body_battery_setup.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
reset role;
do $$
begin
 if has_table_privilege('anon','public.garmin_intervals_body_battery_setup','select')
 or has_column_privilege('service_role','public.garmin_intervals_body_battery_setup','requested_at','update')
 or has_function_privilege('authenticated','public.garmin_intervals_body_battery_setup_claim()','execute') then raise exception 'setup ACL'; end if;
 if public.garmin_intervals_body_battery_setup_claim() is not null then raise exception 'setup must be admin-requested'; end if;
end $$;
update public.garmin_intervals_body_battery_setup set requested_at=now() where id;
update public.garmin_intervals_health_gate set next_allowed_at='-infinity' where id;
set role service_role;
do $$
declare t timestamptz:=((now() at time zone 'Europe/Berlin')::date+time '12:00') at time zone 'Europe/Berlin';
begin
 if not public.garmin_intervals_health_due(t) then raise exception 'pending setup must be due'; end if;
 if public.garmin_intervals_body_battery_setup_claim() is null or public.garmin_intervals_body_battery_setup_claim() is not null then raise exception 'exactly one setup claim'; end if;
 update public.garmin_intervals_body_battery_setup set outcome='blocked',checked_at=now() where id;
 if exists(select 1 from public.garmin_intervals_body_battery_setup where requested_at is distinct from attempted_request_at) then raise exception 'blocked attempt cannot repeat automatically'; end if;
end $$;
SQL
echo "Isolated one-time private Intervals field configuration passed."

# Isolated optional Garmin supplementation; core stays exclusively Intervals.
psql -X -v ON_ERROR_STOP=1 <<'SQL'
reset role;
create table public.garmin_personal_api_state(generation uuid,expires_at timestamptz,blocked_until timestamptz);
grant select on public.garmin_personal_api_state to service_role;
truncate public.garmin_daily_metrics,public.garmin_sync_runs;
SQL
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/hotfix_316_special_health.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
update public.garmin_health_source_policy set garmin_special_enabled=true where id;
insert into public.garmin_personal_api_state values('00000000-0000-0000-0000-000000000001',now()+interval '1 day',null);
set role service_role;
do $$
declare d date:=(now() at time zone 'Europe/Berlin')::date; t timestamptz:=now(); r public.garmin_daily_metrics%rowtype;
begin
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d,'hrv_ms',45,'resting_heart_rate',50,'sleep_seconds',25200,'sleepDetail',jsonb_build_object('score',80)),jsonb_build_object('metric_date',d-1,'stress_avg',20)),t);
 if cardinality(public.garmin_special_health_missing(t))<>2 then raise exception 'missing special fields'; end if;
 perform public.garmin_merge_health_sources('garmin',jsonb_build_array(jsonb_build_object('metric_date',d,'hrv_ms',99,'resting_heart_rate',99,'sleep_seconds',12345,'stress_avg',99,'body_battery_max',99,'sleepDetail',jsonb_build_object('score',99,'deepSeconds',3600,'lightSeconds',12000,'remSeconds',5400,'awakeSeconds',0)),jsonb_build_object('metric_date',d-1,'stress_avg',99,'body_battery_max',86),jsonb_build_object('metric_date',d-2,'body_battery_max',99)),t);
 select * into r from public.garmin_daily_metrics where metric_date=d;
 if r.hrv_ms is distinct from 45 or r.resting_heart_rate is distinct from 50 or r.sleep_seconds is distinct from 25200 or r.stress_avg is not null or r.body_battery_max is not null or r.raw_metrics#>>'{recovery_sleep_v1,score}' is distinct from '80' or r.raw_metrics#>>'{recovery_sleep_v1,awakeSeconds}' is distinct from '0' or r.raw_metrics#>>'{health_sources_v1,sleep_stages,source}' is distinct from 'garmin' then raise exception 'special only guard'; end if;
 select * into r from public.garmin_daily_metrics where metric_date=d-1;
 if r.stress_avg is distinct from 20 or r.body_battery_max is distinct from 86 or exists(select 1 from public.garmin_daily_metrics where metric_date=d-2) then raise exception 'completed-day missing-only guard'; end if;
 if cardinality(public.garmin_special_health_missing(t))<>0 then raise exception 'all optional present'; end if;
end $$;
reset role;
do $$
begin
 if has_function_privilege('anon','public.garmin_special_health_claim()','execute') or has_table_privilege('authenticated','public.garmin_special_health_gate','select') or has_column_privilege('service_role','public.garmin_health_source_policy','garmin_special_enabled','update') then raise exception 'special ACL'; end if;
end $$;
SQL
echo "Isolated Garmin missing-special-only supplement passed."

# Goal creation and promotion: synthetic isolated database only.
psql -X -v ON_ERROR_STOP=1 <<'SQL'
create table public.garmin_coach_goals(user_id uuid primary key,race_name text,race_date date,distance_km numeric,target_hours numeric,race_location text,race_start_time time,coach_note text,goal_logo text,updated_at timestamptz default now(),maintenance_weekly_km numeric);
create table public.garmin_coach_secondary_goals(id uuid primary key default gen_random_uuid(),user_id uuid,race_name text,race_date date,distance_km numeric,target_hours numeric,race_location text,race_start_time time,coach_note text,goal_logo text,updated_at timestamptz default now(),unique(user_id,race_name,race_date));
create table public.garmin_race_event_research(id uuid primary key default gen_random_uuid(),user_id uuid,race_date date,event_url text,event_title text,details jsonb,evidence jsonb,checked_at timestamptz,reviewed_at timestamptz,unique(user_id,race_date,event_url));
grant select,insert,update,delete on public.garmin_coach_goals,public.garmin_coach_secondary_goals,public.garmin_race_event_research to service_role;
SQL
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/hotfix_goal_scout_preparation.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if has_function_privilege('anon','public.garmin_save_additional_event(uuid,jsonb,numeric,text)','execute') or has_function_privilege('authenticated','public.garmin_save_additional_event(uuid,jsonb,numeric,text)','execute') then raise exception 'event ACL'; end if;
end $$;
set role service_role;
do $$
declare u uuid:='00000000-0000-4000-8000-000000000001'; d date:=current_date+30; a jsonb; sid uuid;
begin
 insert into public.garmin_coach_goals(user_id,race_name,race_date,distance_km,preparation_mode,goal_logo) values(u,'Primary fixture',d+20,50,'adapted','logo-fixture');
 a:=public.garmin_save_additional_event(u,jsonb_build_object('user_id',u,'race_date',d,'event_url','https://example.com/race','event_title','Secondary fixture','details',jsonb_build_object('eventName','Secondary fixture','eventDate',d,'goalName','Secondary fixture','officialDistanceKm',25),'evidence','[]'::jsonb),10,'participation');
 if (select race_name from public.garmin_coach_goals where user_id=u)<>'Primary fixture' then raise exception 'main changed'; end if;
 select id into sid from public.garmin_coach_secondary_goals where user_id=u;
 if sid is null or not exists(select 1 from public.garmin_coach_secondary_goals where id=sid and distance_km=10 and preparation_mode='participation') or (select count(*) from public.garmin_race_event_research where user_id=u)<>1 then raise exception 'event or goal missing'; end if;
 if not public.garmin_promote_race_goal(u,sid) then raise exception 'promotion failed'; end if;
 if not exists(select 1 from public.garmin_coach_goals where user_id=u and preparation_mode='participation') or not exists(select 1 from public.garmin_coach_secondary_goals where user_id=u and preparation_mode='adapted' and goal_logo='logo-fixture') then raise exception 'lost preparation or logo'; end if;
end $$;
SQL

# FW2: distinct measured completeness and owner-reported nightly gap settlement.
psql -X -v ON_ERROR_STOP=1 -c 'reset role' >/dev/null
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/hotfix_316_morning_gap_reason.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if has_table_privilege('authenticated','public.garmin_health_gap_reports','select')
 or has_table_privilege('anon','public.garmin_health_gap_reports','insert')
 or has_function_privilege('authenticated','public.garmin_night_not_recorded(timestamptz)','execute')
 or has_function_privilege('anon','public.garmin_intervals_morning_settled(timestamptz)','execute')
 or not (select relrowsecurity from pg_class where oid='public.garmin_health_gap_reports'::regclass)
 then raise exception 'private gap ACL'; end if;
end $$;
truncate public.garmin_daily_metrics,public.garmin_sync_runs;
update public.garmin_intervals_health_gate set next_allowed_at='-infinity' where id;
set role service_role;
do $$
declare d date:=(now() at time zone 'Europe/Berlin')::date; t timestamptz:=(d+time '12:00') at time zone 'Europe/Berlin'; u uuid:='00000000-0000-4000-8000-000000000001'; v uuid:='00000000-0000-4000-8000-000000000002';
begin
 insert into public.garmin_health_gap_reports values(u,d,'not_worn',t);
 if public.garmin_intervals_morning_settled(t) then raise exception 'cannot skip pulse or successful import'; end if;
 insert into public.garmin_daily_metrics(metric_date,resting_heart_rate) values(d,45);
 if public.garmin_intervals_morning_settled(t) then raise exception 'cannot skip successful import'; end if;
 insert into public.garmin_sync_runs(source,result,finished_at,message) values('intervals-health','success',t,'wellness-read; extended-v1; body_battery_max=0');
 if public.garmin_intervals_morning_complete(t) or not public.garmin_intervals_morning_settled(t) or public.garmin_intervals_health_due(t) then raise exception 'settlement is not measured completeness'; end if;
 if public.garmin_special_health_missing(t) is distinct from array['stress','battery']::text[] then raise exception 'other specialties must remain eligible'; end if;
 if public.garmin_night_not_recorded(t+interval '1 day') or public.garmin_intervals_morning_settled(t+interval '1 day') then raise exception 'date scoped'; end if;
 insert into public.garmin_health_gap_reports values(v,d,'not_worn',t);
 if public.garmin_intervals_morning_settled(t) then raise exception 'ambiguous owner must fail conservative'; end if;
 delete from public.garmin_health_gap_reports where user_id=v and metric_date=d;
 update public.garmin_health_gap_reports set reason='sync_pending' where user_id=u and metric_date=d;
 if public.garmin_intervals_morning_settled(t) or not public.garmin_intervals_health_due(t) then raise exception 'pending sync must retry'; end if;
 update public.garmin_health_gap_reports set reason='other' where user_id=u and metric_date=d;
 if public.garmin_intervals_morning_settled(t) then raise exception 'unknown reason must retry'; end if;
 update public.garmin_health_gap_reports set reason='not_worn' where user_id=u and metric_date=d;
 if not public.garmin_intervals_morning_settled(t) then raise exception 'changed reason not applied'; end if;
 delete from public.garmin_health_gap_reports where user_id=u and metric_date=d;
 if public.garmin_intervals_morning_settled(t) then raise exception 'cleared report must retry'; end if;
 insert into public.garmin_health_gap_reports values(u,d,'not_worn',t);
 perform public.garmin_merge_health_sources('intervals',jsonb_build_array(jsonb_build_object('metric_date',d,'hrv_ms',46,'sleep_seconds',25200,'sleepDetail',jsonb_build_object('score',80))),now());
 if not public.garmin_intervals_morning_complete(t) then raise exception 'real later values take precedence'; end if;
 if not ('sleep'=any(public.garmin_special_health_missing(t))) then raise exception 'real sleep evidence restores eligibility for missing stages'; end if;
end $$;
SQL
echo "Isolated dated measurement gap settlement passed."

# P13.1: same isolated database, no live data. Match actual source column types.
psql -X -v ON_ERROR_STOP=1 <<'SQL'
create schema if not exists auth;
create table if not exists auth.users(id uuid primary key);
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002') on conflict do nothing;
create table public.garmin_activities(activity_id text primary key,start_time_local text,sport_type text);
insert into public.garmin_activities values
 ('10001','2025-03-01 10:00:00','running'),('10002','2025-03-01 10:15:00','track_running'),
 ('10003','2025-03-01 11:00:00','running'),('10004','2025-03-02 10:00:00','running'),
 ('10005','2025-03-01 10:00:00','cycling');
alter table public.garmin_activities enable row level security;
grant select on public.garmin_activities to service_role;
SQL
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/p13_logical_training.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if has_table_privilege('anon','public.garmin_logical_training_members','select,insert,update,delete')
 or has_table_privilege('authenticated','public.garmin_logical_training_members','select,insert,update,delete')
 or not has_table_privilege('service_role','public.garmin_logical_training_members','select')
 or not has_table_privilege('service_role','public.garmin_logical_training_members','insert')
 or not has_table_privilege('service_role','public.garmin_logical_training_members','delete')
 or has_table_privilege('service_role','public.garmin_logical_training_members','update')
 or has_function_privilege('anon','public.garmin_replace_logical_training(uuid,uuid,text[],text[],date)','execute')
 or has_function_privilege('authenticated','public.garmin_replace_logical_training(uuid,uuid,text[],text[],date)','execute')
 or not has_function_privilege('service_role','public.garmin_replace_logical_training(uuid,uuid,text[],text[],date)','execute')
 or not (select relrowsecurity from pg_class where oid='public.garmin_logical_training_members'::regclass)
 then raise exception 'logical membership ACL'; end if;
end $$;
set role service_role;
do $$
declare u uuid:='00000000-0000-4000-8000-000000000001'; v uuid:='00000000-0000-4000-8000-000000000002';
 g uuid:='10000000-0000-4000-8000-000000000001'; h uuid:='10000000-0000-4000-8000-000000000002';
 d date:='2025-03-01'; e text[]:='{}'; ab text[]:=array['10001','10002']; bc text[]:=array['10002','10003']; x jsonb;
begin
 x:=public.garmin_replace_logical_training(u,g,e,ab,d);
 if x->>'saved' is distinct from 'true' or x->'memberIds' is distinct from to_jsonb(ab) then raise exception 'create/readback'; end if;
 x:=public.garmin_replace_logical_training(u,g,e,ab,d);
 if x->>'saved' is distinct from 'true' or (select count(*) from public.garmin_logical_training_members where user_id=u)<>2 then raise exception 'lost response retry'; end if;
 if public.garmin_replace_logical_training(u,h,e,bc,d)->>'reason' is distinct from 'claimed' then raise exception 'duplicate source claim'; end if;
 if public.garmin_replace_logical_training(u,g,e,bc,d)->>'reason' is distinct from 'stale' then raise exception 'stale replacement'; end if;
 if public.garmin_replace_logical_training(u,g,ab,array['10001','10004'],d)->>'reason' is distinct from 'source' then raise exception 'wrong date accepted'; end if;
 if public.garmin_replace_logical_training(u,g,ab,array['10001','10005'],d)->>'reason' is distinct from 'source' then raise exception 'incompatible source accepted'; end if;
 if public.garmin_replace_logical_training(u,g,ab,array['10001','10001'],d)->>'reason' is distinct from 'invalid' then raise exception 'duplicate source accepted'; end if;
 if public.garmin_replace_logical_training(v,g,e,bc,d)->>'saved' is distinct from 'true' then raise exception 'owner-scoped membership'; end if;
 if public.garmin_replace_logical_training(u,g,ab,bc,d)->>'saved' is distinct from 'true' then raise exception 'replace'; end if;
 if public.garmin_replace_logical_training(u,g,ab,e,d)->>'reason' is distinct from 'stale' then raise exception 'stale undo'; end if;
 if public.garmin_replace_logical_training(u,g,bc,e,d)->>'saved' is distinct from 'true' then raise exception 'undo'; end if;
 if public.garmin_replace_logical_training(u,g,bc,e,d)->>'saved' is distinct from 'true' then raise exception 'undo retry'; end if;
 if exists(select 1 from public.garmin_logical_training_members where user_id=u) or (select count(*) from public.garmin_logical_training_members where user_id=v)<>2 or (select count(*) from public.garmin_activities)<>5 then raise exception 'originals/owner isolation'; end if;
end $$;
reset role;
SQL
echo "Isolated logical-training membership, optimistic replacement, idempotent retries and ACL passed."

# P13.2: isolate real original/archive schemas and synthetic calendar rows.
psql -X -v ON_ERROR_STOP=1 <<'SQL'
create table public.garmin_training_plan(id uuid primary key default gen_random_uuid(),client_request_id uuid not null unique,training_date date not null,title text not null,session_type text,sport text,notes text,state text,created_at timestamptz not null default now());
alter table public.garmin_training_plan enable row level security;
revoke all on public.garmin_training_plan from public,anon,authenticated;
grant select,insert,update on public.garmin_training_plan to service_role;
create table public.garmin_weekly_training_options(code text,weekday integer,start_time time,title text,sport text,location_label text,location_lat numeric,location_lon numeric,enabled boolean);
create table public.garmin_weekly_training_choices(training_date date,option_code text,choice text);
grant select on public.garmin_weekly_training_options,public.garmin_weekly_training_choices to service_role;
SQL
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261110084000_dynamic_workout_archive_v0913.sql" -f "$ROOT/supabase/migrations/20261128003559_garmin_orc_private_source_library.sql" -f "$ROOT/supabase/sql/p13_2_library_use.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if has_function_privilege('anon','public.garmin_plan_library_use(text,uuid,text,text,date,uuid,jsonb,jsonb)','execute')
 or has_function_privilege('authenticated','public.garmin_plan_library_use(text,uuid,text,text,date,uuid,jsonb,jsonb)','execute')
 or not has_function_privilege('service_role','public.garmin_plan_library_use(text,uuid,text,text,date,uuid,jsonb,jsonb)','execute')
 or has_table_privilege('service_role','public.garmin_orc_source','update,delete')
 or has_table_privilege('service_role','public.garmin_workout_archive','update,delete') then raise exception 'library privacy ACL'; end if;
end $$;
set role service_role;
do $$
declare
 s uuid:='00000000-0000-4000-8000-000000000031'; a uuid:='00000000-0000-4000-8000-000000000032';
 r1 uuid:='00000000-0000-4000-8000-000000000033'; r2 uuid:='00000000-0000-4000-8000-000000000034'; r3 uuid:='00000000-0000-4000-8000-000000000035'; review_id uuid:='00000000-0000-4000-8000-000000000036'; r4 uuid:='00000000-0000-4000-8000-000000000037';
 d date:=(clock_timestamp() at time zone 'Europe/Berlin')::date+1;
 h text:=encode(sha256(decode('aGVsbG8=','base64')),'hex');
 w jsonb:='{"version":1,"title":"Fixture","trainer":"Trainer","sourceLabel":"Original","warmup":{"distanceMeters":1000,"durationSeconds":null,"notes":"Easy"},"cooldown":{"distanceMeters":1000,"durationSeconds":null,"notes":"Easy"},"groups":[{"name":"Wolf","notes":"","steps":[{"kind":"run","distanceMeters":400,"durationSeconds":null,"paceSecondsPerKm":270,"notes":""}]},{"name":"Tiger","notes":"","steps":[{"kind":"run","distanceMeters":400,"durationSeconds":null,"paceSecondsPerKm":300,"notes":""}]}]}';
 personal jsonb; changed jsonb; old jsonb; p jsonb; first_id uuid;
 ap jsonb:='{"mode":"custom","startTime":"19:00","location":"Fixture track"}';
begin
 insert into public.garmin_orc_source(id,title,source_number,review_required,source_sha256,source_entry,image_content_type,image_base64)
 values(s,'Fixture',1,false,h,jsonb_build_object('id',s,'sourceImageSha256',h,'sourceKind','orc_reference','workout',w,'number',1,'reviewRequired',false),'image/png','aGVsbG8=');
 insert into public.garmin_workout_archive(id,client_request_id,title,coach_name,source_label,source_kind,source_image_sha256,workout)
 values(a,a,'Fixture','Trainer','Original','orc_reference',h,w);
 insert into public.garmin_workout_archive(id,client_request_id,title,coach_name,source_label,source_kind,source_image_sha256,workout)
 values(review_id,s,'Fixture','Trainer','Original','trainer_photo',h,w);
 personal:=jsonb_set(jsonb_set(w,'{groups}',jsonb_build_array(w->'groups'->1)),'{groups,0,steps,0,paceSecondsPerKm}','330');
 changed:=jsonb_set(personal,'{groups,0,steps,0,paceSecondsPerKm}','340');
 p:=public.garmin_plan_library_use('source',s,h,'Tiger',d,r1,ap,personal);
 if p->>'saved' is distinct from 'true' or p->>'created' is distinct from 'true' then raise exception 'direct use: %',p; end if;
 first_id:=(p->>'id')::uuid;
 select archive_snapshot into old from public.garmin_training_plan where id=first_id;
 if old#>>'{group,steps,0,paceSecondsPerKm}' is distinct from '330' or old#>>'{libraryOrigin,id}' is distinct from s::text then raise exception 'private snapshot'; end if;
 p:=public.garmin_plan_library_use('source',s,h,'Tiger',d,r1,ap,personal);
 if p->>'created' is distinct from 'false' or p->>'id' is distinct from first_id::text then raise exception 'lost response retry'; end if;
 p:=public.garmin_plan_library_use('archive',review_id,h,'Tiger',d,r4,ap,personal);
 if p->>'created' is distinct from 'false' or p->>'id' is distinct from first_id::text then raise exception 'exact reviewed photo and original must have one canonical plan'; end if;
 if public.garmin_plan_library_use('source',s,h,'Tiger',d,r2,ap,changed)->>'code' is distinct from 'selection_conflict' then raise exception 'same day changed snapshot accepted'; end if;
 if public.garmin_plan_library_use('source',s,h,'Tiger',d+1,r1,ap,personal)->>'code' is distinct from 'request_id_reused' then raise exception 'reused request'; end if;
 if public.garmin_plan_library_use('source',s,repeat('b',64),'Tiger',d+1,r2,ap,personal)->>'code' is distinct from 'template_missing' then raise exception 'wrong hash'; end if;
 if public.garmin_plan_library_use('source',s,h,'Unknown',d+1,r2,ap,personal)->>'code' is distinct from 'group_missing' then raise exception 'wrong group'; end if;
 if public.garmin_plan_library_use('source',s,h,'Tiger',d+1,r2,ap,changed)->>'saved' is distinct from 'true' then raise exception 'second date'; end if;
 if public.garmin_plan_library_use('archive',a,h,'Tiger',d+2,r3,ap,personal)->>'saved' is distinct from 'true' then raise exception 'archive adaptation'; end if;
 if (select count(*) from public.garmin_training_plan)<>3 or (select count(*) from public.garmin_workout_archive)<>2 or (select count(*) from public.garmin_orc_source)<>1 then raise exception 'copy or duplicate'; end if;
 if (select archive_snapshot from public.garmin_training_plan where id=first_id) is distinct from old or (select workout from public.garmin_workout_archive where id=a) is distinct from w or (select source_entry->'workout' from public.garmin_orc_source where id=s) is distinct from w then raise exception 'immutable original/history changed'; end if;
end $$;
reset role;
SQL
echo "Isolated P13.2 library usage, immutable originals, independent date snapshots, idempotency and ACL passed."

psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if has_function_privilege('anon','public.garmin_save_library_version(uuid,uuid,jsonb)','execute')
 or has_function_privilege('authenticated','public.garmin_save_library_version(uuid,uuid,jsonb)','execute')
 or not has_function_privilege('service_role','public.garmin_save_library_version(uuid,uuid,jsonb)','execute')
 or has_table_privilege('service_role','public.garmin_workout_archive','update,delete') then raise exception 'version ACL'; end if;
end $$;
set role service_role;
do $$
declare a uuid:='00000000-0000-4000-8000-000000000032';
 r1 uuid:='00000000-0000-4000-8000-000000000041'; r2 uuid:='00000000-0000-4000-8000-000000000042';
 w jsonb; changed jsonb; other jsonb; p jsonb; version_id uuid;
begin
 select workout into w from public.garmin_workout_archive where id=a;
 changed:=jsonb_set(w,'{groups,0,steps,0,paceSecondsPerKm}','280');
 other:=jsonb_set(w,'{groups,0,steps,0,paceSecondsPerKm}','290');
 if public.garmin_save_library_version(a,r1,w)->>'code' is distinct from 'unchanged' then raise exception 'no-op copied'; end if;
 p:=public.garmin_save_library_version(a,r1,changed);
 if p->>'saved' is distinct from 'true' or p->>'created' is distinct from 'true' then raise exception 'version create'; end if;
 version_id:=(p->>'id')::uuid;
 p:=public.garmin_save_library_version(a,r1,changed);
 if p->>'created' is distinct from 'false' or p->>'id' is distinct from version_id::text then raise exception 'version retry'; end if;
 p:=public.garmin_save_library_version(a,r2,changed);
 if p->>'created' is distinct from 'false' or p->>'id' is distinct from version_id::text then raise exception 'duplicate version'; end if;
 if public.garmin_save_library_version(a,r1,other)->>'code' is distinct from 'request_id_reused' then raise exception 'changed retry'; end if;
 if (select count(*) from public.garmin_workout_archive)<>3 or (select workout from public.garmin_workout_archive where id=a) is distinct from w or (select workout from public.garmin_workout_archive where id=version_id) is distinct from changed or (select version_of_archive_id from public.garmin_workout_archive where id=version_id) is distinct from a or (select count(*) from public.garmin_training_plan)<>3 then raise exception 'version changed source/history'; end if;
end $$;
reset role;
SQL
echo "Isolated P13.2 deliberate versions, unchanged-copy prevention, idempotency and ACL passed."

# P13.5: private annotations are independent of every source activity and target snapshot.
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/p13_5_fit_pause_review.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if has_table_privilege('anon','public.garmin_fit_pause_review','select,insert,update,delete') or has_table_privilege('authenticated','public.garmin_fit_pause_review','select,insert,update,delete') or not has_table_privilege('service_role','public.garmin_fit_pause_review','select,insert,update,delete') or not (select relrowsecurity from pg_class where oid='public.garmin_fit_pause_review'::regclass) then raise exception 'pause review ACL'; end if;
end $$;
set role service_role;
do $$ declare
 u uuid:='00000000-0000-4000-8000-000000000001'; v uuid:='00000000-0000-4000-8000-000000000002'; old_revision uuid; new_revision uuid; n integer;
begin
 insert into public.garmin_fit_pause_review(user_id,activity_id,lap_index,scope,fit_fingerprint,role) values(u,'123456789',3,'lap',repeat('a',64),'drink'),(v,'123456789',3,'lap',repeat('b',64),'jog'),(u,'123456789',3,'timer-stop',repeat('c',64),'standing');
 select revision into old_revision from public.garmin_fit_pause_review where user_id=u and activity_id='123456789' and lap_index=3 and scope='lap';
 new_revision:=gen_random_uuid();
 update public.garmin_fit_pause_review set role='standing',revision=new_revision where user_id=u and activity_id='123456789' and lap_index=3 and scope='lap' and revision=old_revision;
 update public.garmin_fit_pause_review set role='float' where user_id=u and activity_id='123456789' and lap_index=3 and scope='lap' and revision=old_revision;
 get diagnostics n=row_count;if n<>0 then raise exception 'stale revision write';end if;
 begin update public.garmin_fit_pause_review set role='jog' where user_id=u and scope='timer-stop';raise exception 'invalid timer role accepted';exception when check_violation then null;end;
 delete from public.garmin_fit_pause_review where user_id=u and activity_id='123456789' and lap_index=3 and scope='lap' and revision=new_revision;
 if (select count(*) from public.garmin_fit_pause_review)<>2 or (select role from public.garmin_fit_pause_review where user_id=v) is distinct from 'jog' then raise exception 'pause review owner/scope isolation';end if;
end $$;
reset role;
SQL
echo "Isolated P13.5 private pause annotation ACL, optimistic revisions and owner/scope isolation passed."

# P14: real SQL execution, only in the same disposable local PostgreSQL.
psql -X -v ON_ERROR_STOP=1 <<'SQL'
create table public.garmin_intervals_connection (
 user_id uuid primary key references auth.users(id), updated_at timestamptz not null
);
grant select,update on public.garmin_intervals_connection to service_role;
insert into public.garmin_intervals_connection(user_id,updated_at) values
 ('00000000-0000-4000-8000-000000000001',now()-interval '10 days'),
 ('00000000-0000-4000-8000-000000000002',now()-interval '9 days');
SQL
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/p14_intervals_load_model.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if has_table_privilege('anon','public.garmin_intervals_load_model','select,insert,update,delete')
 or has_table_privilege('authenticated','public.garmin_intervals_load_model','select,insert,update,delete')
 or not has_table_privilege('service_role','public.garmin_intervals_load_model','select,insert,update,delete')
 or has_function_privilege('anon','public.garmin_store_intervals_load_model(uuid,timestamptz,timestamptz,jsonb)','execute')
 or has_function_privilege('authenticated','public.garmin_store_intervals_load_model(uuid,timestamptz,timestamptz,jsonb)','execute')
 or not has_function_privilege('service_role','public.garmin_store_intervals_load_model(uuid,timestamptz,timestamptz,jsonb)','execute')
 or not (select relrowsecurity from pg_class where oid='public.garmin_intervals_load_model'::regclass)
 then raise exception 'P14 ACL'; end if;
end $$;
set role service_role;
do $$
declare
 u uuid:='00000000-0000-4000-8000-000000000001';
 v uuid:='00000000-0000-4000-8000-000000000002';
 g timestamptz; h timestamptz; t timestamptz:=now();
 d date:=(t at time zone 'Europe/Berlin')::date-2;
 rows jsonb;
begin
 select updated_at into g from public.garmin_intervals_connection where user_id=u;
 select updated_at into h from public.garmin_intervals_connection where user_id=v;
 rows:=jsonb_build_array(jsonb_build_object('metric_date',d,'ctl',40,'atl',55));
 if not public.garmin_store_intervals_load_model(u,g,t,rows) then raise exception 'P14 insert'; end if;
 if not public.garmin_store_intervals_load_model(u,g,t,rows) then raise exception 'P14 replay'; end if;
 if not public.garmin_store_intervals_load_model(v,h,t,jsonb_build_array(jsonb_build_object('metric_date',d,'ctl',25,'atl',30))) then raise exception 'P14 second owner insert'; end if;
 if public.garmin_store_intervals_load_model(u,h,t,rows) then raise exception 'P14 cross-generation accepted'; end if;
 if not public.garmin_store_intervals_load_model(u,g,t-interval '1 minute',jsonb_build_array(jsonb_build_object('metric_date',d,'ctl',99,'atl',99))) then raise exception 'P14 stale replay failed'; end if;
 if (select count(*) from public.garmin_intervals_load_model)<>2 or (select ctl from public.garmin_intervals_load_model where user_id=u and connection_generation=g and metric_date=d) is distinct from 40 or (select ctl from public.garmin_intervals_load_model where user_id=v and connection_generation=h and metric_date=d) is distinct from 25 then raise exception 'P14 stale overwrite or duplicate or isolation'; end if;
 if not public.garmin_store_intervals_load_model(u,g,t+interval '1 second',jsonb_build_array(jsonb_build_object('metric_date',d,'ctl',42,'atl',54))) then raise exception 'P14 newer update'; end if;
 if (select ctl from public.garmin_intervals_load_model where user_id=u and connection_generation=g and metric_date=d) is distinct from 42 then raise exception 'P14 newer observation not stored'; end if;
 if public.garmin_store_intervals_load_model(u,g,t,jsonb_build_array(jsonb_build_object('metric_date',(t at time zone 'Europe/Berlin')::date,'ctl',40,'atl',55))) then raise exception 'P14 current day accepted'; end if;
 if public.garmin_store_intervals_load_model(u,g,t,jsonb_build_array(jsonb_build_object('metric_date',d,'ctl',-1,'atl',55))) then raise exception 'P14 invalid CTL accepted'; end if;
 update public.garmin_intervals_connection set updated_at=t where user_id=u;
 if public.garmin_store_intervals_load_model(u,g,t,rows) then raise exception 'P14 disconnected generation accepted'; end if;
 if not public.garmin_store_intervals_load_model(u,t,t,rows) then raise exception 'P14 reconnect insert'; end if;
 if (select count(*) from public.garmin_intervals_load_model where user_id=u and connection_generation=t)<>1 or (select count(*) from public.garmin_intervals_load_model where user_id=v)<>1 then raise exception 'P14 reconnect isolation'; end if;
end $$;
reset role;
SQL
echo "Isolated P14 load-model SQL: ACL, generation, replay, freshness, range and owner isolation passed."

# FW3: no live data, use the same isolated database and roles.
psql -X -v ON_ERROR_STOP=1 <<'SQL'
-- Synthetic database only; called from the isolated PostgreSQL harness.
create schema if not exists auth;
create table if not exists auth.users(id uuid primary key);
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002') on conflict do nothing;
SQL
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/fw3_activity_title_pilot.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if has_table_privilege('anon','public.garmin_activity_title_pilot','select,insert,update,delete')
 or has_table_privilege('authenticated','public.garmin_activity_title_pilot','select,insert,update,delete')
 or has_column_privilege('service_role','public.garmin_activity_title_pilot','requested_at','update')
 or has_column_privilege('service_role','public.garmin_activity_title_pilot','intervals_id','update')
 or has_column_privilege('service_role','public.garmin_activity_title_pilot','enabled','update')
 or has_column_privilege('service_role','public.garmin_activity_title_pilot','connection_generation','update')
 or has_column_privilege('service_role','public.garmin_activity_title_pilot','expires_at','update')
 or has_table_privilege('service_role','public.garmin_activity_title_pilot','insert,delete')
 or not has_column_privilege('service_role','public.garmin_activity_title_pilot','outcome','update')
 or not (select relrowsecurity from pg_class where oid='public.garmin_activity_title_pilot'::regclass)
 or has_function_privilege('anon','public.garmin_activity_title_pilot_claim(uuid,text,timestamptz)','execute')
 or has_function_privilege('authenticated','public.garmin_activity_title_pilot_claim(uuid,text,timestamptz)','execute')
 or not has_function_privilege('service_role','public.garmin_activity_title_pilot_claim(uuid,text,timestamptz)','execute')
 then raise exception 'title pilot ACL'; end if;
end $$;
insert into public.garmin_activity_title_pilot(user_id,intervals_id,activation_day,requested_at,connection_generation,expires_at)
 select user_id,'i701',current_date,now(),updated_at,now()+interval '1 hour' from public.garmin_intervals_connection where user_id='00000000-0000-4000-8000-000000000001';
set role service_role;
do $$ declare t timestamptz; begin
 select requested_at into t from public.garmin_activity_title_pilot where user_id='00000000-0000-4000-8000-000000000001';
 if public.garmin_activity_title_pilot_claim('00000000-0000-4000-8000-000000000001','i701',t) then raise exception 'default disabled claim'; end if;
end $$;
reset role;
update public.garmin_activity_title_pilot set enabled=true,connection_generation=connection_generation-interval '1 second';
set role service_role;
do $$ declare t timestamptz; begin
 select requested_at into t from public.garmin_activity_title_pilot where user_id='00000000-0000-4000-8000-000000000001';
 if public.garmin_activity_title_pilot_claim('00000000-0000-4000-8000-000000000001','i701',t) then raise exception 'stale connection claim'; end if;
end $$;
reset role;
update public.garmin_activity_title_pilot p set connection_generation=c.updated_at,requested_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' from public.garmin_intervals_connection c where p.user_id=c.user_id;
set role service_role;
do $$ declare t timestamptz; begin
 select requested_at into t from public.garmin_activity_title_pilot where user_id='00000000-0000-4000-8000-000000000001';
 if public.garmin_activity_title_pilot_claim('00000000-0000-4000-8000-000000000001','i701',t) then raise exception 'expired claim'; end if;
end $$;
reset role;
update public.garmin_activity_title_pilot set requested_at=now(),expires_at=now()+interval '1 hour';
set role service_role;
do $$
declare u uuid:='00000000-0000-4000-8000-000000000001'; v uuid:='00000000-0000-4000-8000-000000000002'; t timestamptz;
begin
 select requested_at into t from public.garmin_activity_title_pilot where user_id=u;
 if public.garmin_activity_title_pilot_claim(v,'i701',t) or public.garmin_activity_title_pilot_claim(u,'i702',t) or public.garmin_activity_title_pilot_claim(u,'i701',t+interval '1 second') then raise exception 'wrong owner/id/request'; end if;
 if not public.garmin_activity_title_pilot_claim(u,'i701',t) then raise exception 'first claim'; end if;
 if public.garmin_activity_title_pilot_claim(u,'i701',t) then raise exception 'duplicate claim'; end if;
 update public.garmin_activity_title_pilot set outcome='unknown' where user_id=u and attempted_request_at=t;
 if public.garmin_activity_title_pilot_claim(u,'i701',t) then raise exception 'uncertain replay'; end if;
end $$;
reset role;
SQL
echo "Isolated title pilot owner scope, reservation, ACL and uncertain replay passed."
psql -X -v ON_ERROR_STOP=1 <<'SQL'
update public.garmin_activity_title_pilot set intervals_id='auto',requested_at=clock_timestamp(),expires_at=clock_timestamp()+interval '1 hour',attempted_request_at=null,claimed_intervals_id=null,outcome='idle';
set role service_role;
do $$ declare t timestamptz; u uuid:='00000000-0000-4000-8000-000000000001'; begin
 select requested_at into t from public.garmin_activity_title_pilot where user_id=u;
 if public.garmin_activity_title_pilot_claim(u,'auto',t) then raise exception 'invalid auto claim'; end if;
 if not public.garmin_activity_title_pilot_claim(u,'i702',t) then raise exception 'auto claim failed'; end if;
 if public.garmin_activity_title_pilot_claim(u,'i703',t) then raise exception 'second auto claim'; end if;
 if (select claimed_intervals_id from public.garmin_activity_title_pilot where user_id=u) is distinct from 'i702' then raise exception 'claimed identity missing'; end if;
end $$;
reset role;
SQL
echo "Isolated title pilot automatic selection reservation passed."

psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if has_table_privilege('anon','public.garmin_activity_title_sync','select,insert,update,delete')
 or has_table_privilege('authenticated','public.garmin_activity_title_attempt','select,insert,update,delete')
 or has_column_privilege('service_role','public.garmin_activity_title_sync','enabled','update')
 or has_column_privilege('service_role','public.garmin_activity_title_sync','strava_verified_at','update')
 or has_function_privilege('authenticated','public.garmin_activity_title_sync_begin(uuid,timestamptz)','execute')
 or not has_function_privilege('service_role','public.garmin_activity_title_sync_reserve(uuid,timestamptz,uuid,text,text)','execute')
 then raise exception 'automatic title sync ACL'; end if;
end $$;
insert into public.garmin_activity_title_sync(user_id,connection_generation,pilot_requested_at,strava_verified_at,history_start,history_end,history_cursor)
 select user_id,connection_generation,requested_at,clock_timestamp(),'2025-01-01','2025-03-01','2025-01-01' from public.garmin_activity_title_pilot;
set role service_role;
do $$ declare u uuid:='00000000-0000-4000-8000-000000000001'; g timestamptz; begin
 select connection_generation into g from public.garmin_activity_title_sync where user_id=u;
 if public.garmin_activity_title_sync_begin(u,g) is not null then raise exception 'auto default-off'; end if;
end $$;
reset role;
update public.garmin_activity_title_sync set enabled=true;
set role service_role;
do $$ declare u uuid:='00000000-0000-4000-8000-000000000001'; g timestamptz; begin
 select connection_generation into g from public.garmin_activity_title_sync where user_id=u;
 if public.garmin_activity_title_sync_begin(u,g) is not null then raise exception 'auto without confirmed pilot'; end if;
end $$;
reset role;
update public.garmin_activity_title_pilot set outcome='intervals-confirmed',checked_at=clock_timestamp();
update public.garmin_activity_title_sync set strava_verified_at=clock_timestamp();
set role service_role;
do $$ declare u uuid:='00000000-0000-4000-8000-000000000001'; v uuid:='00000000-0000-4000-8000-000000000002'; g timestamptz; l uuid; claim jsonb; h text:=repeat('a',64); begin
 select connection_generation into g from public.garmin_activity_title_sync where user_id=u;
 if public.garmin_activity_title_sync_begin(v,g) is not null then raise exception 'cross owner'; end if;
 if public.garmin_activity_title_sync_begin(u,g-interval '1 second') is not null then raise exception 'stale generation'; end if;
 claim:=public.garmin_activity_title_sync_begin(u,g);l:=(claim->>'lease')::uuid;
 if l is null or public.garmin_activity_title_sync_begin(u,g) is not null then raise exception 'lease failure'; end if;
 if public.garmin_activity_title_sync_reserve(v,g,l,'i702',h) or not public.garmin_activity_title_sync_reserve(u,g,l,'i702',h) or public.garmin_activity_title_sync_reserve(u,g,l,'i703',h) then raise exception 'reservation failure'; end if;
 if not public.garmin_activity_title_sync_finish(u,g,l,'intervals-confirmed',900) then raise exception 'settlement failure'; end if;
 if public.garmin_activity_title_sync_begin(u,g) is not null then raise exception 'cooldown failure'; end if;
end $$;
reset role;
update public.garmin_activity_title_sync set next_allowed_at=clock_timestamp()-interval '1 second';
set role service_role;
do $$ declare u uuid:='00000000-0000-4000-8000-000000000001'; g timestamptz; l uuid; claim jsonb; begin
 select connection_generation into g from public.garmin_activity_title_sync where user_id=u;
 claim:=public.garmin_activity_title_sync_begin(u,g);l:=(claim->>'lease')::uuid;
 if l is null or public.garmin_activity_title_sync_reserve(u,g,l,'i702',repeat('a',64)) then raise exception 'replay accepted'; end if;
 if not public.garmin_activity_title_sync_finish(u,g,l,'window-partial',900) then raise exception 'history cursor settlement'; end if;
 if (select history_cursor from public.garmin_activity_title_sync where user_id=u) is distinct from date '2025-01-31' then raise exception 'history cursor'; end if;
 if (select review_windows from public.garmin_activity_title_sync where user_id=u)<>1 then raise exception 'review count'; end if;
end $$;
reset role;
SQL
echo "Isolated full title sync pilot proof, lease, ACL, replay, history and cooldown passed."
