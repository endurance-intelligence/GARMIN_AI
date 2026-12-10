-- P13.2: stable source reference, private immutable per-use snapshot; no template copies.
alter table public.garmin_training_plan add column library_source_id uuid references public.garmin_orc_source(id) on delete restrict;
create unique index garmin_training_plan_library_source_day_group_unique on public.garmin_training_plan(training_date,library_source_id,archive_group) where library_source_id is not null and state<>'cancelled';
CREATE OR REPLACE FUNCTION public.garmin_plan_library_use(
 p_kind text,p_template_id uuid,p_source_hash text,p_group text,p_day date,p_request_id uuid,p_appointment jsonb,p_reviewed jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
 v public.garmin_workout_archive%ROWTYPE;
 original public.garmin_orc_source%ROWTYPE;
 base_workout jsonb;
 selected jsonb;
 snapshot jsonb;
 template_kind text;
 archive_id uuid;
 source_id uuid;
 legacy_archive_id uuid;
 existing public.garmin_training_plan%ROWTYPE;
 today_de date := (clock_timestamp() AT TIME ZONE 'Europe/Berlin')::date;
 title text;
BEGIN
 IF p_appointment IS NULL OR jsonb_typeof(p_appointment) IS DISTINCT FROM 'object' OR
    coalesce(p_appointment->>'mode','') NOT IN ('fixed','custom') OR
    coalesce(p_appointment->>'startTime','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR
    length(coalesce(p_appointment->>'location','')) NOT BETWEEN 2 AND 100 OR
    p_kind IS NULL OR p_kind NOT IN ('source','archive') OR p_template_id IS NULL OR p_request_id IS NULL OR
    p_reviewed IS NULL OR jsonb_typeof(p_reviewed) IS DISTINCT FROM 'object' OR
    jsonb_typeof(p_reviewed->'groups') IS DISTINCT FROM 'array' OR
    jsonb_array_length(p_reviewed->'groups')<>1 OR pg_column_size(p_reviewed)>400000 OR
    p_group IS NULL OR length(p_group) NOT BETWEEN 1 AND 50 OR
    p_day IS NULL OR p_day<today_de OR p_day>today_de+400
 THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','invalid_request'); END IF;

 IF p_kind='source' THEN
   SELECT * INTO original FROM public.garmin_orc_source WHERE id=p_template_id;
   IF NOT FOUND OR p_source_hash IS DISTINCT FROM original.source_sha256 THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','template_missing'); END IF;
   base_workout:=original.source_entry->'workout'; template_kind:='orc_reference'; source_id:=original.id;
 ELSE
   SELECT * INTO v FROM public.garmin_workout_archive WHERE id=p_template_id;
   IF NOT FOUND OR p_source_hash IS DISTINCT FROM v.source_image_sha256 THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','template_missing'); END IF;
   base_workout:=v.workout; template_kind:=v.source_kind; archive_id:=v.id;
   -- A reviewed photo and its exact original are one canonical identity, not two templates.
   IF v.source_kind='trainer_photo' THEN
     SELECT * INTO original FROM public.garmin_orc_source WHERE id=v.client_request_id AND source_sha256=v.source_image_sha256 AND source_entry->'workout'=v.workout;
     IF FOUND THEN source_id:=original.id; archive_id:=NULL; template_kind:='orc_reference'; END IF;
   END IF;
 END IF;
 IF source_id IS NOT NULL THEN
   SELECT id INTO legacy_archive_id FROM public.garmin_workout_archive WHERE client_request_id=source_id AND source_kind='trainer_photo' AND source_image_sha256=p_source_hash AND workout=base_workout;
 END IF;
 IF (SELECT count(*) FROM pg_catalog.jsonb_array_elements(base_workout->'groups') AS x WHERE x->>'name'=p_group)<>1
 THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','group_missing'); END IF;
 IF p_reviewed->>'title' IS DISTINCT FROM base_workout->>'title' OR
    p_reviewed->>'trainer' IS DISTINCT FROM base_workout->>'trainer' OR
    p_reviewed->>'sourceLabel' IS DISTINCT FROM base_workout->>'sourceLabel'
 THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','source_changed'); END IF;
 selected:=p_reviewed->'groups'->0;
 IF coalesce(length(selected->>'name'),0) NOT BETWEEN 1 AND 50 OR jsonb_typeof(selected->'steps') IS DISTINCT FROM 'array' OR jsonb_array_length(selected->'steps')=0
 THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','invalid_request'); END IF;
 snapshot:=pg_catalog.jsonb_build_object('schemaVersion',1,'title',base_workout->>'title','coachName',base_workout->>'trainer',
  'sourceLabel',base_workout->>'sourceLabel','group',selected,'warmup',p_reviewed->'warmup','cooldown',p_reviewed->'cooldown','trainingAppointment',p_appointment,
  'libraryOrigin',pg_catalog.jsonb_build_object('kind',case when source_id is not null then 'source' else 'archive' end,'id',coalesce(source_id,archive_id),'hash',p_source_hash,'baseGroup',p_group,'sourceKind',template_kind));

 -- Serialize archive appointment creation per local day.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('archive-appointment:'||p_day::text,0));
 IF p_appointment->>'mode'='fixed' THEN
   IF template_kind NOT IN ('orc_reference','trainer_photo') OR
      coalesce(p_appointment->>'code','') !~ '^[A-Za-z0-9_-]{1,80}$' OR
      jsonb_typeof(p_appointment->'latitude') IS DISTINCT FROM 'number' OR
      jsonb_typeof(p_appointment->'longitude') IS DISTINCT FROM 'number'
   THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','invalid_appointment'); END IF;
   IF abs((p_appointment->>'latitude')::numeric)>90 OR abs((p_appointment->>'longitude')::numeric)>180 OR NOT EXISTS (
      SELECT 1 FROM public.garmin_weekly_training_options o
      WHERE o.enabled AND o.sport='running' AND o.weekday=extract(isodow from p_day)
        AND o.code=p_appointment->>'code'
        AND (o.code ~* '^orc-track(-|$)' OR trim(o.title) ~* '^orc[[:space:]]+track$')
        AND to_char(o.start_time,'HH24:MI')=p_appointment->>'startTime'
        AND trim(o.location_label)=p_appointment->>'location'
        AND o.location_lat=(p_appointment->>'latitude')::numeric
        AND o.location_lon=(p_appointment->>'longitude')::numeric
   ) OR EXISTS (
      SELECT 1 FROM public.garmin_weekly_training_choices c
      WHERE c.training_date=p_day AND c.option_code=p_appointment->>'code' AND c.choice='skipped'
   ) THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','appointment_changed'); END IF;
 ELSE
   -- Custom locations are explicitly supplied text, never guessed coordinates.
   IF p_appointment ?| ARRAY['code','latitude','longitude']
   THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','invalid_appointment'); END IF;
 END IF;

 SELECT * INTO existing FROM public.garmin_training_plan WHERE client_request_id=p_request_id;
 IF FOUND THEN
   IF existing.training_date=p_day AND existing.state<>'cancelled' AND existing.archive_snapshot=snapshot
   THEN RETURN pg_catalog.jsonb_build_object('saved',true,'created',false,'id',existing.id,'state',existing.state); END IF;
   RETURN pg_catalog.jsonb_build_object('saved',false,'code','request_id_reused');
 END IF;
 SELECT * INTO existing FROM public.garmin_training_plan
 WHERE training_date=p_day AND (archive_workout_id=archive_id OR library_source_id=source_id OR archive_workout_id=legacy_archive_id)
 AND archive_group=p_group AND state<>'cancelled'
 ORDER BY created_at LIMIT 1;
 IF FOUND THEN
   IF existing.archive_snapshot IS DISTINCT FROM snapshot AND NOT (coalesce(existing.archive_workout_id=legacy_archive_id,false) AND existing.archive_snapshot IS NOT DISTINCT FROM (snapshot-'libraryOrigin')) THEN
     RETURN pg_catalog.jsonb_build_object('saved',false,'code','selection_conflict');
   END IF;
   RETURN pg_catalog.jsonb_build_object('saved',true,'created',false,'id',existing.id,'state',existing.state);
 END IF;
 IF p_appointment->>'mode'='fixed' AND EXISTS (
   SELECT 1 FROM public.garmin_training_plan WHERE training_date=p_day AND sport='running' AND state<>'cancelled'
 ) THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','slot_conflict'); END IF;
 title:=left((base_workout->>'title')||' · '||(selected->>'name'),120);
 INSERT INTO public.garmin_training_plan(
  client_request_id,training_date,title,session_type,sport,
  notes,state,archive_workout_id,library_source_id,archive_group,archive_snapshot
 ) VALUES (
  p_request_id,p_day,title,'event','running',
  left('Originaltrainer: '||coalesce(nullif(base_workout->>'trainer',''),'nicht angegeben')||
       '. GARMIN_AI privater Vorlagen-Entwurf. Nicht in Garmin übertragen.',500),
  'draft',archive_id,source_id,p_group,snapshot
 ) RETURNING * INTO existing;
 RETURN pg_catalog.jsonb_build_object('saved',true,'created',true,'id',existing.id,'state','draft');
EXCEPTION WHEN unique_violation THEN
  RETURN pg_catalog.jsonb_build_object('saved',false,'code','concurrent_duplicate');
END;
$$;
revoke all on function public.garmin_plan_library_use(text,uuid,text,text,date,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.garmin_plan_library_use(text,uuid,text,text,date,uuid,jsonb,jsonb) to service_role;
