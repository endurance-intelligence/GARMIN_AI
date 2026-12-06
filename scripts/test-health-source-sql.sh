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
