-- P11.1 staged schema. Apply identical migration on both projects only after review.
-- The service-role owner endpoint is the only access path. No direct browser grants.
create table public.garmin_coach_unit_overrides (
 user_id uuid not null references auth.users(id) on delete cascade,
 training_date date not null,
 unit_key text not null check (char_length(unit_key) between 1 and 500),
 choice text not null check (choice in ('planned','reduce','pause')),
 updated_at timestamptz not null default now(),
 primary key (user_id,training_date,unit_key)
);
alter table public.garmin_coach_unit_overrides enable row level security;
revoke all on table public.garmin_coach_unit_overrides from public,anon,authenticated;
grant select,insert,update,delete on table public.garmin_coach_unit_overrides to service_role;
comment on table public.garmin_coach_unit_overrides is 'Owner-scoped athlete intent, not medical clearance or workout approval. No direct browser access.';
