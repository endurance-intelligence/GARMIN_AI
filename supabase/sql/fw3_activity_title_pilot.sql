-- FW3: disabled-by-default private, admin-issued single-activity request.
-- The Edge worker separately checks exact Primary project, verified owner,
-- scheduler authorization, fresh source IDs and API-key continuity.
create table public.garmin_activity_title_pilot(
 user_id uuid primary key references auth.users(id) on delete cascade,
 intervals_id text not null check(intervals_id='auto' or intervals_id ~ '^i[1-9][0-9]*$'),
 claimed_intervals_id text check(claimed_intervals_id ~ '^i[1-9][0-9]*$'),
 activation_day date not null,
 requested_at timestamptz not null,
 enabled boolean not null default false,
 connection_generation timestamptz not null,
 expires_at timestamptz not null check(expires_at>requested_at and expires_at<=requested_at+interval '24 hours'),
 attempted_request_at timestamptz,
 outcome text not null default 'idle' check(outcome in ('idle','running','owner-unverified','unknown','intervals-confirmed','confirmed','authorization-required','not-confirmed')),
 checked_at timestamptz
);
alter table public.garmin_activity_title_pilot enable row level security;
revoke all on table public.garmin_activity_title_pilot from public,anon,authenticated,service_role;
grant select on table public.garmin_activity_title_pilot to service_role;
grant update(attempted_request_at,claimed_intervals_id,outcome,checked_at) on public.garmin_activity_title_pilot to service_role;
-- Atomic one-shot reservation, no automatic retry after uncertain provider response.
-- Only a private administrator can issue/change a request or select another ID.
create function public.garmin_activity_title_pilot_claim(p_user_id uuid,p_intervals_id text,p_requested_at timestamptz)
returns boolean language sql security invoker set search_path='' as $$
 with claimed as (
  update public.garmin_activity_title_pilot
  set attempted_request_at=requested_at,claimed_intervals_id=p_intervals_id,outcome='running',checked_at=clock_timestamp()
  where user_id=p_user_id and p_intervals_id ~ '^i[1-9][0-9]*$'
    and (intervals_id=p_intervals_id or intervals_id='auto')
    and requested_at=p_requested_at and requested_at is distinct from attempted_request_at
    and enabled is true and requested_at<=clock_timestamp() and expires_at>clock_timestamp()
    and exists(select 1 from public.garmin_intervals_connection c
     where c.user_id=p_user_id and c.updated_at=garmin_activity_title_pilot.connection_generation)
  returning user_id
 )
 select exists(select 1 from claimed);
$$;
revoke all on function public.garmin_activity_title_pilot_claim(uuid,text,timestamptz) from public,anon,authenticated;
grant execute on function public.garmin_activity_title_pilot_claim(uuid,text,timestamptz) to service_role;
