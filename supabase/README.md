# Project VEIL — Supabase Split-Brain PostgreSQL Setup

> **Live Provisioned Project (Active & Verified):**
> - **Project Name:** `project-veil`
> - **Project Ref:** `jcibgdjjrelmwckropjp`
> - **Region:** `eu-central-1` (Frankfurt — PostgreSQL 17.12)
> - **API URL:** `https://jcibgdjjrelmwckropjp.supabase.co`
> - **Publishable Key:** `sb_publishable_YrRCG1aFG4RYZ0eARqr9oA_zfuFLh-B`
> - **Live Status:** `split_brain_schemas_and_rls` applied (14/14 tables with RLS enabled, 0 PII columns in `core_zero_pii`, 12 Cairo/Dubai verified brokers seeded, 0 Supabase Security Advisor lints).

This directory contains the production PostgreSQL schema, Row-Level Security (RLS) policies, TTL eviction routines, deterministic rollback script, and Cairo/Dubai verified broker seed data for **Project VEIL**.

## Split-Brain Schema Topology

| Schema | Purpose | Exposed via PostgREST? | Accessible by `veil_core_service`? | Accessible by `veil_vault_service`? |
| :--- | :--- | :--- | :--- | :--- |
| `core_zero_pii` | Buyers (pseudonymous `BUY-XXXX` only), briefs, brokers, proposals, masked sessions, chat, viewings, reviews, compliance telemetry, protection certs, idempotency keys | **Only** read-only view `public_verified_leaderboard` | **Yes** (CRUD + idempotency cleanup) | **No (ZERO privileges)** |
| `privacy_vault` | AES-256-GCM encrypted MSISDNs, ephemeral proxy DID routes (`<200ms` Burn the Bridge), statutory 5-year encrypted Deal-Lock KYC blobs | **NEVER** (excluded from `api.schemas`) | **No (ZERO privileges)** | **Yes** (CRUD + `purge_expired_routes()`) |

---

## 1. Prerequisites

- [Supabase CLI](https://supabase.com/docs/guides/cli) (`supabase --version`)
- PostgreSQL client (`psql`) for direct verification and rollback execution
- A provisioned Supabase project (recommended region: `eu-central-1` Frankfurt or `me-central-1` UAE for Cairo/Dubai low latency)

---

## 2. Link & Push Migrations to Supabase

Only forward migrations live in `supabase/migrations/` (the explicit rollback script lives safely under `supabase/rollbacks/`), so `supabase db push` executes cleanly on the first run.

### Option A — Supabase CLI (`supabase link` + `supabase db push`)

```powershell
# 1. Authenticate CLI and link your project
supabase login
supabase link --project-ref <YOUR_SUPABASE_PROJECT_REF>

# 2. Preview and push forward migrations
supabase db push --dry-run
supabase db push
```

### Option B — Direct `psql` (Recommended for CI/CD & strict change control)

```powershell
$env:SUPABASE_DB_URL = "postgresql://postgres:<DB_PASSWORD>@db.<PROJECT_REF>.supabase.co:5432/postgres?sslmode=require"

psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/202612030001_split_brain_init.sql
```

### Seed Verified Cairo & Dubai Brokers (Idempotent)

```powershell
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/seed.sql
```

---

## 3. Provision Least-Privilege Split-Brain App Credentials

Never connect the application backend as `postgres` or `service_role` in production. Provision two dedicated login roles inheriting from the migration's isolated group roles:

```sql
-- Run once in Supabase SQL Editor (replace placeholders with 32+ char random secrets)
CREATE ROLE veil_core_app  LOGIN PASSWORD '<GENERATE_STRONG_CORE_PASSWORD>'  IN ROLE veil_core_service;
CREATE ROLE veil_vault_app LOGIN PASSWORD '<GENERATE_STRONG_VAULT_PASSWORD>' IN ROLE veil_vault_service;

-- Confirm PostgREST only exposes public + core_zero_pii (NEVER privacy_vault)
ALTER ROLE authenticator SET pgrst.db_schemas = 'public, core_zero_pii';
NOTIFY pgrst, 'reload config';
```

Store the two connection strings separately in your deployment secrets manager:
- `CORE_DATABASE_URL` -> uses `veil_core_app`
- `VAULT_DATABASE_URL` -> uses `veil_vault_app`

---

## 4. Enable `pg_cron` Scheduled TTL Cleanup

In Supabase Dashboard -> **Database -> Extensions**, enable `pg_cron`, then schedule both cleanup jobs:

```sql
-- Evict expired/burned proxy DID routes and expired buyer identities every 5 minutes
SELECT cron.schedule(
  'veil_purge_expired_routes',
  '*/5 * * * *',
  $$SELECT * FROM privacy_vault.purge_expired_routes();$$
);

-- Evict expired API idempotency keys hourly
SELECT cron.schedule(
  'veil_purge_expired_idempotency_keys',
  '0 * * * *',
  $$SELECT core_zero_pii.purge_expired_idempotency_keys();$$
);

-- Verify scheduled jobs
SELECT jobid, jobname, schedule, command FROM cron.job;
```

---

## 5. Verify Zero-PII Isolation & RLS Enforcement

Run the following verification checks in `psql` or Supabase SQL Editor after pushing:

```sql
-- 1. Verify ZERO forbidden PII columns exist anywhere in core_zero_pii (must return 0 rows!)
SELECT table_name, column_name
FROM information_schema.columns
WHERE table_schema = 'core_zero_pii'
  AND lower(column_name) IN (
    'phone', 'phone_number', 'msisdn', 'mobile', 'email',
    'real_name', 'full_name', 'legal_name', 'legal_full_name',
    'national_id', 'passport', 'national_id_or_passport'
  );

-- 2. Verify RLS is enabled on ALL 14 tables across both schemas (all must show rowsecurity = true)
SELECT schemaname, tablename, rowsecurity
FROM pg_tables
WHERE schemaname IN ('core_zero_pii', 'privacy_vault')
ORDER BY schemaname, tablename;

-- 3. Verify veil_core_service has ZERO privileges on privacy_vault (all must return false!)
SELECT
  has_schema_privilege('veil_core_service', 'privacy_vault', 'USAGE') AS core_has_vault_schema,
  has_table_privilege('veil_core_service', 'privacy_vault.vault_identities', 'SELECT') AS core_has_vault_identities,
  has_table_privilege('veil_core_service', 'privacy_vault.vault_proxy_routes', 'SELECT') AS core_has_vault_routes,
  has_table_privilege('veil_core_service', 'privacy_vault.vault_deal_kyc', 'SELECT') AS core_has_vault_kyc;

-- 4. Verify anon can ONLY read the curated verified leaderboard view
SELECT
  has_table_privilege('anon', 'core_zero_pii.public_verified_leaderboard', 'SELECT') AS anon_can_read_leaderboard,
  has_table_privilege('anon', 'core_zero_pii.buyers', 'SELECT') AS anon_can_read_buyers,
  has_schema_privilege('anon', 'privacy_vault', 'USAGE') AS anon_can_access_vault;

-- 5. Confirm 12 seeded Cairo & Dubai brokers appear on the leaderboard view
SELECT market, COUNT(*) AS verified_brokers
FROM core_zero_pii.public_verified_leaderboard
GROUP BY market
ORDER BY market;
```

---

## 6. Deterministic Rollback

If an emergency schema rollback is required (after taking an encrypted database backup):

```powershell
psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/rollbacks/202612030001_split_brain_rollback.sql

# Mark migration reverted in Supabase migration history (if pushed via CLI)
supabase migration repair --status reverted 202612030001
```
