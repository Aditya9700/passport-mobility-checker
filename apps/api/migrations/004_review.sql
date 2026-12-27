CREATE TABLE visa_source (
 id text PRIMARY KEY, origin text NOT NULL DEFAULT 'IN', dest text,
 url text NOT NULL, kind text NOT NULL, license text NOT NULL,
 enabled boolean NOT NULL DEFAULT false, checked timestamptz, digest text, etag text, error text
);
INSERT INTO visa_source(id,dest,url,kind,license) VALUES
('travelnow',null,'https://travelnow.info/open-data/changes.csv','dataset','TravelNow and Wikipedia contributors, CC BY-SA 4.0. Research leads only.'),
('uk-list','GB','https://www.gov.uk/api/content/guidance/immigration-rules/immigration-rules-appendix-visitor-visa-national-list','official','Crown copyright, Open Government Licence v3.0'),
('uk-carrier','GB','https://www.gov.uk/api/content/government/publications/uk-visa-requirements-list-for-carriers/uk-visa-requirements-for-international-carriers','official','Crown copyright, Open Government Licence v3.0');

CREATE TABLE visa_candidate (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 origin text REFERENCES country NOT NULL DEFAULT 'IN', dest text REFERENCES country NOT NULL,
 base uuid, evidence text, kind text NOT NULL, proposal text NOT NULL,
 fingerprint text UNIQUE NOT NULL, detected timestamptz DEFAULT now() NOT NULL,
 state text DEFAULT 'pending' NOT NULL CHECK(state IN ('pending','approved','rejected','superseded')),
 reviewer text, reason text, decided timestamptz, published_version uuid REFERENCES visa_version,
 FOREIGN KEY(origin,dest,base) REFERENCES visa_version(origin,dest,id)
);
CREATE INDEX visa_queue ON visa_candidate(origin,state,detected);
CREATE TABLE visa_run (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), started timestamptz DEFAULT now(), finished timestamptz,
 state text NOT NULL, checked int DEFAULT 0, candidates int DEFAULT 0, error text
);
CREATE UNIQUE INDEX visa_requested ON visa_run(state) WHERE state='queued';
