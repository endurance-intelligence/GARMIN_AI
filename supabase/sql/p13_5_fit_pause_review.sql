-- Owner-only actual annotations. No writes to Original-FIT, target snapshots,
-- training plans, providers or coach evidence. Revision is an optimistic lock.
create table public.garmin_fit_pause_review (
 user_id uuid not null references auth.users(id) on delete cascade,
 activity_id text not null check (activity_id ~ '^[0-9]{5,20}$'),
 lap_index integer not null check (lap_index between 1 and 50),
 scope text not null check (scope in ('lap','timer-stop')),
 fit_fingerprint text not null check (fit_fingerprint ~ '^[0-9a-f]{64}$'),
 role text not null check (role in ('jog','drink','standing','set-active','set-passive','float','device-stop','unknown')),
 revision uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default now(),
 primary key (user_id,activity_id,lap_index,scope),
 check (scope='lap' or role in ('drink','standing','set-passive','device-stop','unknown'))
);
alter table public.garmin_fit_pause_review enable row level security;
revoke all on table public.garmin_fit_pause_review from public,anon,authenticated;
grant select,insert,update,delete on table public.garmin_fit_pause_review to service_role;
