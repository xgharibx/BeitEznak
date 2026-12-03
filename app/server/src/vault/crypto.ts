import crypto from 'node:crypto';
import type { EncryptedBlob } from '../types.js';

const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;
const HKDF_SALT = Buffer.from('project-veil-split-brain-hkdf-salt-v1', 'utf8');
const MAX_SESSION_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000; // 5 minutes

export interface SessionTokenPayload {
  role: 'buyer' | 'broker' | 'developer' | 'ops';
  actorId: string;
  issuedAt: number;
}

export interface VaultCrypto {
  encrypt(plaintext: string): string;
  decrypt(blobJson: string): string;
  hashPhone(rawPhone: string): string;
  hashGhostRecoveryKey(rawKey: string): string;
  generateGhostRecoveryKey(): string;
  isValidEncryptedBlob(blobJson: string): boolean;
  previewEncryptedBlob(blobJson: string): {
    algorithm: 'AES-256-GCM';
    ivPreview: string;
    tagPreview: string;
    ciphertextPreview: string;
  };
  signSessionToken(payload: SessionTokenPayload): string;
  verifySessionToken(token: string): SessionTokenPayload | null;
  getDerivedWebhookSecret(): string;
  ephemeralKeyActive: boolean;
}

export function normalizeDigitsForCrypto(input: string): string {
  return input
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
}

export function normalizePhoneNumber(rawPhone: string): string {
  const ascii = normalizeDigitsForCrypto(rawPhone).trim();
  const hasPlus = ascii.startsWith('+');
  const digitsOnly = ascii.replace(/\D/g, '');
  return hasPlus ? `+${digitsOnly}` : digitsOnly;
}

