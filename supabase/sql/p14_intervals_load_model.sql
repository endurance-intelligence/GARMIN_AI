-- Provider-calculated historical load states, separate from measurements.
create table if not exists public.garmin_intervals_load_model (
 user_id uuid not null references auth.users(id) on delete cascade,
 connection_generation timestamptz not null,
 metric_date date not null,
 ctl double precision not null check(ctl>=0 and ctl<=1000),
 atl double precision not null check(atl>=0 and atl<=1500),
 observed_at timestamptz not null,
 primary key(user_id,connection_generation,metric_date)
);
alter table public.garmin_intervals_load_model enable row level security;
revoke all on public.garmin_intervals_load_model from public,anon,authenticated;
grant select,insert,update,delete on public.garmin_intervals_load_model to service_role;
create or replace function public.garmin_store_intervals_load_model(p_user_id uuid,p_generation timestamptz,p_observed_at timestamptz,p_rows jsonb)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if p_user_id is null or p_generation is null or p_observed_at is null or p_observed_at>now()+interval '5 minutes' or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>31 then return false; end if;
 perform 1 from public.garmin_intervals_connection where user_id=p_user_id and updated_at=p_generation for share;
 if not found then return false; end if;
 if exists(select 1 from jsonb_to_recordset(p_rows) as x(metric_date date,ctl double precision,atl double precision) where x.metric_date is null or x.metric_date >= (p_observed_at at time zone 'Europe/Berlin')::date or x.metric_date < (p_observed_at at time zone 'Europe/Berlin')::date-31 or x.ctl is null or x.atl is null or not(x.ctl between 0 and 1000 and x.atl between 0 and 1500)) then return false; end if;
 insert into public.garmin_intervals_load_model(user_id,connection_generation,metric_date,ctl,atl,observed_at)
 select p_user_id,p_generation,x.metric_date,x.ctl,x.atl,p_observed_at from jsonb_to_recordset(p_rows) as x(metric_date date,ctl double precision,atl double precision)
 on conflict(user_id,connection_generation,metric_date) do update set ctl=excluded.ctl,atl=excluded.atl,observed_at=excluded.observed_at
 where excluded.observed_at>garmin_intervals_load_model.observed_at;
 return true;
end $$;
revoke all on function public.garmin_store_intervals_load_model(uuid,timestamptz,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.garmin_store_intervals_load_model(uuid,timestamptz,timestamptz,jsonb) to service_role;
