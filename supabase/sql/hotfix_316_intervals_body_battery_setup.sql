-- Explicit owner/admin-approved configuration of one private Intervals field.
-- No data writes at Intervals, no Garmin calls, no recurring configuration writes.
create table if not exists public.garmin_intervals_body_battery_setup(
 id boolean primary key default true check(id),
 requested_at timestamptz,
 attempted_request_at timestamptz,
 outcome text not null default 'idle' check(outcome in ('idle','running','existing','created','blocked')),
 checked_at timestamptz
);
alter table public.garmin_intervals_body_battery_setup enable row level security;
revoke all on public.garmin_intervals_body_battery_setup from public,anon,authenticated,service_role;
grant select on public.garmin_intervals_body_battery_setup to service_role;
grant update(attempted_request_at,outcome,checked_at) on public.garmin_intervals_body_battery_setup to service_role;
insert into public.garmin_intervals_body_battery_setup(id) values(true) on conflict do nothing;
create or replace function public.garmin_intervals_body_battery_setup_claim()
returns timestamptz language sql security invoker set search_path='' as $$
 update public.garmin_intervals_body_battery_setup
 set attempted_request_at=requested_at,outcome='running',checked_at=clock_timestamp()
 where id and requested_at is not null and requested_at is distinct from attempted_request_at
 returning attempted_request_at;
$$;
revoke all on function public.garmin_intervals_body_battery_setup_claim() from public,anon,authenticated;
grant execute on function public.garmin_intervals_body_battery_setup_claim() to service_role;
create or replace function public.garmin_intervals_health_due(p_at timestamptz)
returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce((p_at at time zone 'Europe/Berlin')::time>=time '04:30'
     and (p_at at time zone 'Europe/Berlin')::time<time '21:00'
     and exists(select 1 from public.garmin_intervals_health_gate where id and next_allowed_at<=p_at)
     and (not public.garmin_intervals_morning_complete(p_at)
       or exists(select 1 from public.garmin_intervals_body_battery_setup where id and requested_at is not null and attempted_request_at is distinct from requested_at)),false);
$$;
revoke all on function public.garmin_intervals_health_due(timestamptz) from public,anon,authenticated;
grant execute on function public.garmin_intervals_health_due(timestamptz) to service_role;

