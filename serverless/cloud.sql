BEGIN;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE TABLE release_state (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), revision bigint DEFAULT 1 NOT NULL,
 published bigint DEFAULT 0 NOT NULL, changed_at timestamptz DEFAULT now(),
 attempts int DEFAULT 0, retry_at timestamptz DEFAULT now(), failure text, last_success timestamptz,
 expiry_day date
);
INSERT INTO release_state DEFAULT VALUES;
CREATE TABLE editorial_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor text NOT NULL,
 at timestamptz DEFAULT now(), relation text, prior jsonb, result jsonb);
CREATE FUNCTION record_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 INSERT INTO editorial_log(actor,relation,prior,result) VALUES(coalesce(nullif(current_setting('app.actor',true),''),session_user),TG_TABLE_NAME,to_jsonb(OLD),to_jsonb(NEW));
 IF TG_TABLE_NAME <> 'visa_candidate' THEN
 UPDATE release_state SET revision=revision+1,changed_at=now(),attempts=0,retry_at=now(),failure=null;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER policy_change AFTER INSERT OR UPDATE OR DELETE ON visa_current FOR EACH ROW EXECUTE FUNCTION record_change();
CREATE TRIGGER route_change AFTER INSERT OR UPDATE OR DELETE ON visa_route_override FOR EACH ROW EXECUTE FUNCTION record_change();
CREATE TRIGGER review_change AFTER UPDATE ON visa_candidate FOR EACH ROW EXECUTE FUNCTION record_change();
CREATE TABLE daily_job(day date PRIMARY KEY,finished timestamptz);
CREATE TABLE monitor_event(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),source text,checked timestamptz DEFAULT now(), prior text,digest text,error text);
CREATE VIEW public_release AS SELECT revision::text,changed_at,d.as_of::text snapshot FROM release_state CROSS JOIN publication p JOIN dataset d ON d.id=p.dataset_id;
CREATE VIEW public_entry AS
 SELECT r.origin,r.dest,
 CASE WHEN r.expired THEN 'unknown' ELSE r.status END status,
 CASE WHEN NOT r.expired THEN r.stay_days END stay_days,
 CASE WHEN r.expired THEN 'unavailable' ELSE r.verification END verification,
 r.conditions,r.auth_type,r.evidence,r.verified::text,r.starts::text,r.ends::text,r.review_due,r.expired
 FROM resolved_policy r JOIN publication p USING(dataset_id);
CREATE VIEW public_routes AS SELECT visa,dest,rule FROM visa_route_override;
CREATE VIEW public_guides AS SELECT * FROM public_entry WHERE origin='IN' AND verification='verified'
 AND NOT review_due AND verified::date <= timezone('UTC',now())::date AND status<>'unknown' AND length(trim(conditions))>0 AND evidence LIKE 'https://%';
GRANT USAGE ON SCHEMA public TO pc_reader,pc_editor,pc_monitor,pc_export;
GRANT SELECT ON public_entry,public_guides,public_release TO pc_reader,pc_export;
GRANT SELECT ON public_routes TO pc_export;
GRANT SELECT ON country,publication,resolved_policy,visa_current,visa_version,visa_source,visa_candidate,visa_run,visa_route_override,release_state,monitor_event TO pc_editor;
GRANT INSERT ON visa_version,visa_current,visa_candidate,visa_run,visa_route_override TO pc_editor;
GRANT UPDATE ON visa_current,visa_candidate,visa_route_override TO pc_editor;
GRANT UPDATE(enabled) ON visa_source TO pc_editor;
GRANT SELECT ON visa_current,visa_version,visa_source,visa_run,release_state,daily_job TO pc_monitor;
GRANT UPDATE(checked,error,digest,etag) ON visa_source TO pc_monitor;
GRANT INSERT ON visa_candidate,monitor_event,daily_job,visa_run TO pc_monitor;
GRANT UPDATE ON daily_job,visa_run,release_state TO pc_monitor;
COMMIT;
