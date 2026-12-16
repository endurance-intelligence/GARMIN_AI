-- P15.2 candidate. Add fields to the existing private inventory and event
-- preferences. No new product table or separate fueling plan.
begin;
alter table public.garmin_gel_inventory
 add column if not exists custom_kind text not null default 'gel',
 add column if not exists custom_serving_label text not null default 'Portion',
 add column if not exists custom_fluid_ml numeric;
alter table public.garmin_gel_inventory drop constraint if exists p15_custom_portion_values;
alter table public.garmin_gel_inventory add constraint p15_custom_portion_values check (
 custom_kind in ('gel','drink','food','other') and
 char_length(btrim(custom_serving_label)) between 1 and 80 and
 (custom_fluid_ml is null or (custom_fluid_ml>=0 and custom_fluid_ml<=3000)));
-- Unknown carbs must remain NULL instead of requiring a made-up value.
alter table public.garmin_gel_inventory drop constraint if exists custom_or_catalog;
alter table public.garmin_gel_inventory add constraint custom_or_catalog check (
 (catalog_id is not null and custom_brand is null and custom_name is null)
 or (catalog_id is null and custom_brand is not null and custom_name is not null
  and char_length(btrim(custom_brand)) between 1 and 80
  and char_length(btrim(custom_name)) between 2 and 120));
create or replace function public.garmin_valid_passage_portions(value jsonb)
returns boolean language plpgsql immutable security invoker
set search_path=pg_catalog as $$
declare p jsonb; k text; n numeric; ids text[]:=array[]::text[];
begin
 if value is null or jsonb_typeof(value)<>'array' then return false; end if;
 if jsonb_array_length(value)>300 or octet_length(value::text)>100000 then return false; end if;
 for p in select elem from jsonb_array_elements(value) t(elem) loop
  if jsonb_typeof(p)<>'object' or not (p ?& array['id','passageId','productId','quantity','confirmed','reserveConfirmed']) then return false; end if;
  if (select count(*) from jsonb_object_keys(p))<>6 then return false; end if;
  foreach k in array array['id','passageId','productId'] loop
   if jsonb_typeof(p->k) is distinct from 'string' or not (p->>k ~ '^[A-Za-z0-9_-]{1,80}$') then return false; end if;
  end loop;
  if p->>'id'=any(ids) or jsonb_typeof(p->'quantity') is distinct from 'number'
    or jsonb_typeof(p->'confirmed') is distinct from 'boolean'
    or jsonb_typeof(p->'reserveConfirmed') is distinct from 'boolean' then return false; end if;
  n:=(p->>'quantity')::numeric;
  if n<0.001 or n>500 or n<>round(n,3) then return false; end if;
  ids:=array_append(ids,p->>'id');
 end loop;
 return true;
exception when data_exception then return false;
end $$;
revoke all on function public.garmin_valid_passage_portions(jsonb) from public,anon;
grant execute on function public.garmin_valid_passage_portions(jsonb) to authenticated,service_role;
alter table public.garmin_gel_plan_settings add column if not exists passage_portions jsonb not null default '[]'::jsonb,
 add column if not exists additional_own_drink_confirmed boolean not null default false;
alter table public.garmin_gel_plan_settings drop constraint if exists p15_passage_portions_valid;
alter table public.garmin_gel_plan_settings add constraint p15_passage_portions_valid
 check (public.garmin_valid_passage_portions(passage_portions));
-- Existing RLS and authenticated-owner policies are not changed.
commit;
