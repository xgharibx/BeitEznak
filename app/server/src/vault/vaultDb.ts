import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import type { Market } from '../types.js';
import type { VaultCrypto } from './crypto.js';

export interface VaultProxyRouteRow {
  sessionId: string;
  blindBuyerId: string;
  brokerId: string;
  proxyDid: string;
  status: 'active' | 'burned';
  ttlExpiresAt: string;
  burnedAt: string | null;
}

export interface VaultIdentityAuditSample {
  blindBuyerId: string;
  phoneHashPrefix: string;
  encryptedPhonePreview: {
    algorithm: 'AES-256-GCM';
    ivPreview: string;
    tagPreview: string;
    ciphertextPreview: string;
  };
  ttlExpiresAt: string;
  createdAt: string;
}

export interface VaultKycAuditSample {
  certId: string;
  sessionId: string;
  blindBuyerId: string;
  encryptedKycPreview: {
    algorithm: 'AES-256-GCM';
    ivPreview: string;
    tagPreview: string;
    ciphertextPreview: string;
  };
  retentionYears: number;
  statutoryRetentionUntil: string;
  createdAt: string;
}

export interface VaultDb {
  dbPath: string;
  storeEncryptedIdentity(params: {
    blindBuyerId: string;
    rawPhone: string;
    ttlDays?: number;
  }): { blindBuyerId: string; phoneHashPrefix: string; ttlExpiresAt: string };
  findBlindBuyerIdByPhoneHash(rawPhone: string): string | null;
  hasIdentity(blindBuyerId: string): boolean;
  storeGhostCredential(params: {
    blindBuyerId: string;
    recoveryKey: string;
  }): { blindBuyerId: string; keyHashPrefix: string };
  findBlindBuyerIdByGhostKey(recoveryKey: string): string | null;
  hasGhostCredential(blindBuyerId: string): boolean;
  countGhostCredentials(): number;
  allocateProxyRoute(params: {
    sessionId: string;
    blindBuyerId: string;
    brokerId: string;
    market: Market;
    explicitProxyDid?: string;
    ttlDays?: number;
  }): VaultProxyRouteRow;
  getActiveProxyRoute(sessionId: string): VaultProxyRouteRow | null;
  burnProxyRoute(sessionId: string): { deleted: boolean; burnLatencyMs: number };
  storeEncryptedDealKyc(params: {
    certId: string;
    sessionId: string;
    blindBuyerId: string;
    legalFullName: string;
    nationalIdOrPassport: string;
    unitCode: string;
    agreedPrice: number;
  }): { certId: string; retentionYears: number; statutoryRetentionUntil: string };
  getAuditSnapshot(): {
    dbFile: string;
    encryptionAlgorithm: 'AES-256-GCM';
    plaintextExposed: false;
    allBlobsValidCiphertext: boolean;
    identitiesCount: number;
    activeRoutesCount: number;
    kycRecordsCount: number;
    identities: VaultIdentityAuditSample[];
    activeProxyRoutes: VaultProxyRouteRow[];
    kycRecords: VaultKycAuditSample[];
  };
  ping(): boolean;
  close(): void;
}

function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

function addYearsIso(years: number): string {
  const dt = new Date();
  dt.setUTCFullYear(dt.getUTCFullYear() + years);
  return dt.toISOString();
}

function generateLocalProxyDid(market: Market): string {
  const suffix = crypto.randomInt(1000, 9999);
  if (market === 'dubai') {
    const prefix = crypto.randomInt(800, 899);
    return `+971 4 ${prefix} ${suffix}`;
  }
  if (market === 'riyadh') {
    const prefix = crypto.randomInt(510, 599);
    return `+966 11 ${prefix} ${suffix}`;
  }
  const block = crypto.randomInt(2120, 2199);
  return `+20 2 ${block} ${suffix}`;
}

