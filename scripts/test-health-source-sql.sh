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

# Synthetic cloud rejection state (no Vault, credentials or HTTP calls).
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261112173000_garmin_cloud_oauth_backoff.sql" -f "$ROOT/supabase/sql/hotfix_316_cloud_auth_guard.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if has_table_privilege('anon','public.garmin_cloud_backoff','select') or has_table_privilege('authenticated','public.garmin_cloud_backoff','update') or not has_table_privilege('service_role','public.garmin_cloud_backoff','update') then raise exception 'cloud guard ACL'; end if;
end $$;
set role service_role;
update public.garmin_cloud_backoff set auth_rejected_version=4,consecutive_429=1,retry_after=now()+interval '1 hour' where id='garmin';
do $$
begin
 if not exists(select 1 from public.garmin_cloud_backoff where id='garmin' and auth_rejected_version=4 and consecutive_429=1 and retry_after>now()) then raise exception 'independent cooldown'; end if;
 begin
  update public.garmin_cloud_backoff set auth_rejected_version=0 where id='garmin';
  raise exception 'invalid rejected version accepted';
 exception when check_violation then null; end;
end $$;
reset role;
SQL
echo "Isolated cloud rejection state passed."


# P15.1: only synthetic owner/date/name rows. Retain the former RLS policies and
# exercise the additive migration exactly as it will be applied.
psql -X -v ON_ERROR_STOP=1 <<'SQL'
create table public.garmin_race_strategy(
 user_id uuid not null, race_date date not null, race_name text not null,
 fuel_notes text not null default '', updated_at timestamptz not null default now(),
 primary key (user_id,race_date,race_name));
alter table public.garmin_race_strategy enable row level security;
revoke all on public.garmin_race_strategy from public,anon;
grant select,insert,update on public.garmin_race_strategy to authenticated;
create policy route_owner_select on public.garmin_race_strategy for select to authenticated
 using (user_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid);
create policy route_owner_insert on public.garmin_race_strategy for insert to authenticated
 with check (user_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid);
create policy route_owner_update on public.garmin_race_strategy for update to authenticated
 using (user_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid)
 with check (user_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid);
insert into public.garmin_race_strategy(user_id,race_date,race_name,updated_at)
 values('00000000-0000-4000-8000-000000000001','2026-01-01','Fixture','2026-01-01T00:00:00Z'),
       ('00000000-0000-4000-8000-000000000002','2026-01-01','Fixture','2026-01-01T00:00:00Z');
SQL
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/p15_race_passages.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if has_function_privilege('anon','public.garmin_valid_route_passages(jsonb)','execute')
 or not has_function_privilege('authenticated','public.garmin_valid_route_passages(jsonb)','execute')
 or has_table_privilege('anon','public.garmin_race_strategy','select')
 then raise exception 'P15 route ACL'; end if;
 if not (select relrowsecurity from pg_class where oid='public.garmin_race_strategy'::regclass)
 or (select count(*) from pg_policies where schemaname='public' and tablename='garmin_race_strategy')<>3
 then raise exception 'P15 RLS changed'; end if;
 if exists(select 1 from public.garmin_race_strategy where route_passages<>'[]'::jsonb or route_start_offset<>'')
 then raise exception 'P15 legacy defaults'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
do $$
declare p jsonb:='{"id":"out","name":"Fixture station","distanceKm":5,"pauseMinutes":3,"direction":"out","source":"Fixture","availability":"confirmed","opensAt":"2026-01-01T23:00+01:00","closesAt":"2026-01-02T03:00+01:00","water":"water","food":"","logistics":""}';
 q jsonb; n integer;
