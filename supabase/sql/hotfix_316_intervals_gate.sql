-- Independent scheduling gate. No credential data in this table.
create table if not exists public.garmin_intervals_health_gate(
 id boolean primary key default true check(id),
 next_allowed_at timestamptz not null default '-infinity'
);
alter table public.garmin_intervals_health_gate enable row level security;
revoke all on public.garmin_intervals_health_gate from public,anon,authenticated;
grant select,insert,update on public.garmin_intervals_health_gate to service_role;
insert into public.garmin_intervals_health_gate(id) values(true) on conflict do nothing;
create or replace function public.garmin_intervals_health_claim()
returns boolean language sql security invoker set search_path='' as $$
 with claimed as (
  update public.garmin_intervals_health_gate set next_allowed_at=clock_timestamp()+interval '45 minutes'
  where id and next_allowed_at<=clock_timestamp() returning id
 ) select exists(select 1 from claimed);
$$;
revoke all on function public.garmin_intervals_health_claim() from public,anon,authenticated;
grant execute on function public.garmin_intervals_health_claim() to service_role;
create or replace function public.garmin_intervals_health_backoff(p_seconds integer)
returns boolean language sql security invoker set search_path='' as $$
 with changed as (
  update public.garmin_intervals_health_gate set next_allowed_at=greatest(next_allowed_at,clock_timestamp()+make_interval(secs=>greatest(3600,p_seconds)))
  where id and p_seconds between 1 and 2147483647 returning id
 ) select exists(select 1 from changed);
$$;
revoke all on function public.garmin_intervals_health_backoff(integer) from public,anon,authenticated;
grant execute on function public.garmin_intervals_health_backoff(integer) to service_role;
