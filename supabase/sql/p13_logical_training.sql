-- P13.1 additive SQL; apply to each isolated project only after the release gate.
-- Links existing original activities. No duplicate activity measurements or history.
create table public.garmin_logical_training_members (
 user_id uuid not null references auth.users(id) on delete cascade,
 group_id uuid not null,
 activity_id text not null check (activity_id ~ '^[0-9]{5,20}$'),
 training_date date not null,
 primary key (user_id,activity_id)
);
create index garmin_logical_training_members_group on public.garmin_logical_training_members(user_id,group_id);
create index garmin_logical_training_members_date on public.garmin_logical_training_members(user_id,training_date);
alter table public.garmin_logical_training_members enable row level security;
revoke all on table public.garmin_logical_training_members from public,anon,authenticated,service_role;
grant select,insert,delete on table public.garmin_logical_training_members to service_role;
-- Owner API validates original FIT bounds before invoking. Atomic compare-and-replace
-- prevents partial links, concurrent claims and stale undo. No external writes.
create function public.garmin_replace_logical_training(p_user uuid,p_group uuid,p_expected_members text[],p_members text[],p_date date)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare current_ids text[]; expected_ids text[]; new_ids text[]; n integer;
begin
 if p_user is null or p_group is null or p_date is null or p_expected_members is null or p_members is null then
  return jsonb_build_object('saved',false,'reason','invalid');
 end if;
 if cardinality(p_members) not in (0,2,3,4,5,6,7,8) or cardinality(p_expected_members) not in (0,2,3,4,5,6,7,8)
    or exists(select 1 from unnest(p_members||p_expected_members) as m(id) where id is null or id !~ '^[0-9]{5,20}$') then
  return jsonb_build_object('saved',false,'reason','invalid');
 end if;
 select coalesce(array_agg(distinct id order by id),'{}'::text[]) into new_ids from unnest(p_members) as m(id);
 select coalesce(array_agg(distinct id order by id),'{}'::text[]) into expected_ids from unnest(p_expected_members) as m(id);
 if cardinality(new_ids)<>cardinality(p_members) or cardinality(expected_ids)<>cardinality(p_expected_members) then
  return jsonb_build_object('saved',false,'reason','invalid');
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,0));
 select coalesce(array_agg(activity_id order by activity_id),'{}'::text[]) into current_ids
  from public.garmin_logical_training_members where user_id=p_user and group_id=p_group;
 -- Already-applied retries are successful only if they cannot change membership.
 if current_ids<>expected_ids and current_ids<>new_ids then return jsonb_build_object('saved',false,'reason','stale'); end if;
 if exists(select 1 from public.garmin_logical_training_members where user_id=p_user and group_id=p_group and training_date<>p_date) then
  return jsonb_build_object('saved',false,'reason','date');
 end if;
 if exists(select 1 from public.garmin_logical_training_members where user_id=p_user and group_id<>p_group and activity_id=any(new_ids)) then
  return jsonb_build_object('saved',false,'reason','claimed');
 end if;
 select count(*) into n from public.garmin_activities where activity_id=any(new_ids) and left(start_time_local,10)=p_date::text
  and sport_type in ('running','track_running','trail_running','treadmill_running','ultra_run');
 if n<>cardinality(new_ids) then return jsonb_build_object('saved',false,'reason','source'); end if;
 if current_ids<>new_ids then
  delete from public.garmin_logical_training_members where user_id=p_user and group_id=p_group;
  insert into public.garmin_logical_training_members(user_id,group_id,activity_id,training_date)
    select p_user,p_group,id,p_date from unnest(new_ids) as m(id);
 end if;
 return jsonb_build_object('saved',true,'groupId',p_group,'memberIds',new_ids);
end;
$$;
revoke all on function public.garmin_replace_logical_training(uuid,uuid,text[],text[],date) from public,anon,authenticated;
grant execute on function public.garmin_replace_logical_training(uuid,uuid,text[],text[],date) to service_role;