begin
 q:=p||'{"id":"back","distanceKm":15,"direction":"back"}'::jsonb;
 if not public.garmin_valid_route_passages(jsonb_build_array(p,q))
 or public.garmin_valid_route_passages(jsonb_build_array(p,p))
 or public.garmin_valid_route_passages(jsonb_build_array(p,q||'{"distanceKm":5}'::jsonb))
 or public.garmin_valid_route_passages(jsonb_build_array(p||'{"opensAt":"2026-02-31T23:00+01:00"}'::jsonb))
 or public.garmin_valid_route_passages(jsonb_build_array(p||'{"source":""}'::jsonb))
 or public.garmin_valid_route_passages(jsonb_build_array(p||'{"pauseMinutes":-1}'::jsonb))
 then raise exception 'P15 passage validation'; end if;
 if (select count(*) from public.garmin_race_strategy)<>1 then raise exception 'P15 owner read'; end if;
 update public.garmin_race_strategy set route_passages=jsonb_build_array(p,q),route_start_offset='+01:00',
  updated_at='2026-01-01T00:00:01Z' where race_name='Fixture' and updated_at='2026-01-01T00:00:00Z';
 get diagnostics n = row_count;
 if n<>1 then raise exception 'P15 first CAS'; end if;
 update public.garmin_race_strategy set route_passages='[]' where race_name='Fixture' and updated_at='2026-01-01T00:00:00Z';
 get diagnostics n = row_count;
 if n<>0 then raise exception 'P15 stale CAS overwrote plan'; end if;
 update public.garmin_race_strategy set fuel_notes='legacy write';
 if (select route_passages from public.garmin_race_strategy) is distinct from jsonb_build_array(p,q)
 then raise exception 'P15 legacy writer erased passages'; end if;
 begin
  update public.garmin_race_strategy set route_start_offset='+14:30';
  raise exception 'P15 invalid offset accepted';
 exception when check_violation then null; end;
 begin
  update public.garmin_race_strategy set route_passages=jsonb_build_array(p,p);
  raise exception 'P15 duplicate passage accepted';
 exception when check_violation then null; end;
 update public.garmin_race_strategy set route_passages='[]',route_start_offset='',
  updated_at='2026-01-01T00:00:02Z' where updated_at='2026-01-01T00:00:01Z';
 if (select route_passages from public.garmin_race_strategy)<>'[]'::jsonb then raise exception 'P15 delete readback'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
do $$
begin
 if (select count(*) from public.garmin_race_strategy)<>1 or
 exists(select 1 from public.garmin_race_strategy where user_id='00000000-0000-4000-8000-000000000001')
 or exists(select 1 from public.garmin_race_strategy where route_passages<>'[]'::jsonb or fuel_notes<>'')
 then raise exception 'P15 cross-owner contamination'; end if;
end $$;
reset role;
SQL
echo "Isolated P15 race-passage SQL: ACL, legacy defaults, metadata, optimistic update and owner isolation passed."


# P15.2: additive extensions to synthetic owner-only inventory and settings.
psql -X -v ON_ERROR_STOP=1 <<'SQL'
create table public.garmin_gel_inventory(
 id uuid primary key, user_id uuid not null, catalog_id text, custom_brand text,
 custom_name text, custom_carbs_g numeric, quantity integer not null default 0,
 constraint custom_or_catalog check ((catalog_id is not null and custom_brand is null and custom_name is null)
 or (catalog_id is null and char_length(btrim(custom_brand))>=1 and char_length(btrim(custom_name))>=2 and custom_carbs_g is not null)));
create table public.garmin_gel_plan_settings(user_id uuid not null,race_date date not null,race_name text not null,
 updated_at timestamptz not null default now(),primary key(user_id,race_date,race_name));
alter table public.garmin_gel_inventory enable row level security;
alter table public.garmin_gel_plan_settings enable row level security;
grant select,insert,update on public.garmin_gel_inventory,public.garmin_gel_plan_settings to authenticated;
create policy p152_owned_inventory on public.garmin_gel_inventory for all to authenticated
 using (user_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid)
 with check (user_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid);
create policy p152_owned_settings on public.garmin_gel_plan_settings for all to authenticated
 using (user_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid)
 with check (user_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid);
insert into public.garmin_gel_inventory(id,user_id,custom_brand,custom_name,custom_carbs_g,quantity)
 values('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000001','Fixture','Legacy gel',20,3);
insert into public.garmin_gel_plan_settings(user_id,race_date,race_name)
 values('00000000-0000-4000-8000-000000000001','2026-01-01','Fixture');
SQL
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/p15_fuel_portions.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if has_function_privilege('anon','public.garmin_valid_passage_portions(jsonb)','execute')
 or not has_function_privilege('authenticated','public.garmin_valid_passage_portions(jsonb)','execute')
 or has_table_privilege('anon','public.garmin_gel_inventory','select')
 then raise exception 'P15.2 ACL'; end if;
 if exists(select 1 from public.garmin_gel_inventory where custom_kind<>'gel' or custom_fluid_ml is not null)
 or exists(select 1 from public.garmin_gel_plan_settings where passage_portions<>'[]'::jsonb)
 then raise exception 'P15.2 legacy defaults'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
