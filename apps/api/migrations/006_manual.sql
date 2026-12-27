ALTER TABLE visa_version ALTER COLUMN evidence DROP NOT NULL, ALTER COLUMN verified DROP NOT NULL;
ALTER TABLE visa_version ADD CHECK (verified IS NULL OR evidence IS NOT NULL);

CREATE OR REPLACE VIEW resolved_policy AS
SELECT d.id dataset_id,o.code origin,t.code dest,
  coalesce(v.status,p.status,'unknown') status,
  CASE WHEN v.id IS NULL THEN p.stay_days ELSE v.stay END stay_days,
  CASE WHEN v.id IS NOT NULL AND v.verified IS NULL THEN 'manual' WHEN v.id IS NOT NULL THEN 'verified'
       WHEN p.status IS NULL OR p.status='unknown' THEN 'unavailable'
       ELSE 'dataset' END verification,
  v.id AS version,v.conditions,v.auth_type,v.evidence,v.verified,v.starts,v.ends,
  (c.version IS NOT NULL AND v.id IS NULL) expired,
  coalesce(v.verified <= timezone('UTC',now())::date - 30 OR v.ends <= timezone('UTC',now())::date + 14,false) review_due
FROM dataset d CROSS JOIN country o JOIN country t ON o.code<>t.code
LEFT JOIN policy p ON p.dataset_id=d.id AND p.origin=o.code AND p.dest=t.code
LEFT JOIN visa_current c ON o.code='IN' AND c.origin=o.code AND c.dest=t.code
LEFT JOIN visa_version v ON v.id=c.version
  AND (v.starts IS NULL OR v.starts <= timezone('UTC',now())::date)
  AND (v.ends IS NULL OR v.ends >= timezone('UTC',now())::date);
