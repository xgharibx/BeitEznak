-- ============================================================================
-- Project VEIL — Split-Brain Zero-PII & Encrypted Privacy Vault Migration
-- Version: 202612030001
-- Target:  Supabase / PostgreSQL 15+
--
-- ARCHITECTURAL INVARIANTS ENFORCED BY THIS MIGRATION:
--   1. Physical schema isolation:
--        - `core_zero_pii`: Strictly ZERO PII (no phone, real_name, email,
--          national_id, or passport columns anywhere).
--        - `privacy_vault`: Strictly AES-256-GCM encrypted PII blobs (`iv`,
--          `tag`, `data`) + ephemeral proxy DID routes with TTL bounds +
--          statutory 5-year encrypted Deal-Lock KYC records.
--   2. Zero cross-schema foreign keys so Core and Vault can be promoted to
--      physically separate Postgres instances / VPCs without schema changes.
--   3. Row-Level Security (RLS) enabled on EVERY table in BOTH schemas with
--      default-deny for `anon` and `authenticated` roles.
--   4. Public transparency limited strictly to the read-only view
--      `core_zero_pii.public_verified_leaderboard`.
--   5. Least-privilege Split-Brain service roles:
--        - `veil_core_service`  -> access ONLY to `core_zero_pii.*` (ZERO privileges on `privacy_vault.*`)
--        - `veil_vault_service` -> access ONLY to `privacy_vault.*` (ZERO privileges on `core_zero_pii.*`)
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. ISOLATED SPLIT-BRAIN SCHEMAS
-- ----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS core_zero_pii;
CREATE SCHEMA IF NOT EXISTS privacy_vault;

COMMENT ON SCHEMA core_zero_pii IS
  'Project VEIL Core Zero-PII Schema: pseudonymous buyer tokens, demand briefs, verified brokers, proposals, masked sessions, viewings, reviews, compliance telemetry, and client protection certificates. NEVER stores phone numbers, emails, legal names, or national IDs.';

COMMENT ON SCHEMA privacy_vault IS
  'Project VEIL Privacy Vault Schema: strictly AES-256-GCM encrypted MSISDNs, ephemeral proxy DID routing tables with TTL, and statutory Deal-Lock KYC ciphertexts. Excluded from PostgREST API and inaccessible to veil_core_service.';

-- Lock down default PUBLIC privileges immediately
REVOKE ALL ON SCHEMA core_zero_pii FROM PUBLIC;
REVOKE ALL ON SCHEMA privacy_vault FROM PUBLIC;

-- ============================================================================
-- 2. CORE ZERO-PII TABLES (Matches app/server/src/db/coreDb.ts 100%)
-- ============================================================================

