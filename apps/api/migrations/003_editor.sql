CREATE TABLE visa_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  origin text REFERENCES country NOT NULL,
  dest text REFERENCES country NOT NULL,
  status text NOT NULL CHECK(status IN ('free','arrival','eta','evisa','required','conditional','restricted','unknown')),
  stay integer CHECK(stay > 0),
  auth_type text,
  conditions text,
  evidence text NOT NULL CHECK(evidence LIKE 'https://%'),
  verified date NOT NULL,
  starts date,
  ends date,
  note text NOT NULL,
  editor text NOT NULL DEFAULT 'admin',
  published timestamptz NOT NULL DEFAULT now(),
  CHECK(origin <> dest AND (ends IS NULL OR starts IS NULL OR ends >= starts)),
  UNIQUE(origin,dest,id)
);
CREATE TABLE visa_current (
  origin text, dest text, version uuid NOT NULL,
  PRIMARY KEY(origin,dest),
  FOREIGN KEY(origin,dest,version) REFERENCES visa_version(origin,dest,id)
);

CREATE VIEW resolved_policy AS
SELECT p.dataset_id,p.origin,p.dest,
  coalesce(v.status,p.status) status,
  CASE WHEN v.id IS NULL THEN p.stay_days ELSE v.stay END stay_days,
  CASE WHEN v.id IS NOT NULL THEN 'verified' WHEN p.status='unknown' THEN 'unavailable' ELSE 'dataset' END verification,
  v.id AS version, v.conditions,v.auth_type,v.evidence,v.verified,v.starts,v.ends,
  (c.version IS NOT NULL AND v.id IS NULL) expired,
  coalesce(v.verified <= timezone('UTC',now())::date - 30 OR v.ends <= timezone('UTC',now())::date + 14,false) review_due
FROM policy p
LEFT JOIN visa_current c ON p.origin='IN' AND c.origin=p.origin AND c.dest=p.dest
LEFT JOIN visa_version v ON v.id=c.version
  AND (v.starts IS NULL OR v.starts <= timezone('UTC',now())::date)
  AND (v.ends IS NULL OR v.ends >= timezone('UTC',now())::date);

CREATE VIEW resolved_rankings AS
WITH scores AS (
 SELECT dataset_id,origin,count(*) FILTER(WHERE status IN ('free','arrival','eta'))::int score
 FROM resolved_policy GROUP BY dataset_id,origin
)
SELECT *, dense_rank() OVER(PARTITION BY dataset_id ORDER BY score DESC)::int AS rank FROM scores;
