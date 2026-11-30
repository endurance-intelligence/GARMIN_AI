-- Owner-only, explicitly opted-in manual cycle dates. No automatic import.
create table public.garmin_manual_cycle (
 user_id uuid primary key references auth.users(id) on delete cascade,
 starts jsonb not null default '[]'::jsonb check (jsonb_typeof(starts) = 'array' and jsonb_array_length(starts) <= 24),
 revision uuid not null default gen_random_uuid(),
 consent_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.garmin_manual_cycle enable row level security;
revoke all on public.garmin_manual_cycle from public, anon, authenticated;
grant select, insert, update, delete on public.garmin_manual_cycle to service_role;
