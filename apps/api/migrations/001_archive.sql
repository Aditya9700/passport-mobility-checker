CREATE TABLE country (
  code text PRIMARY KEY CHECK (code ~ '^[A-Z]{2}$'),
  name text UNIQUE NOT NULL,
  geo_id text
);

CREATE TABLE dataset (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  input_hash text UNIQUE NOT NULL,
  source_url text NOT NULL,
  profile text NOT NULL CHECK (profile = 'archive-v1'),
  as_of date NOT NULL,
  scoring_version text NOT NULL,
  built_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE policy (
  dataset_id uuid REFERENCES dataset,
  origin text REFERENCES country,
  dest text REFERENCES country,
  status text NOT NULL CHECK (status IN
    ('free', 'arrival', 'eta', 'evisa', 'required', 'restricted', 'unknown')),
  stay_days integer CHECK (stay_days > 0),
  PRIMARY KEY (dataset_id, origin, dest),
  CHECK (origin <> dest)
);

CREATE TABLE publication (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  dataset_id uuid NOT NULL REFERENCES dataset
);

CREATE VIEW archive_rankings AS
WITH scores AS (
  SELECT dataset_id, origin,
    count(*) FILTER (WHERE status IN ('free', 'arrival', 'eta'))::int AS score
  FROM policy
  GROUP BY dataset_id, origin
)
SELECT dataset_id, origin, score,
  dense_rank() OVER (PARTITION BY dataset_id ORDER BY score DESC)::int AS rank
FROM scores;