do $$
declare p jsonb:='{"id":"fixture","passageId":"point","productId":"00000000-0000-4000-8000-000000000022","quantity":0.5,"confirmed":true,"reserveConfirmed":false}';
begin
 insert into public.garmin_gel_inventory(id,user_id,custom_brand,custom_name,custom_kind,custom_serving_label,custom_fluid_ml,quantity)
 values('00000000-0000-4000-8000-000000000023','00000000-0000-4000-8000-000000000001','Fixture','Unknown drink','drink','500 ml',500,2);
 if not public.garmin_valid_passage_portions(jsonb_build_array(p))
 or public.garmin_valid_passage_portions(jsonb_build_array(p,p))
 or public.garmin_valid_passage_portions(jsonb_build_array(p||'{"quantity":0}'::jsonb))
 or public.garmin_valid_passage_portions(jsonb_build_array(p||'{"confirmed":"true"}'::jsonb))
 then raise exception 'P15.2 invalid portion'; end if;
 update public.garmin_gel_plan_settings set passage_portions=jsonb_build_array(p);
 if (select passage_portions from public.garmin_gel_plan_settings)<>jsonb_build_array(p)
 or (select quantity from public.garmin_gel_inventory where id='00000000-0000-4000-8000-000000000022')<>3
 or (select custom_carbs_g from public.garmin_gel_inventory where id='00000000-0000-4000-8000-000000000023') is not null
 then raise exception 'P15.2 readback, unknown value or stock modified'; end if;
 update public.garmin_gel_plan_settings set passage_portions='[]';
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
do $$
begin
 if exists(select 1 from public.garmin_gel_inventory) or exists(select 1 from public.garmin_gel_plan_settings) then raise exception 'P15.2 owner isolation'; end if;
end $$;
reset role;
SQL
echo "Isolated P15.2 inventory and portions: legacy, ACL, unknown values, plan readback and stock isolation passed."


# P15.2 actual-intake review is private, revision-based and independent of plan and stock.
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/p15_actual_fuel_review.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if not (select relrowsecurity from pg_class where oid='public.garmin_fuel_actual_review'::regclass)
 or has_table_privilege('anon','public.garmin_fuel_actual_review','select')
 or has_table_privilege('authenticated','public.garmin_fuel_actual_review','select')
 or has_table_privilege('authenticated','public.garmin_fuel_actual_review','insert')
 or has_function_privilege('anon','public.garmin_valid_actual_fuel(jsonb)','execute')
 or has_function_privilege('authenticated','public.garmin_valid_actual_fuel(jsonb)','execute')
 or not has_table_privilege('service_role','public.garmin_fuel_actual_review','select')
 or not has_table_privilege('service_role','public.garmin_fuel_actual_review','update')
 then raise exception 'P15 actual review ACL'; end if;
end $$;
set role service_role;
do $$
declare p jsonb:='{"id":"fixture","product":{"id":"g1","name":"Fixture drink","unit":"500 ml","kind":"drink","carbsG":40,"sodiumMg":null,"caffeineMg":0,"fluidMl":500},"quantity":0.5,"tolerance":"good","note":"Fixture"}';
 a uuid:='00000000-0000-4000-8000-000000000001'; b uuid:='00000000-0000-4000-8000-000000000002';
 v uuid; v2 uuid; n integer;
begin
 if not public.garmin_valid_actual_fuel(jsonb_build_array(p))
 or public.garmin_valid_actual_fuel(jsonb_build_array(p,p))
 or public.garmin_valid_actual_fuel(jsonb_build_array(p||'{"quantity":0}'::jsonb))
 or public.garmin_valid_actual_fuel(jsonb_build_array(p||'{"quantity":0.0001}'::jsonb))
 or public.garmin_valid_actual_fuel(jsonb_build_array(p||'{"tolerance":"invalid"}'::jsonb))
 or public.garmin_valid_actual_fuel(jsonb_build_array(p||'{"product":null}'::jsonb))
 or public.garmin_valid_actual_fuel(jsonb_build_array(jsonb_set(p,'{product,sodiumMg}','"unknown"'::jsonb)))
 or public.garmin_valid_actual_fuel(jsonb_build_array(jsonb_set(p,'{product,carbsG}','251'::jsonb)))
 or public.garmin_valid_actual_fuel(jsonb_build_array(jsonb_set(p,'{product,stock}','5'::jsonb)))
 then raise exception 'P15 actual review validation'; end if;
 insert into public.garmin_fuel_actual_review(user_id,activity_id,entries) values(a,'12345',jsonb_build_array(p)) returning revision into v;
 insert into public.garmin_fuel_actual_review(user_id,activity_id,entries) values(b,'12345','[]');
 if (select entries from public.garmin_fuel_actual_review where user_id=a and activity_id='12345')<>jsonb_build_array(p)
 or exists(select 1 from public.garmin_fuel_actual_review where user_id=b and entries<>'[]')
 then raise exception 'P15 actual review readback/owner scope'; end if;
 update public.garmin_fuel_actual_review set entries='[]',revision=gen_random_uuid()
  where user_id=a and activity_id='12345' and revision=v returning revision into v2;
 if v2=v or v2 is null then raise exception 'P15 actual revision'; end if;
 update public.garmin_fuel_actual_review set entries=jsonb_build_array(p)
  where user_id=a and activity_id='12345' and revision=v;
 get diagnostics n = row_count;
 if n<>0 or exists(select 1 from public.garmin_fuel_actual_review where entries<>'[]')
 then raise exception 'P15 actual stale revision resurrected review'; end if;
