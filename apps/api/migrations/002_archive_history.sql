CREATE TABLE archive_history (
  dataset_id uuid PRIMARY KEY REFERENCES dataset
);

CREATE INDEX policy_unknown ON policy (dataset_id) WHERE status = 'unknown';
