-- Dedicated private namespace for the shared Granize WhatsApp gateway.
-- Credentials are provisioned separately and never committed.
CREATE ROLE granize_evolution NOLOGIN NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION CONNECTION LIMIT 4;
GRANT granize_evolution TO postgres;
CREATE SCHEMA evolution AUTHORIZATION granize_evolution;
REVOKE ALL ON SCHEMA evolution FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE granize_evolution IN SCHEMA evolution REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE granize_evolution IN SCHEMA evolution REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE granize_evolution IN SCHEMA evolution REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated;
ALTER ROLE granize_evolution SET search_path = evolution, pg_catalog;
