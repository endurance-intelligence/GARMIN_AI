-- P12.5: actual workout completion from the existing Movement Player.
-- Additive only; no production profile/session rows are written by this migration.
-- Applied independently: Primary 20261204103054, Secondary 20261204103056.
alter table public.garmin_cross_training_sessions
 add column if not exists exercise_performance jsonb not null default '[]'::jsonb,
 add column if not exists recording_source text not null default 'manual',
 add column if not exists garmin_activity_id text;

alter table public.garmin_cross_training_sessions
 drop constraint if exists cross_training_exercise_performance_shape,
 drop constraint if exists cross_training_recording_source,
 drop constraint if exists cross_training_garmin_activity_id_length;

alter table public.garmin_cross_training_sessions
 add constraint cross_training_exercise_performance_shape check (
  jsonb_typeof(exercise_performance)='array'
  and jsonb_array_length(exercise_performance)<=20
 ),
 add constraint cross_training_recording_source check (recording_source in ('manual','movement_player')),
 add constraint cross_training_garmin_activity_id_length check (
  garmin_activity_id is null or length(garmin_activity_id) between 1 and 100
 );

create index if not exists garmin_cross_training_user_garmin_activity_idx
 on public.garmin_cross_training_sessions(user_id,garmin_activity_id)
 where garmin_activity_id is not null;

alter table public.garmin_cross_training_sessions enable row level security;
revoke all on table public.garmin_cross_training_sessions from public,anon,authenticated;