export function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function createVaultCrypto(options?: {
  masterKeyHex?: string;
  silentDevWarning?: boolean;
  demoMode?: boolean;
}): VaultCrypto {
  const envKey = options?.masterKeyHex ?? process.env.VEIL_VAULT_MASTER_KEY;
  const isDemoMode = options?.demoMode ?? process.env.DEMO_MODE === 'true';
  let masterKey: Buffer;
  let ephemeralKeyActive = false;

  if (envKey && envKey.trim().length > 0) {
    const trimmed = envKey.trim();
    if (!HEX_64_REGEX.test(trimmed)) {
      throw new Error(
        'VEIL_VAULT_MASTER_KEY must be exactly 64 hexadecimal characters (32 bytes for AES-256-GCM).'
      );
    }
    masterKey = Buffer.from(trimmed, 'hex');
  } else {
    if (process.env.NODE_ENV === 'production' && !isDemoMode) {
      throw new Error(
        'FATAL SECURITY ERROR: VEIL_VAULT_MASTER_KEY is required in production mode.'
      );
    }
    ephemeralKeyActive = true;
    masterKey = crypto.randomBytes(32);
    if (!options?.silentDevWarning) {
      console.warn(
        '[VEIL VAULT WARNING] VEIL_VAULT_MASTER_KEY is not set. Using ephemeral in-memory dev key for AES-256-GCM encryption. Set VEIL_VAULT_MASTER_KEY (64 hex chars) before production deployment.'
      );
    }
  }

  const aesKey = Buffer.from(
    crypto.hkdfSync('sha256', masterKey, HKDF_SALT, Buffer.from('veil-vault-aes-256-gcm-v1'), 32)
  );
  const phoneHmacKey = Buffer.from(
    crypto.hkdfSync('sha256', masterKey, HKDF_SALT, Buffer.from('veil-vault-phone-hmac-v1'), 32)
  );
  const cookieSignKey = Buffer.from(
    crypto.hkdfSync('sha256', masterKey, HKDF_SALT, Buffer.from('veil-session-cookie-v1'), 32)
  );
  const webhookHmacKeyHex = Buffer.from(
    crypto.hkdfSync('sha256', masterKey, HKDF_SALT, Buffer.from('veil-payment-webhook-hmac-v1'), 32)
  ).toString('hex');
  const ghostRecoveryHmacKey = Buffer.from(
    crypto.hkdfSync('sha256', masterKey, HKDF_SALT, Buffer.from('veil-ghost-recovery-hmac-v1'), 32)
  );

  function encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(12); // NIST SP 800-38D standard 96-bit GCM IV
    const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    const blob: EncryptedBlob = {
      iv: iv.toString('hex'),
      tag: tag.toString('hex'),
      data: encrypted.toString('hex'),
    };
    return JSON.stringify(blob);
  }

  function decrypt(blobJson: string): string {
    const parsed = JSON.parse(blobJson) as Partial<EncryptedBlob>;
    if (
      typeof parsed.iv !== 'string' ||
      typeof parsed.tag !== 'string' ||
      typeof parsed.data !== 'string'
    ) {
      throw new Error('Invalid encrypted Vault blob structure.');
    }
    const iv = Buffer.from(parsed.iv, 'hex');
    const tag = Buffer.from(parsed.tag, 'hex');
    const data = Buffer.from(parsed.data, 'hex');
    if (iv.length !== 12 || tag.length !== 16) {
      throw new Error('Invalid AES-256-GCM IV or authentication tag length.');
    }

    const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString('utf8');
  }

  function isValidEncryptedBlob(blobJson: string): boolean {
    try {
      const parsed = JSON.parse(blobJson) as Partial<EncryptedBlob>;
      if (
        typeof parsed.iv !== 'string' ||
        typeof parsed.tag !== 'string' ||
        typeof parsed.data !== 'string'
      ) {
        return false;
      }
      return (
        /^[0-9a-f]{24}$/i.test(parsed.iv) &&
        /^[0-9a-f]{32}$/i.test(parsed.tag) &&
        /^[0-9a-f]+$/i.test(parsed.data) &&
        parsed.data.length >= 16
      );
    } catch {
      return false;
    }
  }

  function previewEncryptedBlob(blobJson: string) {
    try {
      const parsed = JSON.parse(blobJson) as EncryptedBlob;
      return {
        algorithm: 'AES-256-GCM' as const,
        ivPreview: `${parsed.iv.slice(0, 12)}...`,
        tagPreview: `${parsed.tag.slice(0, 12)}...`,
        ciphertextPreview: `0x${parsed.data.slice(0, 24)}... (${parsed.data.length / 2}B)`,
      };
    } catch {
      return {
        algorithm: 'AES-256-GCM' as const,
        ivPreview: 'invalid',
        tagPreview: 'invalid',
        ciphertextPreview: 'invalid',
      };
    }
  }

  function hashPhone(rawPhone: string): string {
    const normalized = normalizePhoneNumber(rawPhone);
    return crypto.createHmac('sha256', phoneHmacKey).update(normalized, 'utf8').digest('hex');
  }

  function hashGhostRecoveryKey(rawKey: string): string {
    const normalized = rawKey.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    return crypto.createHmac('sha256', ghostRecoveryHmacKey).update(normalized, 'utf8').digest('hex');
  }

  function generateGhostRecoveryKey(): string {
    // 20 unambiguous Crockford-like uppercase alphanumeric chars -> 100+ bits of entropy
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = crypto.randomBytes(16);
    let raw = '';
    for (let i = 0; i < 16; i += 1) {
      raw += alphabet[bytes[i]! % alphabet.length];
    }
    return `BZN-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
  }

  function signSessionToken(payload: SessionTokenPayload): string {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', cookieSignKey)
      .update(encoded, 'utf8')
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  function verifySessionToken(token: string): SessionTokenPayload | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', cookieSignKey)
      .update(encoded, 'utf8')
      .digest('base64url');
    if (!safeEqualStrings(sig, expectedSig)) return null;
    try {
      const decoded = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8')
      ) as Partial<SessionTokenPayload>;
      if (
        (decoded.role === 'buyer' ||
          decoded.role === 'broker' ||
          decoded.role === 'developer' ||
          decoded.role === 'ops') &&
        typeof decoded.actorId === 'string' &&
        typeof decoded.issuedAt === 'number' &&
        Number.isFinite(decoded.issuedAt)
      ) {
        const now = Date.now();
        if (now - decoded.issuedAt > MAX_SESSION_AGE_MS || decoded.issuedAt - now > MAX_CLOCK_SKEW_MS) {
          return null;
        }
        return decoded as SessionTokenPayload;
      }
      return null;
    } catch {
      return null;
    }
  }

  function getDerivedWebhookSecret(): string {
    return webhookHmacKeyHex;
  }

  return {
    encrypt,
    decrypt,
    hashPhone,
    hashGhostRecoveryKey,
    generateGhostRecoveryKey,
    isValidEncryptedBlob,
    previewEncryptedBlob,
    signSessionToken,
    verifySessionToken,
    getDerivedWebhookSecret,
    ephemeralKeyActive,
  };
}