end $$;
reset role;
do $$
begin
 if (select quantity from public.garmin_gel_inventory where id='00000000-0000-4000-8000-000000000022')<>3
 or exists(select 1 from public.garmin_gel_plan_settings where passage_portions<>'[]')
 then raise exception 'P15 actual review changed inventory or plan'; end if;
end $$;
SQL
echo "Isolated P15.2 actual review: strict validation, private ACL, owner scope, revision, clear and independent stock/plan passed."

# P15.3: private cockpit snapshots, revision and conflict-preserving reset.
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/p15_race_cockpit.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if not (select relrowsecurity from pg_class where oid='public.garmin_race_cockpit'::regclass)
 or has_table_privilege('anon','public.garmin_race_cockpit','select')
 or has_table_privilege('authenticated','public.garmin_race_cockpit','select')
 or has_table_privilege('authenticated','public.garmin_race_cockpit','update')
 or has_function_privilege('authenticated','public.garmin_valid_cockpit_snapshot(jsonb)','execute')
 or not has_table_privilege('service_role','public.garmin_race_cockpit','update')
 then raise exception 'P15 cockpit ACL'; end if;
end $$;
set role service_role;
do $$
declare s jsonb:='{"version":1,"raceDate":"2026-01-01","raceName":"Fixture race","planSignature":"[[1,5,\"out\",false],[2,10,null,true]]","total":2,"startTime":"06:00","marks":{"1":{"arrivalMinutes":20,"departureMinutes":22}},"runnerCompleted":1,"runnerTapAt":1000,"fuelMarks":{"1":"different"}}';
 reset_state jsonb;
 a uuid:='00000000-0000-4000-8000-000000000001'; b uuid:='00000000-0000-4000-8000-000000000002';
 v uuid; v2 uuid; n integer;
begin
 reset_state:=s||'{"marks":{},"runnerCompleted":0,"runnerTapAt":null,"fuelMarks":{}}';
 if not public.garmin_valid_cockpit_snapshot(s)
 or not public.garmin_valid_cockpit_snapshot(reset_state)
 or public.garmin_valid_cockpit_snapshot(s||'{"marks":{"2":{"arrivalMinutes":10}}}')
 or public.garmin_valid_cockpit_snapshot(s||'{"marks":{"1":{"arrivalMinutes":20},"2":{"arrivalMinutes":10}}}')
 or public.garmin_valid_cockpit_snapshot(s||'{"marks":{"1":{"arrivalMinutes":20},"2":{"arrivalMinutes":30,"departureMinutes":35}}}')
 or public.garmin_valid_cockpit_snapshot(s||'{"runnerCompleted":0}')
 or public.garmin_valid_cockpit_snapshot(s||'{"startTime":"26:30"}')
 or public.garmin_valid_cockpit_snapshot(s||'{"raceDate":"2026-02-31"}')
 or public.garmin_valid_cockpit_snapshot(s||'{"unknown":true}')
 or public.garmin_valid_cockpit_snapshot(s||'{"planSignature":"[[1,10,null,false],[2,5,null,true]]"}')
 then raise exception 'P15 cockpit validation'; end if;
 insert into public.garmin_race_cockpit(user_id,race_date,race_name,goal_id,snapshot)
 values(a,'2026-01-01','Fixture race','primary',s) returning revision into v;
 insert into public.garmin_race_cockpit(user_id,race_date,race_name,goal_id,snapshot)
 values(b,'2026-01-01','Fixture race','primary',reset_state);
 insert into public.garmin_race_cockpit(user_id,race_date,race_name,goal_id,snapshot)
 values(a,'2026-01-01','Other race','primary',reset_state||'{"raceName":"Other race"}');
 if (select snapshot from public.garmin_race_cockpit where user_id=a and race_name='Fixture race')<>s
 or (select snapshot from public.garmin_race_cockpit where user_id=b and race_name='Fixture race')<>reset_state
 then raise exception 'P15 cockpit owner/event scope'; end if;
 update public.garmin_race_cockpit set snapshot=reset_state,revision=gen_random_uuid()
 where user_id=a and race_date='2026-01-01' and race_name='Fixture race' and revision=v returning revision into v2;
 if v2=v or v2 is null then raise exception 'P15 cockpit reset revision'; end if;
 update public.garmin_race_cockpit set snapshot=s where user_id=a and race_date='2026-01-01' and race_name='Fixture race' and revision=v;
 get diagnostics n = row_count;
 if n<>0 or (select snapshot from public.garmin_race_cockpit where user_id=a and race_name='Fixture race')<>reset_state
 then raise exception 'P15 cockpit stale revision restored old state'; end if;
