-- B3: apply this reviewed additive migration in both independent projects.
-- Existing year-only rows remain unchanged; never synthesize month/day.
alter table public.garmin_health_preferences
 add column birth_date date,
 add constraint garmin_health_birth_date_consistent
 check (birth_date is null or (birth_date >= date '1900-01-01'
  and birth_year is not null and extract(year from birth_date)::integer = birth_year));
-- Existing RLS and service-role-only grants are unchanged.
