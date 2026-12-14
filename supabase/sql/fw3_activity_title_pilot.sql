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

-- Durable, disabled-by-default full reconciliation. Admin must explicitly
-- record actual independent Strava verification of the consumed pilot before
-- enabling this. Only the canonical title is ever written, one per lease.
create table public.garmin_activity_title_sync(
 user_id uuid primary key references auth.users(id) on delete cascade,
 connection_generation timestamptz not null,
 pilot_requested_at timestamptz not null,
 strava_verified_at timestamptz not null check(strava_verified_at>=pilot_requested_at),
 enabled boolean not null default false,
 history_start date not null,
 history_end date not null,
 history_cursor date not null,
 review_windows integer not null default 0 check(review_windows>=0),
 next_allowed_at timestamptz not null default now(),
 lease uuid,
 pending_id text,
 pending_digest text,
 state text not null default 'idle' check(state in ('idle','running','window-clear','window-partial','intervals-confirmed','deferred','stale','review-required','authorization-required','unknown','not-confirmed')),
 checked_at timestamptz,
 check(history_start<=history_end and history_cursor>=history_start and history_cursor<=history_end+1),
 check((pending_id is null)=(pending_digest is null))
);
create table public.garmin_activity_title_attempt(
 user_id uuid not null references auth.users(id) on delete cascade,
 connection_generation timestamptz not null,
 intervals_id text not null check(intervals_id ~ '^i[1-9][0-9]*$'),
 title_digest text not null check(title_digest ~ '^[0-9a-f]{64}$'),
 outcome text not null check(outcome in ('reserved','intervals-confirmed','authorization-required','unknown','not-confirmed')),
 attempted_at timestamptz not null default now(),
 checked_at timestamptz,
 primary key(user_id,connection_generation,intervals_id,title_digest)
);
alter table public.garmin_activity_title_sync enable row level security;
alter table public.garmin_activity_title_attempt enable row level security;
revoke all on public.garmin_activity_title_sync,public.garmin_activity_title_attempt from public,anon,authenticated,service_role;
grant select on public.garmin_activity_title_sync,public.garmin_activity_title_attempt to service_role;
grant update(history_cursor,review_windows,next_allowed_at,lease,pending_id,pending_digest,state,checked_at) on public.garmin_activity_title_sync to service_role;
grant insert(user_id,connection_generation,intervals_id,title_digest,outcome),update(outcome,checked_at) on public.garmin_activity_title_attempt to service_role;

create function public.garmin_activity_title_sync_begin(p_user_id uuid,p_generation timestamptz)
returns jsonb language sql security invoker set search_path='' as $$
 with acquired as (
  update public.garmin_activity_title_sync s
   set lease=pg_catalog.gen_random_uuid(),state='running',checked_at=clock_timestamp()
   where s.user_id=p_user_id and s.connection_generation=p_generation and s.enabled
    and s.lease is null and s.pending_id is null and s.next_allowed_at<=clock_timestamp()
    and s.state in ('idle','window-clear','window-partial','intervals-confirmed','deferred','stale')
    and s.history_end<=(clock_timestamp() at time zone 'Europe/Berlin')::date
    and s.strava_verified_at<=clock_timestamp()
    and exists(select 1 from public.garmin_intervals_connection c where c.user_id=s.user_id and c.updated_at=s.connection_generation)
    and exists(select 1 from public.garmin_activity_title_pilot p where p.user_id=s.user_id and p.connection_generation=s.connection_generation
     and p.requested_at=s.pilot_requested_at and p.attempted_request_at=p.requested_at and p.claimed_intervals_id is not null
     and p.outcome in ('intervals-confirmed','confirmed') and p.checked_at<=s.strava_verified_at)
   returning s.lease,s.history_start,s.history_end,s.history_cursor
 ) select to_jsonb(acquired) from acquired;
