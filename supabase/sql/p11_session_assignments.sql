-- Additive owner-only assignment; immutable target snapshot captures the explicitly
-- confirmed prescription. It is not a new workout or evidence of completion.
create table public.garmin_session_assignments (
 user_id uuid not null references auth.users(id) on delete cascade,
 activity_id text not null check (activity_id ~ '^[0-9]{5,20}$'),
 training_date date not null,
 source_kind text not null check (source_kind in ('plan','archive','library')),
 source_id uuid not null,
 source_revision integer,
 title text not null check (char_length(title) between 1 and 160),
 target_snapshot jsonb not null check (jsonb_typeof(target_snapshot)='object'),
 updated_at timestamptz not null default now(),
 primary key (user_id,activity_id),
 check ((source_kind='plan' and source_revision is not null and source_revision>0) or (source_kind<>'plan' and source_revision is null))
);
create unique index garmin_session_assignments_one_plan on public.garmin_session_assignments(user_id,source_id) where source_kind='plan';
create index garmin_session_assignments_date on public.garmin_session_assignments(user_id,training_date);
alter table public.garmin_session_assignments enable row level security;
revoke all on table public.garmin_session_assignments from public,anon,authenticated;
grant select,insert,update,delete on table public.garmin_session_assignments to service_role;
