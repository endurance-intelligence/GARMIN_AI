-- Paket 15.4 candidate. One private, revisioned temporary preference per owner/ISO week.
-- No training plan, existing block, provider or health data is rewritten.
begin;
create or replace function public.garmin_valid_flexible_week(value jsonb, week_start date)
returns boolean language plpgsql immutable security invoker set search_path=pg_catalog as $$
declare d jsonb; day date; seen date[]:='{}'; n numeric; st text; en text;
begin
 if value is null then return true; end if;
 if jsonb_typeof(value) is distinct from 'object' or octet_length(value::text)>4000 or
 not(value ?& array['weekStart','targetKm','days']) or (select count(*) from jsonb_object_keys(value))<>3 then return false; end if;
 if jsonb_typeof(value->'weekStart') is distinct from 'string' or value->>'weekStart'<>to_char(week_start,'YYYY-MM-DD') or extract(isodow from week_start)<>1 then return false; end if;
 if jsonb_typeof(value->'targetKm')<>'null' then
  if jsonb_typeof(value->'targetKm') is distinct from 'number' then return false; end if;
  n:=(value->>'targetKm')::numeric;
  if n<0 or n>250 or n<>round(n,1) then return false; end if;
 end if;
 if jsonb_typeof(value->'days') is distinct from 'array' or jsonb_array_length(value->'days')>7 then return false; end if;
 for d in select elem from jsonb_array_elements(value->'days') q(elem) loop
  if jsonb_typeof(d) is distinct from 'object' or not(d ?& array['date','start','end','maxMinutes']) or (select count(*) from jsonb_object_keys(d))<>4 then return false; end if;
  if jsonb_typeof(d->'date') is distinct from 'string' or d->>'date' !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
  day:=(d->>'date')::date;
  if to_char(day,'YYYY-MM-DD')<>d->>'date' or day<week_start or day>week_start+6 or day=any(seen) then return false; end if;
  seen:=array_append(seen,day);
  if jsonb_typeof(d->'start')='null' and jsonb_typeof(d->'end')='null' then
   if jsonb_typeof(d->'maxMinutes')='null' then return false; end if;
  else
   if jsonb_typeof(d->'start') is distinct from 'string' or jsonb_typeof(d->'end') is distinct from 'string' then return false; end if;
   st:=d->>'start'; en:=d->>'end';
   if st !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or en !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or en<=st then return false; end if;
  end if;
  if jsonb_typeof(d->'maxMinutes')<>'null' then
   if jsonb_typeof(d->'maxMinutes') is distinct from 'number' then return false; end if;
   n:=(d->>'maxMinutes')::numeric;
   if n<>trunc(n) or n<10 or n>600 then return false; end if;
  end if;
 end loop;
 return true;
exception when data_exception then return false;
end $$;
revoke all on function public.garmin_valid_flexible_week(jsonb,date) from public,anon,authenticated;
grant execute on function public.garmin_valid_flexible_week(jsonb,date) to service_role;
create table if not exists public.garmin_coach_flexible_weeks(
 user_id uuid not null references auth.users(id) on delete cascade,
 week_start date not null check(extract(isodow from week_start)=1),
 settings jsonb check(settings is null or (jsonb_typeof(settings)='object' and public.garmin_valid_flexible_week(settings,week_start))),
 revision uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default now(),
 primary key(user_id,week_start)
);
alter table public.garmin_coach_flexible_weeks enable row level security;
revoke all on public.garmin_coach_flexible_weeks from public,anon,authenticated,service_role;
grant select,insert,update on public.garmin_coach_flexible_weeks to service_role;
commit;
