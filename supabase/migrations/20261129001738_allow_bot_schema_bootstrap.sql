-- n8n checks CREATE SCHEMA IF NOT EXISTS during startup, including existing schemas.
-- PostgreSQL requires database CREATE before checking schema existence.
-- This does not grant schema USAGE or table access to the private financial namespace.
GRANT CREATE ON DATABASE postgres TO granize_evolution;
