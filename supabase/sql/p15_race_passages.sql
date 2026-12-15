-- P15 additive candidate; apply only after the combined release gates.
-- Reuse the existing owner/date/name strategy row and its existing RLS.
begin;
create or replace function public.garmin_valid_route_passages(value jsonb)
returns boolean language plpgsql immutable security invoker
set search_path = pg_catalog
as $$
declare p jsonb; k text; id text; km numeric; pause numeric;
 ids text[] := array[]::text[]; distances numeric[] := array[]::numeric[];
 opens text; closes text;
begin
 if value is null or jsonb_typeof(value) <> 'array' then return false; end if;
 if jsonb_array_length(value)>100 or octet_length(value::text)>250000 then return false; end if;
 for p in select elem from jsonb_array_elements(value) as t(elem) loop
  if jsonb_typeof(p)<>'object' then return false; end if;
  if not (p ?& array['id','name','distanceKm','pauseMinutes','direction','source','availability','opensAt','closesAt','water','food','logistics']) then return false; end if;
  if (select count(*) from jsonb_object_keys(p))<>12 then return false; end if;
  foreach k in array array['id','name','direction','source','availability','opensAt','closesAt','water','food','logistics'] loop
   if jsonb_typeof(p->k) is distinct from 'string' then return false; end if;
  end loop;
  if jsonb_typeof(p->'distanceKm') is distinct from 'number' or jsonb_typeof(p->'pauseMinutes') is distinct from 'number' then return false; end if;
  id:=p->>'id'; km:=(p->>'distanceKm')::numeric; pause:=(p->>'pauseMinutes')::numeric;
  if id !~ '^[A-Za-z0-9_-]{1,64}$' or id=any(ids) or km=any(distances)
   or km<0.001 or km>=500 or pause<0 or pause>1440
   or km<>round(km,3) or pause<>round(pause,3) then return false; end if;
  if char_length(p->>'name')>100 or btrim(p->>'name')=''
   or char_length(p->>'direction')>100 or char_length(p->>'source')>250
   or char_length(p->>'water')>150 or char_length(p->>'food')>250
   or char_length(p->>'logistics')>250
   or p->>'availability' not in ('unknown','confirmed','unavailable')
   or (p->>'availability'='confirmed' and btrim(p->>'source')='') then return false; end if;
  opens:=p->>'opensAt'; closes:=p->>'closesAt';
  if opens<>'' or closes<>'' then
   if opens !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9](Z|[+-](0[0-9]|1[0-3]):[0-5][0-9]|[+-]14:00)$'
   or closes !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9](Z|[+-](0[0-9]|1[0-3]):[0-5][0-9]|[+-]14:00)$' then return false; end if;
   if closes::timestamptz<=opens::timestamptz then return false; end if;
  end if;
  ids:=array_append(ids,id);distances:=array_append(distances,km);
 end loop;
 return true;
exception when data_exception then return false;
end;
$$;
revoke all on function public.garmin_valid_route_passages(jsonb) from public, anon;
grant execute on function public.garmin_valid_route_passages(jsonb) to authenticated, service_role;
alter table public.garmin_race_strategy
 add column if not exists route_passages jsonb not null default '[]'::jsonb,
 add column if not exists route_start_offset text not null default '';
alter table public.garmin_race_strategy drop constraint if exists garmin_route_start_offset_valid;
alter table public.garmin_race_strategy add constraint garmin_route_start_offset_valid
 check (route_start_offset='' or route_start_offset ~ '^(Z|[+-](0[0-9]|1[0-3]):[0-5][0-9]|[+-]14:00)
alter table public.garmin_race_strategy drop constraint if exists garmin_route_passages_valid;
alter table public.garmin_race_strategy add constraint garmin_route_passages_valid
 check (public.garmin_valid_route_passages(route_passages));
-- No new table, grants to anonymous users, external API writes, or row backfills.
commit;
);
alter table public.garmin_race_strategy drop constraint if exists garmin_route_passages_valid;
alter table public.garmin_race_strategy add constraint garmin_route_passages_valid
 check (public.garmin_valid_route_passages(route_passages));
-- No new table, grants to anonymous users, external API writes, or row backfills.
commit;