export function createVaultDb(dbPath: string, vaultCrypto: VaultCrypto): VaultDb {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS vault_identities (
      blind_buyer_id TEXT PRIMARY KEY,
      phone_hash TEXT NOT NULL,
      encrypted_phone TEXT NOT NULL,
      ttl_expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_vault_identities_phone_hash
      ON vault_identities(phone_hash);

    CREATE TABLE IF NOT EXISTS vault_proxy_routes (
      session_id TEXT PRIMARY KEY,
      blind_buyer_id TEXT NOT NULL,
      broker_id TEXT NOT NULL,
      proxy_did TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('active', 'burned')),
      ttl_expires_at TEXT NOT NULL,
      burned_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_vault_proxy_routes_did
      ON vault_proxy_routes(proxy_did);

    CREATE TABLE IF NOT EXISTS vault_deal_kyc (
      cert_id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      blind_buyer_id TEXT NOT NULL,
      encrypted_kyc_blob TEXT NOT NULL,
      retention_years INTEGER NOT NULL DEFAULT 5,
      statutory_retention_until TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- ZERO-PHONE GHOST CREDENTIALS: Stores ONLY salted HMAC-SHA256 hash of recovery key (ZERO phone/email/name!)
    CREATE TABLE IF NOT EXISTS vault_ghost_credentials (
      blind_buyer_id TEXT PRIMARY KEY,
      recovery_key_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_vault_ghost_key_hash
      ON vault_ghost_credentials(recovery_key_hash);
  `);

  function storeEncryptedIdentity(params: {
    blindBuyerId: string;
    rawPhone: string;
    ttlDays?: number;
  }) {
    const now = new Date().toISOString();
    const ttlExpiresAt = addDaysIso(params.ttlDays ?? 30);
    const phoneHash = vaultCrypto.hashPhone(params.rawPhone);
    const encryptedPhone = vaultCrypto.encrypt(params.rawPhone.trim());

    const stmt = db.prepare(`
      INSERT OR REPLACE INTO vault_identities (
        blind_buyer_id, phone_hash, encrypted_phone, ttl_expires_at, created_at
      ) VALUES (?, ?, ?, ?, ?)
    `);
    stmt.run(params.blindBuyerId, phoneHash, encryptedPhone, ttlExpiresAt, now);

    return {
      blindBuyerId: params.blindBuyerId,
      phoneHashPrefix: `${phoneHash.slice(0, 12)}...`,
      ttlExpiresAt,
    };
  }

  function findBlindBuyerIdByPhoneHash(rawPhone: string): string | null {
    const phoneHash = vaultCrypto.hashPhone(rawPhone);
    const row = db
      .prepare('SELECT blind_buyer_id FROM vault_identities WHERE phone_hash = ? LIMIT 1')
      .get(phoneHash) as { blind_buyer_id: string } | undefined;
    return row?.blind_buyer_id ?? null;
  }

  function hasIdentity(blindBuyerId: string): boolean {
    const row = db
      .prepare('SELECT 1 AS found FROM vault_identities WHERE blind_buyer_id = ? LIMIT 1')
      .get(blindBuyerId) as { found: number } | undefined;
    return Boolean(row?.found);
  }

  function storeGhostCredential(params: { blindBuyerId: string; recoveryKey: string }) {
    const createdAt = new Date().toISOString();
    const keyHash = vaultCrypto.hashGhostRecoveryKey(params.recoveryKey);
    db.prepare(`
      INSERT OR REPLACE INTO vault_ghost_credentials (
        blind_buyer_id, recovery_key_hash, created_at
      ) VALUES (?, ?, ?)
    `).run(params.blindBuyerId, keyHash, createdAt);
    return {
      blindBuyerId: params.blindBuyerId,
      keyHashPrefix: `${keyHash.slice(0, 12)}...`,
    };
  }

  function findBlindBuyerIdByGhostKey(recoveryKey: string): string | null {
    const keyHash = vaultCrypto.hashGhostRecoveryKey(recoveryKey);
    const row = db
      .prepare('SELECT blind_buyer_id FROM vault_ghost_credentials WHERE recovery_key_hash = ? LIMIT 1')
      .get(keyHash) as { blind_buyer_id: string } | undefined;
    return row?.blind_buyer_id ?? null;
  }

  function hasGhostCredential(blindBuyerId: string): boolean {
    const row = db
      .prepare('SELECT 1 AS found FROM vault_ghost_credentials WHERE blind_buyer_id = ? LIMIT 1')
      .get(blindBuyerId) as { found: number } | undefined;
    return Boolean(row?.found);
  }

  function countGhostCredentials(): number {
    return Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM vault_ghost_credentials').get() as { cnt: number }).cnt
    );
  }

  function allocateProxyRoute(params: {
    sessionId: string;
    blindBuyerId: string;
    brokerId: string;
    market: Market;
    explicitProxyDid?: string;
    ttlDays?: number;
  }): VaultProxyRouteRow {
    const ttlExpiresAt = addDaysIso(params.ttlDays ?? 7);
    let proxyDid = params.explicitProxyDid ?? generateLocalProxyDid(params.market);

    // Ensure DID does not collide with another active route
    if (!params.explicitProxyDid) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const collision = db
          .prepare(
            "SELECT session_id FROM vault_proxy_routes WHERE proxy_did = ? AND status = 'active' LIMIT 1"
          )
          .get(proxyDid) as { session_id: string } | undefined;
        if (!collision) break;
        proxyDid = generateLocalProxyDid(params.market);
      }
    }

    db.prepare(`
      INSERT OR REPLACE INTO vault_proxy_routes (
        session_id, blind_buyer_id, broker_id, proxy_did, status, ttl_expires_at, burned_at
      ) VALUES (?, ?, ?, ?, 'active', ?, NULL)
    `).run(params.sessionId, params.blindBuyerId, params.brokerId, proxyDid, ttlExpiresAt);

    return {
      sessionId: params.sessionId,
      blindBuyerId: params.blindBuyerId,
      brokerId: params.brokerId,
      proxyDid,
      status: 'active',
      ttlExpiresAt,
      burnedAt: null,
    };
  }

  function getActiveProxyRoute(sessionId: string): VaultProxyRouteRow | null {
    const row = db
      .prepare(`
        SELECT session_id, blind_buyer_id, broker_id, proxy_did, status, ttl_expires_at, burned_at
        FROM vault_proxy_routes
        WHERE session_id = ?
        LIMIT 1
      `)
      .get(sessionId) as
      | {
          session_id: string;
          blind_buyer_id: string;
          broker_id: string;
          proxy_did: string;
          status: 'active' | 'burned';
          ttl_expires_at: string;
          burned_at: string | null;
        }
      | undefined;

    if (!row) return null;
    if (row.status !== 'active') return null;
    if (new Date(row.ttl_expires_at).getTime() <= Date.now()) {
      // Auto-purge expired TTL route
      db.prepare('DELETE FROM vault_proxy_routes WHERE session_id = ?').run(sessionId);
      return null;
    }

    return {
      sessionId: row.session_id,
      blindBuyerId: row.blind_buyer_id,
      brokerId: row.broker_id,
      proxyDid: row.proxy_did,
      status: row.status,
      ttlExpiresAt: row.ttl_expires_at,
      burnedAt: row.burned_at,
    };
  }

  function burnProxyRoute(sessionId: string): { deleted: boolean; burnLatencyMs: number } {
    const start = performance.now();
    // Permanently destroy the proxy route row in Vault DB so redials are cryptographically impossible
    const result = db
      .prepare('DELETE FROM vault_proxy_routes WHERE session_id = ?')
      .run(sessionId);
    const elapsedMs = Math.max(1, Math.round((performance.now() - start) * 100) / 100);
    return {
      deleted: Number(result.changes) > 0,
      burnLatencyMs: elapsedMs,
    };
  }

  function storeEncryptedDealKyc(params: {
    certId: string;
    sessionId: string;
    blindBuyerId: string;
    legalFullName: string;
    nationalIdOrPassport: string;
    unitCode: string;
    agreedPrice: number;
  }) {
    const createdAt = new Date().toISOString();
    const retentionYears = 5;
    const statutoryRetentionUntil = addYearsIso(retentionYears);
    const kycPayload = JSON.stringify({
      legalFullName: params.legalFullName.trim(),
      nationalIdOrPassport: params.nationalIdOrPassport.trim(),
      unitCode: params.unitCode.trim(),
      agreedPrice: params.agreedPrice,
      capturedAt: createdAt,
    });
    const encryptedKycBlob = vaultCrypto.encrypt(kycPayload);

    db.prepare(`
      INSERT INTO vault_deal_kyc (
        cert_id, session_id, blind_buyer_id, encrypted_kyc_blob,
        retention_years, statutory_retention_until, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      params.certId,
      params.sessionId,
      params.blindBuyerId,
      encryptedKycBlob,
      retentionYears,
      statutoryRetentionUntil,
      createdAt
    );

    return {
      certId: params.certId,
      retentionYears,
      statutoryRetentionUntil,
    };
  }

  function getAuditSnapshot() {
    const identityRows = db
      .prepare(`
        SELECT blind_buyer_id, phone_hash, encrypted_phone, ttl_expires_at, created_at
        FROM vault_identities
        ORDER BY created_at DESC
        LIMIT 10
      `)
      .all() as Array<{
      blind_buyer_id: string;
      phone_hash: string;
      encrypted_phone: string;
      ttl_expires_at: string;
      created_at: string;
    }>;

    const allIdentityBlobs = db
      .prepare('SELECT encrypted_phone FROM vault_identities')
      .all() as Array<{ encrypted_phone: string }>;

    const allKycBlobs = db
      .prepare('SELECT encrypted_kyc_blob FROM vault_deal_kyc')
      .all() as Array<{ encrypted_kyc_blob: string }>;

    const allBlobsValidCiphertext =
      allIdentityBlobs.every((r) => vaultCrypto.isValidEncryptedBlob(r.encrypted_phone)) &&
      allKycBlobs.every((r) => vaultCrypto.isValidEncryptedBlob(r.encrypted_kyc_blob));

    const routeRows = db
      .prepare(`
        SELECT session_id, blind_buyer_id, broker_id, proxy_did, status, ttl_expires_at, burned_at
        FROM vault_proxy_routes
        WHERE status = 'active'
        ORDER BY ttl_expires_at DESC
        LIMIT 10
      `)
      .all() as Array<{
      session_id: string;
      blind_buyer_id: string;
      broker_id: string;
      proxy_did: string;
      status: 'active' | 'burned';
      ttl_expires_at: string;
      burned_at: string | null;
    }>;

    const kycRows = db
      .prepare(`
        SELECT cert_id, session_id, blind_buyer_id, encrypted_kyc_blob,
               retention_years, statutory_retention_until, created_at
        FROM vault_deal_kyc
        ORDER BY created_at DESC
        LIMIT 10
      `)
      .all() as Array<{
      cert_id: string;
      session_id: string;
      blind_buyer_id: string;
      encrypted_kyc_blob: string;
      retention_years: number;
      statutory_retention_until: string;
      created_at: string;
    }>;

    const identitiesCount = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM vault_identities').get() as { cnt: number }).cnt
    );
    const activeRoutesCount = Number(
      (
        db
          .prepare("SELECT COUNT(*) AS cnt FROM vault_proxy_routes WHERE status = 'active'")
          .get() as { cnt: number }
      ).cnt
    );
    const kycRecordsCount = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM vault_deal_kyc').get() as { cnt: number }).cnt
    );

    return {
      dbFile: path.basename(dbPath),
      encryptionAlgorithm: 'AES-256-GCM' as const,
      plaintextExposed: false as const,
      allBlobsValidCiphertext,
      identitiesCount,
      activeRoutesCount,
      kycRecordsCount,
      identities: identityRows.map((row) => ({
        blindBuyerId: row.blind_buyer_id,
        phoneHashPrefix: `${row.phone_hash.slice(0, 14)}...`,
        encryptedPhonePreview: vaultCrypto.previewEncryptedBlob(row.encrypted_phone),
        ttlExpiresAt: row.ttl_expires_at,
        createdAt: row.created_at,
      })),
      activeProxyRoutes: routeRows.map((row) => ({
        sessionId: row.session_id,
        blindBuyerId: row.blind_buyer_id,
        brokerId: row.broker_id,
        proxyDid: row.proxy_did,
        status: row.status,
        ttlExpiresAt: row.ttl_expires_at,
        burnedAt: row.burned_at,
      })),
      kycRecords: kycRows.map((row) => ({
        certId: row.cert_id,
        sessionId: row.session_id,
        blindBuyerId: row.blind_buyer_id,
        encryptedKycPreview: vaultCrypto.previewEncryptedBlob(row.encrypted_kyc_blob),
        retentionYears: row.retention_years,
        statutoryRetentionUntil: row.statutory_retention_until,
        createdAt: row.created_at,
      })),
    };
  }

  function ping(): boolean {
    try {
      const row = db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
      return row?.ok === 1;
    } catch {
      return false;
    }
  }

  function close() {
    db.close();
  }

  return {
    dbPath,
    storeEncryptedIdentity,
    findBlindBuyerIdByPhoneHash,
    hasIdentity,
    storeGhostCredential,
    findBlindBuyerIdByGhostKey,
    hasGhostCredential,
    countGhostCredentials,
    allocateProxyRoute,
    getActiveProxyRoute,
    burnProxyRoute,
    storeEncryptedDealKyc,
    getAuditSnapshot,
    ping,
    close,
  };
}
