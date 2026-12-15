-- Version-bound Garmin Cloud OAuth rejection marker; no credentials or provider data.
-- Existing 429 state, access policy and session rotation RPC remain unchanged.
alter table public.garmin_cloud_backoff
 add column if not exists auth_rejected_version bigint check (auth_rejected_version>0);
alter table public.garmin_cloud_backoff enable row level security;
revoke all on table public.garmin_cloud_backoff from public,anon,authenticated;
grant select,insert,update on table public.garmin_cloud_backoff to service_role;
comment on column public.garmin_cloud_backoff.auth_rejected_version is
 'Rejected session version; automatic reads defer until an independently authorized session replaces it.';