end $$;
reset role;
SQL
echo "Isolated P15.3 cockpit: strict chronology, private ACL, owner/event isolation, confirmed reset and stale revision rejection passed."

# P15.4 availability is private and independent of existing context, actuals and plans.
psql -X -v ON_ERROR_STOP=1 -f "$ROOT/supabase/sql/p15_flexible_weeks.sql" >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if not (select relrowsecurity from pg_class where oid='public.garmin_coach_flexible_weeks'::regclass)
 or has_table_privilege('anon','public.garmin_coach_flexible_weeks','select')
 or has_table_privilege('authenticated','public.garmin_coach_flexible_weeks','update')
 or has_table_privilege('authenticated','public.garmin_coach_flexible_weeks','select')
 or has_function_privilege('authenticated','public.garmin_valid_flexible_week(jsonb,date)','execute')
 or not has_table_privilege('service_role','public.garmin_coach_flexible_weeks','update')
 then raise exception 'P15 flexible availability ACL'; end if;
end $$;
set role service_role;
do $$
declare s jsonb:='{"weekStart":"2026-01-05","targetKm":42.1,"days":[{"date":"2026-01-08","start":"17:00","end":"17:35","maxMinutes":40}]}';
 a uuid:='00000000-0000-4000-8000-000000000001'; b uuid:='00000000-0000-4000-8000-000000000002';
 v uuid; v2 uuid; n integer;
begin
 if not public.garmin_valid_flexible_week(s,'2026-01-05')
 or public.garmin_valid_flexible_week(s,'2026-01-06')
 or public.garmin_valid_flexible_week(s||'{"unknown":true}','2026-01-05')
 or public.garmin_valid_flexible_week(s||'{"targetKm":42.123}','2026-01-05')
 or public.garmin_valid_flexible_week(jsonb_set(s,'{days,0,end}','"16:00"'),'2026-01-05')
 or public.garmin_valid_flexible_week(jsonb_set(s,'{days,0,date}','"2026-01-12"'),'2026-01-05')
 or public.garmin_valid_flexible_week(jsonb_set(s,'{days,0,maxMinutes}','9'),'2026-01-05')
 or public.garmin_valid_flexible_week(jsonb_set(s,'{days}',(s->'days')||(s->'days')),'2026-01-05')
 then raise exception 'P15 flexible preference validation'; end if;
 insert into public.garmin_coach_flexible_weeks(user_id,week_start,settings)
 values(a,'2026-01-05',s) returning revision into v;
 insert into public.garmin_coach_flexible_weeks(user_id,week_start,settings)
 values(b,'2026-01-05',s||'{"targetKm":null}');
 if (select settings from public.garmin_coach_flexible_weeks where user_id=a and week_start='2026-01-05')<>s
 or (select settings from public.garmin_coach_flexible_weeks where user_id=b and week_start='2026-01-05')<>(s||'{"targetKm":null}')
 then raise exception 'P15 flexible owner scope'; end if;
 update public.garmin_coach_flexible_weeks set settings=null,revision=gen_random_uuid()
 where user_id=a and week_start='2026-01-05' and revision=v returning revision into v2;
 if v2=v or v2 is null then raise exception 'P15 flexible reset revision'; end if;
 update public.garmin_coach_flexible_weeks set settings=s where user_id=a and week_start='2026-01-05' and revision=v;
 get diagnostics n = row_count;
 if n<>0 or exists(select 1 from public.garmin_coach_flexible_weeks where user_id=a and settings is not null)
 or not exists(select 1 from public.garmin_coach_flexible_weeks where user_id=b and settings is not null)
 then raise exception 'P15 flexible stale revision or owner mix'; end if;
end $$;
reset role;
SQL
echo "Isolated P15.4: strict week/window validation, service-only ACL, independent owner rows and conflict-safe reset passed."
