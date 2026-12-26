BEGIN;
ALTER ROLE pc_reader CONNECTION LIMIT 20;
INSERT INTO visa_source(id,dest,url,kind,license) VALUES
 ('hk-par','HK','https://www.immd.gov.hk/eng/services/visas/pre-arrival_registration_for_indian_nationals.html','official','Monitor only after checking access terms'),
 ('jp-visa','JP','https://www.in.emb-japan.go.jp/itpr_en/Visa.html','official','Monitor only after checking access terms')
ON CONFLICT DO NOTHING;
GRANT USAGE ON SCHEMA public TO pc_publisher;
GRANT SELECT ON release_state TO pc_publisher;
GRANT UPDATE(published, last_success, failure,attempts) ON release_state TO pc_publisher;
COMMIT;
