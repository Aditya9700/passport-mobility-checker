-- A null rule suppresses a bundled route, even after a redeploy.
CREATE TABLE visa_route_override (
  visa text NOT NULL CHECK (visa IN ('us','uk','schengen')),
  dest text NOT NULL CHECK (dest <> 'IN' AND dest ~ '^[A-Z]{2,3}$'),
  rule jsonb,
  revision integer NOT NULL DEFAULT 1,
  PRIMARY KEY (visa, dest)
);
