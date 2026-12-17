-- P15.2 candidate: athlete-confirmed actual intake, not plan or inventory.
-- Only verified owner session Edge API uses this table. Empty arrays retain
-- a revision tombstone so a stale device cannot resurrect deleted intake.
begin;
create or replace function public.garmin_valid_actual_fuel(value jsonb)
returns boolean language plpgsql immutable security invoker
set search_path=pg_catalog as $$
declare e jsonb; p jsonb; k text; n numeric; lim numeric; ids text[]:=array[]::text[];
begin
 if value is null or jsonb_typeof(value)<>'array' then return false; end if;
 if jsonb_array_length(value)>300 or octet_length(value::text)>260000 then return false; end if;
 for e in select elem from jsonb_array_elements(value) t(elem) loop
  if jsonb_typeof(e)<>'object' or not (e ?& array['id','product','quantity','tolerance','note']) then return false; end if;
  if (select count(*) from jsonb_object_keys(e))<>5 then return false; end if;
  if jsonb_typeof(e->'id') is distinct from 'string' or e->>'id' !~ '^[A-Za-z0-9_-]{1,80}$'
   or e->>'id'=any(ids) or jsonb_typeof(e->'quantity') is distinct from 'number'
   or jsonb_typeof(e->'tolerance') is distinct from 'string' or e->>'tolerance' not in ('unknown','good','watch','bad')
   or jsonb_typeof(e->'note') is distinct from 'string' or char_length(e->>'note')>300 then return false; end if;
  n:=(e->>'quantity')::numeric;
  if n<0.001 or n>500 or n<>round(n,3) then return false; end if;
  p:=e->'product';
  if jsonb_typeof(p)<>'object' or not (p ?& array['id','name','unit','kind','carbsG','sodiumMg','caffeineMg','fluidMl']) then return false; end if;
  if (select count(*) from jsonb_object_keys(p))<>8 then return false; end if;
  if jsonb_typeof(p->'id') is distinct from 'string' or p->>'id' !~ '^[A-Za-z0-9_-]{1,80}$'
   or jsonb_typeof(p->'name') is distinct from 'string' or char_length(btrim(p->>'name'))<1 or char_length(p->>'name')>200
   or jsonb_typeof(p->'unit') is distinct from 'string' or char_length(btrim(p->>'unit'))<1 or char_length(p->>'unit')>80
   or jsonb_typeof(p->'kind') is distinct from 'string' or p->>'kind' not in ('gel','drink','food','other') then return false; end if;
  foreach k in array array['carbsG','sodiumMg','caffeineMg','fluidMl'] loop
   if jsonb_typeof(p->k)='null' then continue; end if;
   if jsonb_typeof(p->k) is distinct from 'number' then return false; end if;
   lim:=case k when 'carbsG' then 250 when 'caffeineMg' then 500 else 3000 end;
   n:=(p->>k)::numeric;
   if n<0 or n>lim then return false; end if;
  end loop;
  ids:=array_append(ids,e->>'id');
 end loop;
 return true;
exception when data_exception then return false;
end $$;
revoke all on function public.garmin_valid_actual_fuel(jsonb) from public,anon,authenticated;
grant execute on function public.garmin_valid_actual_fuel(jsonb) to service_role;
create table if not exists public.garmin_fuel_actual_review(
 user_id uuid not null references auth.users(id) on delete cascade,
 activity_id text not null check(activity_id ~ '^[0-9]{5,20}$'),
 entries jsonb not null default '[]'::jsonb check(public.garmin_valid_actual_fuel(entries)),
 revision uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default now(),
 primary key(user_id,activity_id)
);
alter table public.garmin_fuel_actual_review enable row level security;
revoke all on table public.garmin_fuel_actual_review from public,anon,authenticated,service_role;
grant select,insert,update on table public.garmin_fuel_actual_review to service_role;
commit;
