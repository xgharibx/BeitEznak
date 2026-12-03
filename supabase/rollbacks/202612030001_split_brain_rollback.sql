-- ============================================================================
-- Project VEIL — Deterministic Rollback for Migration 202612030001
--
-- WARNING (OPERATORS):
--   This script DROPS both `privacy_vault` and `core_zero_pii` schemas and
--   ALL data inside them. Take an encrypted backup BEFORE executing!
--
--   IMPORTANT FOR SUPABASE CLI:
--   Run this file explicitly via `psql` during an approved rollback window:
--     psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/202612030001_split_brain_rollback.sql
--     supabase migration repair --status reverted 202612030001
--
--   Do NOT include *_rollback.sql in automatic `supabase db push` runs; see
--   supabase/README.md for the exact migration workflow.
-- ============================================================================

BEGIN;

-- 1. Unschedule pg_cron jobs cleanly if pg_cron is installed
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname IN (
      'veil_purge_expired_routes',
      'veil_purge_expired_idempotency_keys'
    );
  END IF;
END $$;

-- 2. Drop public read-only views
DROP VIEW IF EXISTS core_zero_pii.public_verified_leaderboard;

-- 3. Drop helper functions
DROP FUNCTION IF EXISTS privacy_vault.purge_expired_routes();
DROP FUNCTION IF EXISTS core_zero_pii.purge_expired_idempotency_keys();

-- 4. Drop Privacy Vault tables
DROP TABLE IF EXISTS privacy_vault.vault_deal_kyc;
DROP TABLE IF EXISTS privacy_vault.vault_proxy_routes;
DROP TABLE IF EXISTS privacy_vault.vault_identities;

-- 5. Drop Core Zero-PII tables in reverse foreign-key dependency order
ALTER TABLE IF EXISTS core_zero_pii.sessions
  DROP CONSTRAINT IF EXISTS fk_sessions_cert;

DROP TABLE IF EXISTS core_zero_pii.idempotency_keys;
DROP TABLE IF EXISTS core_zero_pii.compliance_events;
DROP TABLE IF EXISTS core_zero_pii.double_blind_reviews;
DROP TABLE IF EXISTS core_zero_pii.viewings;
DROP TABLE IF EXISTS core_zero_pii.chat_messages;
DROP TABLE IF EXISTS core_zero_pii.client_protection_certs;
DROP TABLE IF EXISTS core_zero_pii.sessions;
DROP TABLE IF EXISTS core_zero_pii.proposals;
DROP TABLE IF EXISTS core_zero_pii.brokers;
DROP TABLE IF EXISTS core_zero_pii.demand_briefs;
DROP TABLE IF EXISTS core_zero_pii.buyers;

-- 6. Revoke schema privileges before dropping schemas (RESTRICT verifies clean teardown)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'veil_core_service') THEN
    REVOKE ALL ON SCHEMA core_zero_pii FROM veil_core_service;
    REVOKE ALL ON SCHEMA privacy_vault FROM veil_core_service;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'veil_vault_service') THEN
    REVOKE ALL ON SCHEMA core_zero_pii FROM veil_vault_service;
    REVOKE ALL ON SCHEMA privacy_vault FROM veil_vault_service;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON SCHEMA core_zero_pii FROM anon;
    REVOKE ALL ON SCHEMA privacy_vault FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON SCHEMA core_zero_pii FROM authenticated;
    REVOKE ALL ON SCHEMA privacy_vault FROM authenticated;
  END IF;
END $$;

-- 7. Drop isolated schemas deterministically (RESTRICT fails if any unexpected object remains)
DROP SCHEMA IF EXISTS privacy_vault RESTRICT;
DROP SCHEMA IF EXISTS core_zero_pii RESTRICT;

-- Note: Non-login service roles (`veil_core_service`, `veil_vault_service`) are
-- intentionally retained so active role memberships / connection pool configs
-- do not fail unexpectedly. To remove them manually after revoking login users:
--   DROP ROLE IF EXISTS veil_core_service;
--   DROP ROLE IF EXISTS veil_vault_service;

COMMIT;