-- 2.1 buyers (ZERO-PII: blind_buyer_id only — strictly NO phone/email/name/ID)
CREATE TABLE IF NOT EXISTS core_zero_pii.buyers (
  blind_buyer_id      TEXT        PRIMARY KEY,
  market              TEXT        NOT NULL CHECK (market IN ('cairo', 'dubai')),
  intent_tier         TEXT        NOT NULL CHECK (intent_tier IN ('explorer', 'silver', 'gold')),
  trust_score         INTEGER     NOT NULL CHECK (trust_score BETWEEN 0 AND 100),
  show_up_rate        INTEGER     NOT NULL CHECK (show_up_rate BETWEEN 0 AND 100),
  hold_status         TEXT        NOT NULL CHECK (hold_status IN ('none', 'pre_authorized', 'released', 'forfeited')),
  hold_amount_display TEXT,
  financial_badge     TEXT,
  quiet_hours_start   TEXT        NOT NULL CHECK (quiet_hours_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  quiet_hours_end     TEXT        NOT NULL CHECK (quiet_hours_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ghost_mode          BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_buyers_market_tier
  ON core_zero_pii.buyers (market, intent_tier);

CREATE INDEX IF NOT EXISTS idx_buyers_created_at
  ON core_zero_pii.buyers (created_at DESC);

-- 2.2 demand_briefs
CREATE TABLE IF NOT EXISTS core_zero_pii.demand_briefs (
  id                 TEXT           PRIMARY KEY,
  blind_buyer_id     TEXT           NOT NULL REFERENCES core_zero_pii.buyers (blind_buyer_id) ON DELETE RESTRICT,
  market             TEXT           NOT NULL CHECK (market IN ('cairo', 'dubai')),
  district           TEXT           NOT NULL,
  unit_type          TEXT           NOT NULL,
  budget_min         NUMERIC(16, 2) NOT NULL CHECK (budget_min >= 0),
  budget_max         NUMERIC(16, 2) NOT NULL CHECK (budget_max >= budget_min),
  currency           TEXT           NOT NULL CHECK (currency IN ('EGP', 'AED')),
  payment_mode       TEXT           NOT NULL CHECK (payment_mode IN ('cash', 'installments', 'mortgage')),
  down_payment       NUMERIC(16, 2) NOT NULL CHECK (down_payment >= 0),
  timeline_days      INTEGER        NOT NULL CHECK (timeline_days > 0),
  notes              TEXT           NOT NULL,
  clarity_score      INTEGER        NOT NULL CHECK (clarity_score BETWEEN 0 AND 100),
  intent_tier        TEXT           NOT NULL CHECK (intent_tier IN ('explorer', 'silver', 'gold')),
  buyer_trust_score  INTEGER        NOT NULL CHECK (buyer_trust_score BETWEEN 0 AND 100),
  financial_badge    TEXT,
  status             TEXT           NOT NULL CHECK (status IN ('open', 'matched', 'viewing', 'revealed', 'closed')),
  matched_broker_ids JSONB          NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(matched_broker_ids) = 'array'),
  created_at         TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_demand_briefs_buyer
  ON core_zero_pii.demand_briefs (blind_buyer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_demand_briefs_market_status
  ON core_zero_pii.demand_briefs (market, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_demand_briefs_matched_brokers_gin
  ON core_zero_pii.demand_briefs USING GIN (matched_broker_ids);

-- 2.3 brokers
CREATE TABLE IF NOT EXISTS core_zero_pii.brokers (
  id                   TEXT        PRIMARY KEY,
  name                 TEXT        NOT NULL,
  agency_name          TEXT        NOT NULL,
  market               TEXT        NOT NULL CHECK (market IN ('cairo', 'dubai')),
  districts            JSONB       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(districts) = 'array'),
  license_authority    TEXT        NOT NULL CHECK (license_authority IN ('GOEIC', 'DLD_RERA', 'REGA_FAL')),
  license_number       TEXT        NOT NULL,
  license_verified     BOOLEAN     NOT NULL DEFAULT TRUE,
  tier                 TEXT        NOT NULL CHECK (tier IN ('standard', 'pro', 'elite')),
  merit_score          INTEGER     NOT NULL CHECK (merit_score BETWEEN 0 AND 100),
  response_sla_minutes INTEGER     NOT NULL CHECK (response_sla_minutes >= 0),
  accuracy_rate        INTEGER     NOT NULL CHECK (accuracy_rate BETWEEN 0 AND 100),
  closed_deals         INTEGER     NOT NULL DEFAULT 0 CHECK (closed_deals >= 0),
  compliance_strikes   INTEGER     NOT NULL DEFAULT 0 CHECK (compliance_strikes >= 0),
  bait_strikes         INTEGER     NOT NULL DEFAULT 0 CHECK (bait_strikes >= 0),
  suspended            BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_brokers_license UNIQUE (license_authority, license_number)
);

CREATE INDEX IF NOT EXISTS idx_brokers_market_merit
  ON core_zero_pii.brokers (market, merit_score DESC, closed_deals DESC)
  WHERE license_verified = TRUE AND suspended = FALSE;

CREATE INDEX IF NOT EXISTS idx_brokers_districts_gin
  ON core_zero_pii.brokers USING GIN (districts);

-- 2.4 proposals
CREATE TABLE IF NOT EXISTS core_zero_pii.proposals (
  id                  TEXT           PRIMARY KEY,
  brief_id            TEXT           NOT NULL REFERENCES core_zero_pii.demand_briefs (id) ON DELETE RESTRICT,
  broker_id           TEXT           NOT NULL REFERENCES core_zero_pii.brokers (id) ON DELETE RESTRICT,
  project_name        TEXT           NOT NULL,
  district            TEXT           NOT NULL,
  unit_type           TEXT           NOT NULL,
  area_sqm            NUMERIC(10, 2) NOT NULL CHECK (area_sqm > 0),
  total_price         NUMERIC(16, 2) NOT NULL CHECK (total_price > 0),
  down_payment        NUMERIC(16, 2) NOT NULL CHECK (down_payment >= 0),
  installment_years   INTEGER        NOT NULL CHECK (installment_years >= 0),
  monthly_installment NUMERIC(16, 2) NOT NULL CHECK (monthly_installment >= 0),
  maintenance_fee_pct NUMERIC(5, 2)  NOT NULL CHECK (maintenance_fee_pct >= 0),
  delivery_year       INTEGER        NOT NULL CHECK (delivery_year BETWEEN 2020 AND 2050),
  notes               TEXT           NOT NULL,
  ai_audit_json       JSONB          NOT NULL CHECK (jsonb_typeof(ai_audit_json) = 'object'),
  status              TEXT           NOT NULL CHECK (status IN ('submitted', 'shortlisted', 'rejected', 'accepted')),
  created_at          TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_proposals_brief
  ON core_zero_pii.proposals (brief_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_proposals_broker
  ON core_zero_pii.proposals (broker_id, created_at DESC);

-- 2.5 sessions
CREATE TABLE IF NOT EXISTS core_zero_pii.sessions (
  id                        TEXT             PRIMARY KEY,
  brief_id                  TEXT             NOT NULL REFERENCES core_zero_pii.demand_briefs (id) ON DELETE RESTRICT,
  blind_buyer_id            TEXT             NOT NULL REFERENCES core_zero_pii.buyers (blind_buyer_id) ON DELETE RESTRICT,
  broker_id                 TEXT             NOT NULL REFERENCES core_zero_pii.brokers (id) ON DELETE RESTRICT,
  proxy_did                 TEXT             NOT NULL,
  status                    TEXT             NOT NULL CHECK (status IN ('active', 'burned', 'revealed')),
  ttl_expires_at            TIMESTAMPTZ      NOT NULL,
  burned_at                 TIMESTAMPTZ,
  burn_reason               TEXT,
  burn_latency_ms           DOUBLE PRECISION CHECK (burn_latency_ms IS NULL OR burn_latency_ms >= 0),
  revealed_at               TIMESTAMPTZ,
  client_protection_cert_id TEXT,
  created_at                TIMESTAMPTZ      NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_sessions_ttl_after_created CHECK (ttl_expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_sessions_buyer
  ON core_zero_pii.sessions (blind_buyer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sessions_broker
  ON core_zero_pii.sessions (broker_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sessions_brief_broker_open
  ON core_zero_pii.sessions (brief_id, broker_id)
  WHERE status IN ('active', 'revealed');

CREATE INDEX IF NOT EXISTS idx_sessions_status
  ON core_zero_pii.sessions (status);

-- 2.6 chat_messages
CREATE TABLE IF NOT EXISTS core_zero_pii.chat_messages (
  id               TEXT        PRIMARY KEY,
  session_id       TEXT        NOT NULL REFERENCES core_zero_pii.sessions (id) ON DELETE CASCADE,
  sender_role      TEXT        NOT NULL CHECK (sender_role IN ('buyer', 'broker', 'system')),
  sender_label     TEXT        NOT NULL,
  body             TEXT        NOT NULL,
  redacted         BOOLEAN     NOT NULL DEFAULT FALSE,
  redaction_reason TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_session_created
  ON core_zero_pii.chat_messages (session_id, created_at ASC);

-- 2.7 viewings
CREATE TABLE IF NOT EXISTS core_zero_pii.viewings (
  id                       TEXT        PRIMARY KEY,
  session_id               TEXT        NOT NULL REFERENCES core_zero_pii.sessions (id) ON DELETE RESTRICT,
  brief_id                 TEXT        NOT NULL REFERENCES core_zero_pii.demand_briefs (id) ON DELETE RESTRICT,
  blind_buyer_id           TEXT        NOT NULL REFERENCES core_zero_pii.buyers (blind_buyer_id) ON DELETE RESTRICT,
  broker_id                TEXT        NOT NULL REFERENCES core_zero_pii.brokers (id) ON DELETE RESTRICT,
  project_name             TEXT        NOT NULL,
  scheduled_at             TIMESTAMPTZ NOT NULL,
  qr_token                 TEXT        NOT NULL,
  checked_in_buyer         BOOLEAN     NOT NULL DEFAULT FALSE,
  checked_in_broker        BOOLEAN     NOT NULL DEFAULT FALSE,
  price_accuracy_confirmed BOOLEAN,
  status                   TEXT        NOT NULL CHECK (status IN ('scheduled', 'completed', 'no_show')),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_viewings_session
  ON core_zero_pii.viewings (session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_viewings_brief
  ON core_zero_pii.viewings (brief_id);

CREATE INDEX IF NOT EXISTS idx_viewings_buyer
  ON core_zero_pii.viewings (blind_buyer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_viewings_broker
  ON core_zero_pii.viewings (broker_id);

-- 2.8 double_blind_reviews
CREATE TABLE IF NOT EXISTS core_zero_pii.double_blind_reviews (
  id                TEXT        PRIMARY KEY,
  session_id        TEXT        NOT NULL UNIQUE REFERENCES core_zero_pii.sessions (id) ON DELETE RESTRICT,
  buyer_submitted   BOOLEAN     NOT NULL DEFAULT FALSE,
  broker_submitted  BOOLEAN     NOT NULL DEFAULT FALSE,
  revealed          BOOLEAN     NOT NULL DEFAULT FALSE,
  buyer_rating_json JSONB       CHECK (buyer_rating_json IS NULL OR jsonb_typeof(buyer_rating_json) = 'object'),
  broker_rating_json JSONB      CHECK (broker_rating_json IS NULL OR jsonb_typeof(broker_rating_json) = 'object'),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revealed_at       TIMESTAMPTZ
);

-- 2.9 compliance_events
CREATE TABLE IF NOT EXISTS core_zero_pii.compliance_events (
  id             TEXT        PRIMARY KEY,
  event_type     TEXT        NOT NULL CHECK (
    event_type IN (
      'anti_leakage_redaction',
      'bridge_burned',
      'bait_price_flag',
      'bait_viewing_strike',
      'auto_suspension',
      'manual_suspension_toggle',
      'spam_call_blocked',
      'quiet_hours_blocked'
    )
  ),
  severity       TEXT        NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  market         TEXT        NOT NULL CHECK (market IN ('cairo', 'dubai')),
  broker_id      TEXT        REFERENCES core_zero_pii.brokers (id) ON DELETE SET NULL,
  session_id     TEXT        REFERENCES core_zero_pii.sessions (id) ON DELETE SET NULL,
  blind_buyer_id TEXT        REFERENCES core_zero_pii.buyers (blind_buyer_id) ON DELETE SET NULL,
  summary        TEXT        NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_compliance_events_market_type
  ON core_zero_pii.compliance_events (market, event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_compliance_events_created
  ON core_zero_pii.compliance_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_compliance_events_broker
  ON core_zero_pii.compliance_events (broker_id)
  WHERE broker_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_compliance_events_session
  ON core_zero_pii.compliance_events (session_id)
  WHERE session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_compliance_events_buyer
  ON core_zero_pii.compliance_events (blind_buyer_id)
  WHERE blind_buyer_id IS NOT NULL;

-- 2.10 client_protection_certs
CREATE TABLE IF NOT EXISTS core_zero_pii.client_protection_certs (
  cert_id                     TEXT           PRIMARY KEY,
  session_id                  TEXT           NOT NULL REFERENCES core_zero_pii.sessions (id) ON DELETE RESTRICT,
  brief_id                    TEXT           NOT NULL REFERENCES core_zero_pii.demand_briefs (id) ON DELETE RESTRICT,
  blind_buyer_id              TEXT           NOT NULL REFERENCES core_zero_pii.buyers (blind_buyer_id) ON DELETE RESTRICT,
  broker_id                   TEXT           NOT NULL REFERENCES core_zero_pii.brokers (id) ON DELETE RESTRICT,
  broker_name                 TEXT           NOT NULL,
  agency_name                 TEXT           NOT NULL,
  market                      TEXT           NOT NULL CHECK (market IN ('cairo', 'dubai')),
  unit_code                   TEXT           NOT NULL,
  agreed_price                NUMERIC(16, 2) NOT NULL CHECK (agreed_price > 0),
  currency                    TEXT           NOT NULL CHECK (currency IN ('EGP', 'AED')),
  developer_commission_pct    NUMERIC(5, 2)  NOT NULL CHECK (developer_commission_pct >= 0),
  developer_commission_amount NUMERIC(16, 2) NOT NULL CHECK (developer_commission_amount >= 0),
  veil_platform_fee_amount    NUMERIC(16, 2) NOT NULL CHECK (veil_platform_fee_amount >= 0),
  broker_payout_amount        NUMERIC(16, 2) NOT NULL CHECK (broker_payout_amount >= 0),
  buyer_closing_perks_json    JSONB          NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(buyer_closing_perks_json) = 'array'),
  retention_years             INTEGER        NOT NULL DEFAULT 5 CHECK (retention_years >= 1),
  certificate_hash            TEXT           NOT NULL,
  issued_at                   TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_certs_issued_at
  ON core_zero_pii.client_protection_certs (issued_at DESC);

CREATE INDEX IF NOT EXISTS idx_certs_session
  ON core_zero_pii.client_protection_certs (session_id);

CREATE INDEX IF NOT EXISTS idx_certs_brief
  ON core_zero_pii.client_protection_certs (brief_id);

CREATE INDEX IF NOT EXISTS idx_certs_buyer
  ON core_zero_pii.client_protection_certs (blind_buyer_id);

CREATE INDEX IF NOT EXISTS idx_certs_broker
  ON core_zero_pii.client_protection_certs (broker_id);

-- Link sessions.client_protection_cert_id safely via deferrable FK
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fk_sessions_cert'
      AND conrelid = 'core_zero_pii.sessions'::regclass
  ) THEN
    ALTER TABLE core_zero_pii.sessions
      ADD CONSTRAINT fk_sessions_cert
      FOREIGN KEY (client_protection_cert_id)
      REFERENCES core_zero_pii.client_protection_certs (cert_id)
      ON DELETE SET NULL
      DEFERRABLE INITIALLY DEFERRED;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_sessions_cert
  ON core_zero_pii.sessions (client_protection_cert_id)
  WHERE client_protection_cert_id IS NOT NULL;

-- 2.11 idempotency_keys (Replay-safe write deduplication)
CREATE TABLE IF NOT EXISTS core_zero_pii.idempotency_keys (
  idempotency_key TEXT        PRIMARY KEY,
  route           TEXT        NOT NULL,
  actor_id        TEXT        NOT NULL,
  request_hash    TEXT        NOT NULL,
  response_status INTEGER     NOT NULL CHECK (response_status BETWEEN 100 AND 599),
  response_body   JSONB       NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
  CONSTRAINT chk_idempotency_ttl CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_idempotency_keys_expires_at
  ON core_zero_pii.idempotency_keys (expires_at);

CREATE INDEX IF NOT EXISTS idx_idempotency_keys_actor_route
  ON core_zero_pii.idempotency_keys (actor_id, route);

-- ============================================================================
-- 3. PRIVACY VAULT TABLES (Matches app/server/src/vault/vaultDb.ts 100%)
--    Strictly ZERO cross-schema foreign keys to preserve Split-Brain decoupling.
-- ============================================================================

-- 3.1 vault_identities (AES-256-GCM encrypted MSISDN + keyed HMAC phone_hash + TTL)
CREATE TABLE IF NOT EXISTS privacy_vault.vault_identities (
  blind_buyer_id  TEXT        PRIMARY KEY,
  phone_hash      TEXT        NOT NULL CHECK (phone_hash ~* '^[0-9a-f]{64}$'),
  encrypted_phone JSONB       NOT NULL,
  ttl_expires_at  TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_vault_identities_aes_gcm_structure CHECK (
    jsonb_typeof(encrypted_phone) = 'object'
    AND encrypted_phone ?& ARRAY['iv', 'tag', 'data']
    AND jsonb_typeof(encrypted_phone -> 'iv') = 'string'
    AND jsonb_typeof(encrypted_phone -> 'tag') = 'string'
    AND jsonb_typeof(encrypted_phone -> 'data') = 'string'
    AND (encrypted_phone ->> 'iv') ~* '^[0-9a-f]{24}$'
    AND (encrypted_phone ->> 'tag') ~* '^[0-9a-f]{32}$'
    AND (encrypted_phone ->> 'data') ~* '^[0-9a-f]{16,}$'
    AND (length(encrypted_phone ->> 'data') % 2) = 0
  ),
  CONSTRAINT chk_vault_identities_ttl_window CHECK (
    ttl_expires_at > created_at
    AND (ttl_expires_at - created_at) <= INTERVAL '90 days'
  )
);

CREATE INDEX IF NOT EXISTS idx_vault_identities_phone_hash
  ON privacy_vault.vault_identities (phone_hash);

CREATE INDEX IF NOT EXISTS idx_vault_identities_ttl_expires
  ON privacy_vault.vault_identities (ttl_expires_at);

-- 3.2 vault_proxy_routes (Ephemeral DID routing table for <200ms Burn the Bridge)
CREATE TABLE IF NOT EXISTS privacy_vault.vault_proxy_routes (
  session_id     TEXT        PRIMARY KEY,
  blind_buyer_id TEXT        NOT NULL,
  broker_id      TEXT        NOT NULL,
  proxy_did      TEXT        NOT NULL,
  status         TEXT        NOT NULL CHECK (status IN ('active', 'burned')),
  ttl_expires_at TIMESTAMPTZ NOT NULL,
  burned_at      TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_vault_proxy_routes_ttl_window CHECK (
    ttl_expires_at > created_at
    AND (ttl_expires_at - created_at) <= INTERVAL '30 days'
  ),
  CONSTRAINT chk_vault_proxy_routes_burn_state CHECK (
    (status = 'active' AND burned_at IS NULL)
    OR (status = 'burned' AND burned_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_vault_proxy_routes_did
  ON privacy_vault.vault_proxy_routes (proxy_did);

CREATE UNIQUE INDEX IF NOT EXISTS idx_vault_proxy_routes_active_did_unique
  ON privacy_vault.vault_proxy_routes (proxy_did)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_vault_proxy_routes_ttl_expires
  ON privacy_vault.vault_proxy_routes (ttl_expires_at)
  WHERE status = 'active';

-- 3.3 vault_deal_kyc (Statutory 5-year encrypted AML/KYC records — Deal Lock ONLY)
CREATE TABLE IF NOT EXISTS privacy_vault.vault_deal_kyc (
  cert_id                   TEXT        PRIMARY KEY,
  session_id                TEXT        NOT NULL,
  blind_buyer_id            TEXT        NOT NULL,
  encrypted_kyc_blob        JSONB       NOT NULL,
  retention_years           INTEGER     NOT NULL DEFAULT 5 CHECK (retention_years BETWEEN 5 AND 10),
  statutory_retention_until TIMESTAMPTZ NOT NULL,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_vault_deal_kyc_aes_gcm_structure CHECK (
    jsonb_typeof(encrypted_kyc_blob) = 'object'
    AND encrypted_kyc_blob ?& ARRAY['iv', 'tag', 'data']
    AND jsonb_typeof(encrypted_kyc_blob -> 'iv') = 'string'
    AND jsonb_typeof(encrypted_kyc_blob -> 'tag') = 'string'
    AND jsonb_typeof(encrypted_kyc_blob -> 'data') = 'string'
    AND (encrypted_kyc_blob ->> 'iv') ~* '^[0-9a-f]{24}$'
    AND (encrypted_kyc_blob ->> 'tag') ~* '^[0-9a-f]{32}$'
    AND (encrypted_kyc_blob ->> 'data') ~* '^[0-9a-f]{16,}$'
    AND (length(encrypted_kyc_blob ->> 'data') % 2) = 0
  ),
  CONSTRAINT chk_vault_deal_kyc_retention_window CHECK (
    statutory_retention_until > created_at
    AND (statutory_retention_until - created_at) >= (retention_years * INTERVAL '365 days')
  )
);

CREATE INDEX IF NOT EXISTS idx_vault_deal_kyc_buyer
  ON privacy_vault.vault_deal_kyc (blind_buyer_id);

CREATE INDEX IF NOT EXISTS idx_vault_deal_kyc_retention
  ON privacy_vault.vault_deal_kyc (statutory_retention_until);

-- ============================================================================
-- 4. PUBLIC READ-ONLY TRANSPARENCY VIEW
-- ============================================================================
CREATE OR REPLACE VIEW core_zero_pii.public_verified_leaderboard
WITH (security_barrier = true) AS
SELECT
  id,
  name,
  agency_name,
  market,
  districts,
  license_authority,
  license_number,
  license_verified,
  tier,
  merit_score,
  response_sla_minutes,
  accuracy_rate,
  closed_deals
FROM core_zero_pii.brokers
WHERE license_verified = TRUE
  AND suspended = FALSE
ORDER BY merit_score DESC, closed_deals DESC;

COMMENT ON VIEW core_zero_pii.public_verified_leaderboard IS
  'Read-only verified broker merit leaderboard exposed to public/anon clients. Excludes suspended brokers, compliance strikes, bait strikes, and all buyer/session data.';

-- ============================================================================
-- 5. SCHEDULED TTL EVICTION HELPERS (Designed for Supabase pg_cron)
-- ============================================================================
CREATE OR REPLACE FUNCTION privacy_vault.purge_expired_routes()
RETURNS TABLE (
  purged_routes_count     INTEGER,
  purged_identities_count INTEGER,
  executed_at             TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = privacy_vault, pg_catalog
AS $$
DECLARE
  v_routes_deleted     INTEGER := 0;
  v_identities_deleted INTEGER := 0;
  v_now                TIMESTAMPTZ := NOW();
BEGIN
  -- 1. Permanently evict expired or burned ephemeral proxy DID routes
  DELETE FROM privacy_vault.vault_proxy_routes
  WHERE ttl_expires_at <= v_now
     OR status = 'burned';
  GET DIAGNOSTICS v_routes_deleted = ROW_COUNT;

  -- 2. Purge expired buyer identities unless held under active statutory KYC retention
  DELETE FROM privacy_vault.vault_identities vi
  WHERE vi.ttl_expires_at <= v_now
    AND NOT EXISTS (
      SELECT 1
      FROM privacy_vault.vault_deal_kyc kyc
      WHERE kyc.blind_buyer_id = vi.blind_buyer_id
        AND kyc.statutory_retention_until > v_now
    );
  GET DIAGNOSTICS v_identities_deleted = ROW_COUNT;

  RETURN QUERY SELECT v_routes_deleted, v_identities_deleted, v_now;
END;
$$;

COMMENT ON FUNCTION privacy_vault.purge_expired_routes() IS
  'Evicts expired/burned proxy DID routes and expired ephemeral identities (preserving active statutory Deal-Lock KYC holds). Schedule via pg_cron every 5 minutes.';

REVOKE ALL ON FUNCTION privacy_vault.purge_expired_routes() FROM PUBLIC;

CREATE OR REPLACE FUNCTION core_zero_pii.purge_expired_idempotency_keys()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = core_zero_pii, pg_catalog
AS $$
DECLARE
  v_deleted INTEGER := 0;
BEGIN
  DELETE FROM core_zero_pii.idempotency_keys
  WHERE expires_at <= NOW();
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

COMMENT ON FUNCTION core_zero_pii.purge_expired_idempotency_keys() IS
  'Purges expired write idempotency records from core_zero_pii.idempotency_keys. Schedule via pg_cron hourly.';

REVOKE ALL ON FUNCTION core_zero_pii.purge_expired_idempotency_keys() FROM PUBLIC;

-- ============================================================================
-- 6. ROW-LEVEL SECURITY (RLS) ON EVERY TABLE IN BOTH SCHEMAS
--    Default-deny for anon & authenticated: NO permissive policies are created
--    for public/client roles on any base table.
-- ============================================================================

-- Core Zero-PII tables (11 tables)
ALTER TABLE core_zero_pii.buyers                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE core_zero_pii.demand_briefs           ENABLE ROW LEVEL SECURITY;
ALTER TABLE core_zero_pii.brokers                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE core_zero_pii.proposals               ENABLE ROW LEVEL SECURITY;
ALTER TABLE core_zero_pii.sessions                ENABLE ROW LEVEL SECURITY;
ALTER TABLE core_zero_pii.chat_messages           ENABLE ROW LEVEL SECURITY;
ALTER TABLE core_zero_pii.viewings                ENABLE ROW LEVEL SECURITY;
ALTER TABLE core_zero_pii.double_blind_reviews    ENABLE ROW LEVEL SECURITY;
ALTER TABLE core_zero_pii.compliance_events       ENABLE ROW LEVEL SECURITY;
ALTER TABLE core_zero_pii.client_protection_certs ENABLE ROW LEVEL SECURITY;
ALTER TABLE core_zero_pii.idempotency_keys        ENABLE ROW LEVEL SECURITY;

-- Privacy Vault tables (3 tables)
ALTER TABLE privacy_vault.vault_identities        ENABLE ROW LEVEL SECURITY;
ALTER TABLE privacy_vault.vault_proxy_routes      ENABLE ROW LEVEL SECURITY;
ALTER TABLE privacy_vault.vault_deal_kyc          ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 7. LEAST-PRIVILEGE SPLIT-BRAIN ROLES, GRANTS & RLS POLICIES
--
--    PRODUCTION DBA / SUPABASE PROVISIONING GUIDE:
--      Create login credentials for the two isolated backend connection pools
--      using separate secrets in your secrets manager (CORE_DATABASE_URL vs
--      VAULT_DATABASE_URL). NEVER share credentials between Core and Vault:
--
--        CREATE ROLE veil_core_app LOGIN PASSWORD '<STRONG_CORE_PASSWORD>' IN ROLE veil_core_service;
--        CREATE ROLE veil_vault_app LOGIN PASSWORD '<STRONG_VAULT_PASSWORD>' IN ROLE veil_vault_service;
--
--    SECURITY GUARANTEE:
--      - `veil_core_service` has ZERO privileges on `privacy_vault` schema,
--        tables, or functions (verified in CI and supabase/README.md).
--      - `veil_vault_service` has ZERO privileges on `core_zero_pii` schema
--        or tables.
--      - `anon` and `authenticated` have ZERO direct table privileges on
--        either schema; they may ONLY SELECT from
--        `core_zero_pii.public_verified_leaderboard`.
-- ============================================================================

-- 7.1 Provision non-login least-privilege group roles (safe on managed Supabase & vanilla PG)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'veil_core_service') THEN
    CREATE ROLE veil_core_service NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'veil_vault_service') THEN
    CREATE ROLE veil_vault_service NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Insufficient privilege to create roles automatically; provision veil_core_service and veil_vault_service via Supabase SQL Editor as postgres.';
END $$;

-- 7.2 Explicitly revoke direct table/schema access from Supabase public roles
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON SCHEMA privacy_vault FROM anon;
    REVOKE ALL ON ALL TABLES IN SCHEMA privacy_vault FROM anon;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA privacy_vault FROM anon;
    REVOKE ALL ON ALL TABLES IN SCHEMA core_zero_pii FROM anon;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA core_zero_pii FROM anon;

    GRANT USAGE ON SCHEMA core_zero_pii TO anon;
    GRANT SELECT ON core_zero_pii.public_verified_leaderboard TO anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON SCHEMA privacy_vault FROM authenticated;
    REVOKE ALL ON ALL TABLES IN SCHEMA privacy_vault FROM authenticated;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA privacy_vault FROM authenticated;
    REVOKE ALL ON ALL TABLES IN SCHEMA core_zero_pii FROM authenticated;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA core_zero_pii FROM authenticated;

    GRANT USAGE ON SCHEMA core_zero_pii TO authenticated;
    GRANT SELECT ON core_zero_pii.public_verified_leaderboard TO authenticated;
  END IF;
END $$;

-- 7.3 Bind strict Split-Brain grants & RLS policies for veil_core_service
DO $$
DECLARE
  tbl TEXT;
  core_tables TEXT[] := ARRAY[
    'buyers',
    'demand_briefs',
    'brokers',
    'proposals',
    'sessions',
    'chat_messages',
    'viewings',
    'double_blind_reviews',
    'compliance_events',
    'client_protection_certs',
    'idempotency_keys'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'veil_core_service') THEN
    -- Explicit ZERO access to privacy_vault
    REVOKE ALL ON SCHEMA privacy_vault FROM veil_core_service;
    REVOKE ALL ON ALL TABLES IN SCHEMA privacy_vault FROM veil_core_service;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA privacy_vault FROM veil_core_service;

    -- Scoped access strictly to core_zero_pii
    GRANT USAGE ON SCHEMA core_zero_pii TO veil_core_service;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA core_zero_pii TO veil_core_service;
    GRANT EXECUTE ON FUNCTION core_zero_pii.purge_expired_idempotency_keys() TO veil_core_service;

    FOREACH tbl IN ARRAY core_tables LOOP
      EXECUTE format('DROP POLICY IF EXISTS veil_core_service_all ON core_zero_pii.%I', tbl);
      EXECUTE format(
        'CREATE POLICY veil_core_service_all ON core_zero_pii.%I FOR ALL TO veil_core_service USING (true) WITH CHECK (true)',
        tbl
      );
    END LOOP;
  END IF;
END $$;

-- 7.4 Bind strict Split-Brain grants & RLS policies for veil_vault_service
DO $$
DECLARE
  tbl TEXT;
  vault_tables TEXT[] := ARRAY[
    'vault_identities',
    'vault_proxy_routes',
    'vault_deal_kyc'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'veil_vault_service') THEN
    -- Explicit ZERO access to core_zero_pii
    REVOKE ALL ON SCHEMA core_zero_pii FROM veil_vault_service;
    REVOKE ALL ON ALL TABLES IN SCHEMA core_zero_pii FROM veil_vault_service;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA core_zero_pii FROM veil_vault_service;

    -- Scoped access strictly to privacy_vault
    GRANT USAGE ON SCHEMA privacy_vault TO veil_vault_service;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA privacy_vault TO veil_vault_service;
    GRANT EXECUTE ON FUNCTION privacy_vault.purge_expired_routes() TO veil_vault_service;

    FOREACH tbl IN ARRAY vault_tables LOOP
      EXECUTE format('DROP POLICY IF EXISTS veil_vault_service_all ON privacy_vault.%I', tbl);
      EXECUTE format(
        'CREATE POLICY veil_vault_service_all ON privacy_vault.%I FOR ALL TO veil_vault_service USING (true) WITH CHECK (true)',
        tbl
      );
    END LOOP;
  END IF;
END $$;

COMMIT;
