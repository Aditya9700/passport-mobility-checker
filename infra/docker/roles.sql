\getenv reader_password ATLAS_READER_PASSWORD
\getenv writer_password ATLAS_WRITER_PASSWORD
CREATE ROLE atlas_reader LOGIN PASSWORD :'reader_password';
CREATE ROLE atlas_writer LOGIN PASSWORD :'writer_password';
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO atlas_reader, atlas_writer;
