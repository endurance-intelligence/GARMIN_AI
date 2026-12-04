-- Additive, service-only atomic calendar appointment; existing private plans and original photos are unchanged.
CREATE OR REPLACE FUNCTION public.garmin_workout_archive_plan_with_appointment(
 p_template_id uuid,p_group text,p_day date,p_request_id uuid,p_appointment jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v public.garmin_workout_archive%ROWTYPE;
 selected jsonb;
 existing public.garmin_training_plan%ROWTYPE;
 today_de date := (clock_timestamp() AT TIME ZONE 'Europe/Berlin')::date;
 title text;
BEGIN
 IF p_appointment IS NULL OR jsonb_typeof(p_appointment) IS DISTINCT FROM 'object' OR
    coalesce(p_appointment->>'mode','') NOT IN ('fixed','custom') OR
    coalesce(p_appointment->>'startTime','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]
    p_group IS NULL OR length(p_group) NOT BETWEEN 1 AND 50 OR
    p_day IS NULL OR p_day<today_de OR p_day>today_de+400
 THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','invalid_request'); END IF;

 SELECT * INTO v FROM public.garmin_workout_archive
 WHERE id=p_template_id;
 IF NOT FOUND THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','template_missing'); END IF;
 SELECT x INTO selected FROM pg_catalog.jsonb_array_elements(v.workout->'groups') AS x
 WHERE x->>'name'=p_group LIMIT 1;
 IF selected IS NULL THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','group_missing'); END IF;

 -- Serialize new archived plan creation per local day; don't reserve a fixed slot twice.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('archive-appointment:'||p_day::text,0));
 -- One group of one trainer template on one day, not two competing copies.
 SELECT * INTO existing FROM public.garmin_training_plan
 WHERE training_date=p_day AND archive_workout_id=p_template_id
 AND archive_group=p_group AND state<>'cancelled'
 ORDER BY created_at LIMIT 1;
 IF FOUND THEN
   IF existing.archive_snapshot->'trainingAppointment' IS DISTINCT FROM p_appointment THEN
     RETURN pg_catalog.jsonb_build_object('saved',false,'code','appointment_conflict');
   END IF;
   RETURN pg_catalog.jsonb_build_object('saved',true,'created',false,'id',existing.id,'state',existing.state);
 END IF;
 IF p_appointment->>'mode'='fixed' AND EXISTS (SELECT 1 FROM public.garmin_training_plan WHERE training_date=p_day AND sport='running' AND state<>'cancelled') THEN
   RETURN pg_catalog.jsonb_build_object('saved',false,'code','slot_conflict');
 END IF;

 SELECT * INTO existing FROM public.garmin_training_plan
 WHERE client_request_id=p_request_id;
 IF FOUND THEN
   RETURN pg_catalog.jsonb_build_object('saved',false,'code','request_id_reused');
 END IF;

 title:=left(v.title||' · '||p_group,120);
 INSERT INTO public.garmin_training_plan(
  client_request_id,training_date,title,session_type,sport,
  notes,state,archive_workout_id,archive_group,archive_snapshot
 ) VALUES (
  p_request_id,p_day,title,'event','running',
  left('Originaltrainer: '||coalesce(nullif(v.coach_name,''),'nicht angegeben')||
       '. GARMIN_AI Archiv-Entwurf. Nicht in Garmin übertragen.',500),
  'draft',v.id,p_group,
  pg_catalog.jsonb_build_object(
   'schemaVersion',1,'title',v.title,'coachName',v.coach_name,
   'sourceLabel',v.source_label,'group',selected,
   'warmup',v.workout->'warmup','cooldown',v.workout->'cooldown','trainingAppointment',p_appointment
  )
 ) RETURNING * INTO existing;
 RETURN pg_catalog.jsonb_build_object(
   'saved',true,'created',true,'id',existing.id,'state','draft');
EXCEPTION WHEN unique_violation THEN
  RETURN pg_catalog.jsonb_build_object('saved',false,'code','concurrent_duplicate');
END;
$$;
REVOKE ALL ON FUNCTION public.garmin_workout_archive_plan_with_appointment(uuid,text,date,uuid,jsonb)
 FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.garmin_workout_archive_plan_with_appointment(uuid,text,date,uuid,jsonb)
 TO service_role;
 OR
    length(coalesce(p_appointment->>'location','')) NOT BETWEEN 2 AND 100 OR
    (p_appointment->>'mode'='fixed' AND (coalesce(p_appointment->>'code','') !~ '^orc-track(-|$)' OR jsonb_typeof(p_appointment->'latitude') IS DISTINCT FROM 'number' OR jsonb_typeof(p_appointment->'longitude') IS DISTINCT FROM 'number')) OR
    p_template_id IS NULL OR p_request_id IS NULL OR
    p_group IS NULL OR length(p_group) NOT BETWEEN 1 AND 50 OR
    p_day IS NULL OR p_day<today_de OR p_day>today_de+400
 THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','invalid_request'); END IF;

 SELECT * INTO v FROM public.garmin_workout_archive
 WHERE id=p_template_id;
 IF NOT FOUND THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','template_missing'); END IF;
 SELECT x INTO selected FROM pg_catalog.jsonb_array_elements(v.workout->'groups') AS x
 WHERE x->>'name'=p_group LIMIT 1;
 IF selected IS NULL THEN RETURN pg_catalog.jsonb_build_object('saved',false,'code','group_missing'); END IF;

 -- One group of one trainer template on one day, not two competing copies.
 SELECT * INTO existing FROM public.garmin_training_plan
 WHERE training_date=p_day AND archive_workout_id=p_template_id
 AND archive_group=p_group AND state<>'cancelled'
 ORDER BY created_at LIMIT 1;
 IF FOUND THEN
   RETURN pg_catalog.jsonb_build_object('saved',true,'created',false,'id',existing.id,'state',existing.state);
 END IF;

 SELECT * INTO existing FROM public.garmin_training_plan
 WHERE client_request_id=p_request_id;
 IF FOUND THEN
   RETURN pg_catalog.jsonb_build_object('saved',false,'code','request_id_reused');
 END IF;

 title:=left(v.title||' · '||p_group,120);
 INSERT INTO public.garmin_training_plan(
  client_request_id,training_date,title,session_type,sport,
  notes,state,archive_workout_id,archive_group,archive_snapshot
 ) VALUES (
  p_request_id,p_day,title,'event','running',
  left('Originaltrainer: '||coalesce(nullif(v.coach_name,''),'nicht angegeben')||
       '. GARMIN_AI Archiv-Entwurf. Nicht in Garmin übertragen.',500),
  'draft',v.id,p_group,
  pg_catalog.jsonb_build_object(
   'schemaVersion',1,'title',v.title,'coachName',v.coach_name,
   'sourceLabel',v.source_label,'group',selected,
   'warmup',v.workout->'warmup','cooldown',v.workout->'cooldown'
  )
 ) RETURNING * INTO existing;
 RETURN pg_catalog.jsonb_build_object(
   'saved',true,'created',true,'id',existing.id,'state','draft');
EXCEPTION WHEN unique_violation THEN
  RETURN pg_catalog.jsonb_build_object('saved',false,'code','concurrent_duplicate');
END;
$$;
REVOKE ALL ON FUNCTION public.garmin_workout_archive_plan_with_appointment(uuid,text,date,uuid,jsonb)
 FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.garmin_workout_archive_plan_with_appointment(uuid,text,date,uuid,jsonb)
 TO service_role;