$$;
create function public.garmin_activity_title_sync_reserve(p_user_id uuid,p_generation timestamptz,p_lease uuid,p_id text,p_digest text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare s public.garmin_activity_title_sync%rowtype; inserted boolean;
begin
 if p_id is null or p_id !~ '^i[1-9][0-9]*$' or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then return false; end if;
 select * into s from public.garmin_activity_title_sync where user_id=p_user_id and connection_generation=p_generation and lease=p_lease and enabled and state='running' and pending_id is null for update;
 if not found then return false; end if;
 if not exists(select 1 from public.garmin_intervals_connection c where c.user_id=s.user_id and c.updated_at=s.connection_generation) or
    not exists(select 1 from public.garmin_activity_title_pilot p where p.user_id=s.user_id and p.connection_generation=s.connection_generation and p.requested_at=s.pilot_requested_at and p.attempted_request_at=p.requested_at and p.claimed_intervals_id is not null and p.outcome in ('intervals-confirmed','confirmed') and p.checked_at<=s.strava_verified_at) then return false; end if;
 insert into public.garmin_activity_title_attempt(user_id,connection_generation,intervals_id,title_digest,outcome)
 values(p_user_id,p_generation,p_id,p_digest,'reserved') on conflict do nothing returning true into inserted;
 if inserted is distinct from true then return false; end if;
 update public.garmin_activity_title_sync set pending_id=p_id,pending_digest=p_digest where user_id=p_user_id and lease=p_lease;
 return true;
end $$;
create function public.garmin_activity_title_sync_finish(p_user_id uuid,p_generation timestamptz,p_lease uuid,p_state text,p_delay integer)
returns boolean language plpgsql security invoker set search_path='' as $$
declare s public.garmin_activity_title_sync%rowtype; v_outcome text:=p_state; delay_seconds integer:=greatest(900,p_delay);
begin
 if p_state is null or p_state not in ('window-clear','window-partial','intervals-confirmed','deferred','stale','review-required','authorization-required','unknown','not-confirmed') or p_delay is null or p_delay<0 then return false; end if;
 select * into s from public.garmin_activity_title_sync where user_id=p_user_id and connection_generation=p_generation and lease=p_lease and state='running' for update;
 if not found then return false; end if;
 if s.pending_id is not null then
  if v_outcome not in ('intervals-confirmed','authorization-required','unknown','not-confirmed') then v_outcome:='unknown'; end if;
  update public.garmin_activity_title_attempt set outcome=v_outcome,checked_at=clock_timestamp()
   where user_id=p_user_id and connection_generation=p_generation and intervals_id=s.pending_id and title_digest=s.pending_digest and garmin_activity_title_attempt.outcome='reserved';
  if not found then return false; end if;
 elsif v_outcome='intervals-confirmed' then return false;
 end if;
 update public.garmin_activity_title_sync set
  history_cursor=case when v_outcome in ('window-clear','window-partial') and s.history_cursor<=s.history_end then least(s.history_cursor+30,s.history_end+1) else s.history_cursor end,
  review_windows=s.review_windows+case when v_outcome='window-partial' and s.history_cursor<=s.history_end then 1 else 0 end,
  next_allowed_at=clock_timestamp()+pg_catalog.make_interval(secs=>delay_seconds),
  state=v_outcome,lease=null,pending_id=null,pending_digest=null,checked_at=clock_timestamp()
 where user_id=p_user_id and lease=p_lease;
 return found;
end $$;
revoke all on function public.garmin_activity_title_sync_begin(uuid,timestamptz),public.garmin_activity_title_sync_reserve(uuid,timestamptz,uuid,text,text),public.garmin_activity_title_sync_finish(uuid,timestamptz,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.garmin_activity_title_sync_begin(uuid,timestamptz),public.garmin_activity_title_sync_reserve(uuid,timestamptz,uuid,text,text),public.garmin_activity_title_sync_finish(uuid,timestamptz,uuid,text,integer) to service_role;
