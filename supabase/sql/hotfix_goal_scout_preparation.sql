-- Persist explicit intent separately from primary/secondary priority.
-- NULL retains the previous primary strategy; existing secondary events do not
-- acquire a new automatic preparation plan until explicitly selected.
alter table public.garmin_coach_goals add column if not exists preparation_mode text check(preparation_mode in ('classic','adapted','participation'));
alter table public.garmin_coach_secondary_goals add column if not exists preparation_mode text check(preparation_mode in ('classic','adapted','participation'));
create or replace function public.garmin_promote_race_goal(p_user_id uuid,p_secondary_id uuid)
 returns boolean language plpgsql security invoker set search_path='' as $$
declare old_goal public.garmin_coach_goals%rowtype;
        chosen public.garmin_coach_secondary_goals%rowtype;
begin
 select * into old_goal from public.garmin_coach_goals where user_id=p_user_id for update;
 select * into chosen from public.garmin_coach_secondary_goals
  where user_id=p_user_id and id=p_secondary_id for update;
 if chosen.id is null or chosen.race_date < (now() at time zone 'Europe/Berlin')::date then return false; end if;
 if old_goal.user_id is not null then
  insert into public.garmin_coach_secondary_goals
   (user_id,race_name,race_date,distance_km,target_hours,race_location,race_start_time,coach_note,goal_logo,preparation_mode,updated_at)
  values (p_user_id,old_goal.race_name,old_goal.race_date,old_goal.distance_km,
   old_goal.target_hours,old_goal.race_location,old_goal.race_start_time,
   old_goal.coach_note,old_goal.goal_logo,coalesce(old_goal.preparation_mode,'classic'),now())
  on conflict(user_id,race_name,race_date) do update
   set distance_km=excluded.distance_km,target_hours=excluded.target_hours,
       race_location=excluded.race_location,race_start_time=excluded.race_start_time,
       coach_note=excluded.coach_note,goal_logo=excluded.goal_logo,preparation_mode=excluded.preparation_mode,updated_at=now();
 end if;
 insert into public.garmin_coach_goals
  (user_id,race_name,race_date,distance_km,target_hours,race_location,race_start_time,coach_note,goal_logo,preparation_mode,updated_at)
 values(p_user_id,chosen.race_name,chosen.race_date,chosen.distance_km,chosen.target_hours,
  chosen.race_location,chosen.race_start_time,chosen.coach_note,chosen.goal_logo,coalesce(chosen.preparation_mode,'participation'),now())
 on conflict(user_id) do update
  set race_name=excluded.race_name,race_date=excluded.race_date,
   distance_km=excluded.distance_km,target_hours=excluded.target_hours,
   race_location=excluded.race_location,race_start_time=excluded.race_start_time,
   coach_note=excluded.coach_note,goal_logo=excluded.goal_logo,preparation_mode=excluded.preparation_mode,updated_at=now();
 delete from public.garmin_coach_secondary_goals where user_id=p_user_id and id=p_secondary_id;
 return true;
end $$;
revoke all on function public.garmin_promote_race_goal(uuid,uuid) from public,anon,authenticated;
grant execute on function public.garmin_promote_race_goal(uuid,uuid) to service_role;

-- Save a reviewed event and its new secondary goal atomically. No main-goal
-- mutation; no overwrite of a competing goal or event; owner-scoped worker only.
create or replace function public.garmin_save_additional_event(p_user_id uuid,p_row jsonb,p_distance_km numeric,p_preparation_mode text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare d date; n text; record_row public.garmin_race_event_research%rowtype; new_goal_id uuid;
begin
 if p_user_id is null or p_row->>'user_id' is distinct from p_user_id::text or jsonb_typeof(p_row->'details') is distinct from 'object' or jsonb_typeof(p_row->'evidence') is distinct from 'array' or p_distance_km is null or p_distance_km<0.1 or p_distance_km>500 or p_preparation_mode is null or p_preparation_mode not in ('classic','adapted','participation') then raise exception 'invalid new goal'; end if;
 d:=(p_row->>'race_date')::date; n:=trim(p_row->>'event_title');
 if d is null or n is null or length(n)<3 or length(n)>100 or p_row#>>'{details,eventDate}' is distinct from d::text or p_row#>>'{details,goalName}' is distinct from n then raise exception 'invalid event identity'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('event-goal:'||p_user_id::text,0));
 -- Lock the primary identity and refuse to duplicate it. Explicit promotion remains separate.
 perform 1 from public.garmin_coach_goals where user_id=p_user_id for update;
 if exists(select 1 from public.garmin_coach_goals where user_id=p_user_id and race_date=d and lower(race_name)=lower(n)) then raise exception 'already primary'; end if;
 if exists(select 1 from public.garmin_coach_secondary_goals where user_id=p_user_id and race_date=d and lower(race_name)=lower(n)) then raise exception 'already secondary'; end if;
 insert into public.garmin_coach_secondary_goals(user_id,race_name,race_date,distance_km,target_hours,race_location,race_start_time,coach_note,preparation_mode)
 values(p_user_id,n,d,p_distance_km,null,left(coalesce(p_row#>>'{details,city}',''),120),(p_row#>>'{details,startTime}')::time,'',p_preparation_mode)
 returning id into new_goal_id;
 -- A prior edition may not be reassigned to a new goal by a conflicting insert.
 insert into public.garmin_race_event_research(user_id,race_date,event_url,event_title,details,evidence,checked_at,reviewed_at)
 values(p_user_id,d,p_row->>'event_url',n,p_row->'details',p_row->'evidence',now(),now())
 returning * into record_row;
 return jsonb_build_object('goalId',new_goal_id,'record',to_jsonb(record_row)-'user_id');
end;
$$;
revoke all on function public.garmin_save_additional_event(uuid,jsonb,numeric,text) from public,anon,authenticated;
grant execute on function public.garmin_save_additional_event(uuid,jsonb,numeric,text) to service_role;
