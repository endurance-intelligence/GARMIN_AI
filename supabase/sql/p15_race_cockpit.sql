-- P15.3 candidate, no production changes during development.
-- Canonical event identity uses the same owner/date/name as the saved strategy;
-- current portfolio goal ID is checked by the owner API on every request.
begin;
create or replace function public.garmin_valid_cockpit_snapshot(value jsonb)
returns boolean language plpgsql immutable security invoker
set search_path=pg_catalog as $$
declare n numeric; shape jsonb; e jsonb; k text; idx integer; previous numeric:=0; i integer:=0; t numeric; previous_time numeric:=0; mark jsonb;
begin
 if value is null or jsonb_typeof(value)<>'object' or octet_length(value::text)>150000 then return false; end if;
 if not(value ?& array['version','raceDate','raceName','planSignature','total','startTime','marks','runnerCompleted','runnerTapAt','fuelMarks']) or
 (select count(*) from jsonb_object_keys(value))<>10 then return false; end if;
 if value->'version'<>'1'::jsonb or jsonb_typeof(value->'raceDate')<>'string' or value->>'raceDate' !~ '^\d{4}-\d{2}-\d{2}$' or
  jsonb_typeof(value->'raceName')<>'string' or char_length(btrim(value->>'raceName')) not between 1 and 100 or
  jsonb_typeof(value->'planSignature')<>'string' or char_length(value->>'planSignature')>60000 or
  jsonb_typeof(value->'total')<>'number' or jsonb_typeof(value->'runnerCompleted')<>'number' or
  jsonb_typeof(value->'startTime')<>'string' or (value->>'startTime'<>'' and value->>'startTime' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') or
  jsonb_typeof(value->'marks')<>'object' or jsonb_typeof(value->'fuelMarks')<>'object'
 then return false; end if;
 if to_char((value->>'raceDate')::date,'YYYY-MM-DD')<>value->>'raceDate' then return false; end if;
 n:=(value->>'total')::numeric;
 if n<>trunc(n) or n<1 or n>500 then return false; end if;
 t:=(value->>'runnerCompleted')::numeric;
 if t<>trunc(t) or t<0 or t>n then return false; end if;
 if jsonb_typeof(value->'runnerTapAt')<>'null' then
  if jsonb_typeof(value->'runnerTapAt')<>'number' then return false; end if;
  t:=(value->>'runnerTapAt')::numeric;
  if t<>trunc(t) or t<0 or t>9007199254740991 then return false; end if;
 end if;
 shape:=(value->>'planSignature')::jsonb;
 if jsonb_typeof(shape)<>'array' or jsonb_array_length(shape)<>n then return false; end if;
 for e in select elem from jsonb_array_elements(shape) q(elem) loop
  i:=i+1;
  if jsonb_typeof(e)<>'array' or jsonb_array_length(e)<>4 or e->0<>to_jsonb(i) or jsonb_typeof(e->1)<>'number' or
   (jsonb_typeof(e->2)<>'null' and (jsonb_typeof(e->2)<>'string' or e->>2 !~ '^[A-Za-z0-9_-]{1,80}$')) or
   e->3<>to_jsonb(i=n) then return false; end if;
  t:=(e->>1)::numeric;
  if t<=previous or t>500 then return false; end if;
  previous:=t;
 end loop;
 for k in select jsonb_object_keys(value->'marks') loop
  if k !~ '^[1-9][0-9]{0,2}$' or k::integer>n then return false; end if;
 end loop;
 i:=0;
 for k,mark in select key,val from jsonb_each(value->'marks') e(key,val) order by key::integer loop
  i:=i+1;idx:=k::integer;
  if idx<>i or jsonb_typeof(mark)<>'object' or not(mark?'arrivalMinutes') or
    exists(select 1 from jsonb_object_keys(mark) v where v not in ('arrivalMinutes','departureMinutes')) or
    jsonb_typeof(mark->'arrivalMinutes')<>'number' then return false; end if;
  t:=(mark->>'arrivalMinutes')::numeric;
  if t<>trunc(t) or t<previous_time or t>2880 then return false; end if;
  previous_time:=t;
  if mark?'departureMinutes' then
   if idx=n or jsonb_typeof(mark->'departureMinutes')<>'number' then return false; end if;
   t:=(mark->>'departureMinutes')::numeric;
   if t<>trunc(t) or t<previous_time or t>2880 then return false; end if;
   previous_time:=t;
  end if;
 end loop;
 for k,e in select key,val from jsonb_each(value->'fuelMarks') q(key,val) loop
  if k !~ '^[1-9][0-9]{0,2}$' or k::integer>(value->>'runnerCompleted')::numeric or
   jsonb_typeof(e)<>'string' or e#>>'{}' not in ('planned','different','skipped') then return false; end if;
 end loop;
 return true;
exception when data_exception then return false;
end $$;
revoke all on function public.garmin_valid_cockpit_snapshot(jsonb) from public,anon,authenticated;
grant execute on function public.garmin_valid_cockpit_snapshot(jsonb) to service_role;
create table if not exists public.garmin_race_cockpit(
 user_id uuid not null references auth.users(id) on delete cascade,
 race_date date not null,
 race_name text not null check(char_length(btrim(race_name)) between 1 and 100),
 goal_id text not null check(goal_id='primary' or goal_id ~ '^[0-9a-fA-F-]{36}$'),
 snapshot jsonb not null check(public.garmin_valid_cockpit_snapshot(snapshot)),
 revision uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default now(),
 check(snapshot->>'raceDate'=race_date::text and snapshot->>'raceName'=race_name),
 primary key(user_id,race_date,race_name)
);
alter table public.garmin_race_cockpit enable row level security;
revoke all on public.garmin_race_cockpit from public,anon,authenticated,service_role;
grant select,insert,update on public.garmin_race_cockpit to service_role;
commit;
