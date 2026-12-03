import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { EnvConfig } from '../config/env.js';
import type { CoreDb } from '../db/coreDb.js';
import {
  clearSessionCookie,
  parseWithSchema,
  setRoleSessionCookie,
  timingSafeCompareSecret,
} from '../middleware/security.js';
import type { Market } from '../types.js';
import { normalizePhoneNumber, sha256Hex, type VaultCrypto } from '../vault/crypto.js';
import type { VaultDb } from '../vault/vaultDb.js';

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OTP_MAX_ATTEMPTS = 5;
const DEMO_OTP_CODE = '123456';
const DEMO_OPS_PASSKEY = 'BEITEZNAK-OPS';
const DEMO_BROKER_PASSCODE = 'BEITEZNAK-2026';

const PhoneFieldSchema = z
  .string()
  .min(7, 'Phone number is too short')
  .max(25, 'Phone number is too long')
  .refine(
    (val) => {
      const digits = normalizePhoneNumber(val).replace(/\D/g, '');
      return digits.length >= 8 && digits.length <= 16;
    },
    { message: 'Phone number must contain between 8 and 16 digits' }
  );

const MarketEnum = z.enum(['cairo', 'dubai', 'riyadh']);

const RequestOtpSchema = z.object({
  phone: PhoneFieldSchema,
  market: MarketEnum,
});

const VerifyOtpSchema = z.object({
  phone: PhoneFieldSchema,
  market: MarketEnum,
  otp: z.string().regex(/^\d{6}$/, 'Verification code must be 6 digits'),
  quietHours: z
    .object({
      start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24h format'),
      end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24h format'),
    })
    .optional(),
});

const DemoBuyerLoginSchema = z.object({
  market: MarketEnum.default('cairo'),
  mode: z.enum(['phone', 'ghost']).optional(),
});

const GhostMintSchema = z.object({
  market: MarketEnum,
  quietHours: z
    .object({
      start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24h format'),
      end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24h format'),
    })
    .optional(),
  referralCode: z.string().max(32).optional(),
});

const GhostLoginSchema = z.object({
  recoveryKey: z.string().min(8).max(64),
});

const DeveloperLoginSchema = z.object({
  partnerCode: z.string().min(4).max(64),
});

const DemoDeveloperLoginSchema = z.object({
  market: MarketEnum.default('cairo'),
});

const DEVELOPER_PARTNERS: Record<
  string,
  { id: string; name: string; market: Market; accessCode: string; tier: string }
> = {
  'DEV-EMAAR-DXB': {
    id: 'DEV-EMAAR-DXB',
    name: 'Emaar Properties — Market Intelligence',
    market: 'dubai',
    accessCode: 'EMAAR-PARTNER-2026',
    tier: 'Enterprise Heatmap SaaS',
  },
  'DEV-SODIC-CAI': {
    id: 'DEV-SODIC-CAI',
    name: 'SODIC & Emaar Misr — Demand Desk',
    market: 'cairo',
    accessCode: 'SODIC-PARTNER-2026',
    tier: 'Enterprise Heatmap SaaS',
  },
  'DEV-ROSHN-RUH': {
    id: 'DEV-ROSHN-RUH',
    name: 'ROSHN & Diriyah — KSA Demand Desk',
    market: 'riyadh',
    accessCode: 'ROSHN-PARTNER-2026',
    tier: 'Enterprise Heatmap SaaS',
  },
};

const BrokerLoginSchema = z.object({
  licenseNumber: z.string().min(4).max(40),
  passcode: z.string().max(64).optional(),
});

const DemoBrokerLoginSchema = z.object({
  market: MarketEnum.default('cairo'),
  tier: z.enum(['elite', 'pro', 'standard']).optional(),
});

const OpsLoginSchema = z.object({
  passkey: z.string().min(1).max(200),
});

interface PendingOtpRecord {
  codeHash: string;
  market: Market;
  expiresAt: number;
  attempts: number;
}

const OPS_PROFILE = {
  id: 'OPS-VAULT-OFFICER',
  name: 'Vault Compliance Officer',
  clearance: 'Split-Brain Audit & Governance',
};

export function createAuthRoutes(deps: {
  coreDb: CoreDb;
  vaultDb: VaultDb;
  vaultCrypto: VaultCrypto;
  env: EnvConfig;
  opsAdminKey?: string;
  demoAllowed: boolean;
}): Router {
  const router = Router();
  const otpStore = new Map<string, PendingOtpRecord>();

  function pruneExpiredOtps(): void {
    const now = Date.now();
    for (const [key, entry] of otpStore.entries()) {
      if (entry.expiresAt <= now) {
        otpStore.delete(key);
      }
    }
  }

  // GET /api/auth/me
  router.get('/auth/me', (req, res) => {
    const actor = req.veilActor;
    if (!actor) {
      res.json({
        authenticated: false,
        role: 'public',
        actorId: null,
        profile: null,
        demoMode: deps.demoAllowed,
      });
      return;
    }

    if (actor.role === 'buyer') {
      const buyer = deps.coreDb.getBuyer(actor.actorId);
      if (!buyer) {
        clearSessionCookie(res);
        res.json({
          authenticated: false,
          role: 'public',
          actorId: null,
          profile: null,
          demoMode: deps.demoAllowed,
        });
        return;
      }
      res.json({
        authenticated: true,
        role: 'buyer',
        actorId: buyer.blindBuyerId,
        profile: buyer,
        demoMode: deps.demoAllowed,
      });
      return;
    }

    if (actor.role === 'broker') {
      const broker = deps.coreDb.getBroker(actor.actorId);
      if (!broker) {
        clearSessionCookie(res);
        res.json({
          authenticated: false,
          role: 'public',
          actorId: null,
          profile: null,
          demoMode: deps.demoAllowed,
        });
        return;
      }
      res.json({
        authenticated: true,
        role: 'broker',
        actorId: broker.id,
        profile: broker,
        demoMode: deps.demoAllowed,
      });
      return;
    }

    if (actor.role === 'developer') {
      const partner = DEVELOPER_PARTNERS[actor.actorId] ?? {
        id: actor.actorId,
        name: 'Verified Developer Partner',
        market: 'cairo' as Market,
        tier: 'Enterprise Heatmap SaaS',
      };
      res.json({
        authenticated: true,
        role: 'developer',
        actorId: partner.id,
        profile: {
          id: partner.id,
          name: partner.name,
          market: partner.market,
          tier: partner.tier,
        },
        demoMode: deps.demoAllowed,
      });
      return;
    }

    res.json({
      authenticated: true,
      role: 'ops',
      actorId: actor.actorId,
      profile: { ...OPS_PROFILE, id: actor.actorId },
      demoMode: deps.demoAllowed,
    });
  });

  // POST /api/auth/buyer/request-otp
  router.post('/auth/buyer/request-otp', (req, res) => {
    const body = parseWithSchema(RequestOtpSchema, req.body, res);
    if (!body) return;

    pruneExpiredOtps();
    const phoneHash = deps.vaultCrypto.hashPhone(body.phone);
    const otp = deps.demoAllowed ? DEMO_OTP_CODE : String(crypto.randomInt(100000, 1000000));
    const codeHash = sha256Hex(`${phoneHash}:${otp}`);

    otpStore.set(phoneHash, {
      codeHash,
      market: body.market,
      expiresAt: Date.now() + OTP_TTL_MS,
      attempts: 0,
    });

    res.json({
      ok: true,
      expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
      ...(deps.demoAllowed ? { demoOtpHint: otp } : {}),
    });
  });

  // POST /api/auth/buyer/verify-otp
  router.post('/auth/buyer/verify-otp', (req, res) => {
    const body = parseWithSchema(VerifyOtpSchema, req.body, res);
    if (!body) return;

    pruneExpiredOtps();
    const phoneHash = deps.vaultCrypto.hashPhone(body.phone);
    const pending = otpStore.get(phoneHash);

    if (!pending || pending.expiresAt <= Date.now()) {
      otpStore.delete(phoneHash);
      res.status(401).json({
        error: 'Verification code has expired or was not requested. Please request a new code.',
        code: 'INVALID_OTP',
      });
      return;
    }

    const candidateHash = sha256Hex(`${phoneHash}:${body.otp.trim()}`);
    if (!timingSafeCompareSecret(candidateHash, pending.codeHash)) {
      pending.attempts += 1;
      if (pending.attempts >= OTP_MAX_ATTEMPTS) {
        otpStore.delete(phoneHash);
      }
      res.status(401).json({
        error: 'Incorrect 6-digit verification code. Please try again.',
        code: 'INVALID_OTP',
      });
      return;
    }

    otpStore.delete(phoneHash);

    // Deduplicate against encrypted Privacy Vault (never Core DB!)
    const existingBlindId = deps.vaultDb.findBlindBuyerIdByPhoneHash(body.phone);
    if (existingBlindId) {
      const existingBuyer = deps.coreDb.getBuyer(existingBlindId);
      if (existingBuyer) {
        setRoleSessionCookie(res, deps.vaultCrypto, 'buyer', existingBuyer.blindBuyerId);
        res.status(200).json({
          authenticated: true,
          role: 'buyer',
          actorId: existingBuyer.blindBuyerId,
          profile: existingBuyer,
          buyer: existingBuyer,
          demoMode: deps.demoAllowed,
          isNew: false,
        });
        return;
      }
    }

    const blindBuyerId = deps.coreDb.generateUniqueBlindBuyerId();
    const quietHours = body.quietHours ?? { start: '22:00', end: '09:00' };
    const createdAt = new Date().toISOString();

    deps.vaultDb.storeEncryptedIdentity({
      blindBuyerId,
      rawPhone: body.phone,
      ttlDays: 30,
    });

    const buyer = deps.coreDb.createBuyer({
      blindBuyerId,
      market: body.market,
      intentTier: 'explorer',
      trustScore: 60,
      showUpRate: 100,
      holdStatus: 'none',
      holdAmountDisplay: null,
      financialBadge: null,
      quietHours,
      ghostMode: true,
      createdAt,
    });

    setRoleSessionCookie(res, deps.vaultCrypto, 'buyer', buyer.blindBuyerId);
    res.status(201).json({
      authenticated: true,
      role: 'buyer',
      actorId: buyer.blindBuyerId,
      profile: buyer,
      buyer,
      demoMode: deps.demoAllowed,
      isNew: true,
    });
  });

  // POST /api/auth/buyer/ghost-mint — ZERO-PHONE GHOST PASS (No Phone, Email, or Name!)
  router.post('/auth/buyer/ghost-mint', (req, res) => {
    const body = parseWithSchema(GhostMintSchema, req.body, res);
    if (!body) return;

    const blindBuyerId = deps.coreDb.generateUniqueBlindBuyerId();
    const recoveryKey = deps.vaultCrypto.generateGhostRecoveryKey();
    const quietHours = body.quietHours ?? { start: '22:00', end: '09:00' };
    const createdAt = new Date().toISOString();

    let referredByCode: string | null = null;
    let referralBonusCredit: string | null = null;
    let initialTrust = 64; // Zero-phone cryptographic pass baseline

    if (body.referralCode && body.referralCode.trim().length >= 4) {
      const normalizedRef = body.referralCode.trim().toUpperCase();
      const referrer = deps.coreDb.findBuyerByReferralCode(normalizedRef);
      if (referrer && referrer.blindBuyerId !== blindBuyerId) {
        referredByCode = referrer.referralCode ?? normalizedRef;
        referralBonusCredit =
          body.market === 'dubai'
            ? 'AED 1,500 Extra Snagging Credit'
            : 'EGP 5,000 Extra Snagging Credit';
        initialTrust = 74;
        const referrerCredit =
          referrer.market === 'dubai'
            ? 'AED 1,500 Extra Snagging Credit'
            : 'EGP 5,000 Extra Snagging Credit';
        deps.coreDb.updateBuyer(referrer.blindBuyerId, {
          trustScore: Math.min(100, referrer.trustScore + 10),
          referralBonusCredit: referrer.referralBonusCredit ?? referrerCredit,
        });
      }
    }

    // Store ONLY salted HMAC hash of recovery key in Vault — ZERO phone number anywhere!
    deps.vaultDb.storeGhostCredential({
      blindBuyerId,
      recoveryKey,
    });

    const buyer = deps.coreDb.createBuyer({
      blindBuyerId,
      market: body.market,
      intentTier: 'explorer',
      trustScore: initialTrust,
      showUpRate: 100,
      holdStatus: 'none',
      holdAmountDisplay: null,
      financialBadge: null,
      quietHours,
      ghostMode: true,
      authMode: 'ghost_key',
      pausedHunt: false,
      referredByCode,
      referralBonusCredit,
      createdAt,
    });

    setRoleSessionCookie(res, deps.vaultCrypto, 'buyer', buyer.blindBuyerId);
    res.status(201).json({
      authenticated: true,
      role: 'buyer',
      actorId: buyer.blindBuyerId,
      profile: buyer,
      buyer,
      recoveryKey,
      zeroPhoneGuarantee: true,
      demoMode: deps.demoAllowed,
      isNew: true,
    });
  });

  // POST /api/auth/buyer/ghost-login — Sign back in with 128-bit Ghost Recovery Key (ZERO phone!)
  router.post('/auth/buyer/ghost-login', (req, res) => {
    const body = parseWithSchema(GhostLoginSchema, req.body, res);
    if (!body) return;

    const blindBuyerId = deps.vaultDb.findBlindBuyerIdByGhostKey(body.recoveryKey);
    if (!blindBuyerId) {
      res.status(401).json({
        error: 'Invalid Ghost Recovery Key. Please check your saved key and try again.',
        code: 'INVALID_GHOST_KEY',
      });
      return;
    }

    const buyer = deps.coreDb.getBuyer(blindBuyerId);
    if (!buyer) {
      res.status(404).json({
        error: 'Buyer pass not found.',
        code: 'BUYER_NOT_FOUND',
      });
      return;
    }

    setRoleSessionCookie(res, deps.vaultCrypto, 'buyer', buyer.blindBuyerId);
    res.json({
      authenticated: true,
      role: 'buyer',
      actorId: buyer.blindBuyerId,
      profile: buyer,
      buyer,
      zeroPhoneGuarantee: buyer.authMode === 'ghost_key',
      demoMode: deps.demoAllowed,
    });
  });

  // POST /api/auth/buyer/demo
  router.post('/auth/buyer/demo', (req, res) => {
    if (!deps.demoAllowed) {
      res.status(403).json({
        error: 'Demo sign-in is disabled in strict production mode.',
        code: 'DEMO_DISABLED',
      });
      return;
    }

    const body = parseWithSchema(DemoBuyerLoginSchema, req.body ?? {}, res);
    if (!body) return;

    const targetId =
      body.market === 'riyadh'
        ? 'BUY-6310'
        : body.mode === 'ghost'
          ? 'BUY-9052'
          : body.market === 'dubai'
            ? 'BUY-7104'
            : 'BUY-4821';
    const buyer = deps.coreDb.getBuyer(targetId);
    if (!buyer) {
      res.status(404).json({
        error: 'Seeded demo buyer pass not found.',
        code: 'BUYER_NOT_FOUND',
      });
      return;
    }

    setRoleSessionCookie(res, deps.vaultCrypto, 'buyer', buyer.blindBuyerId);
    res.json({
      authenticated: true,
      role: 'buyer',
      actorId: buyer.blindBuyerId,
      profile: buyer,
      buyer,
      demoMode: deps.demoAllowed,
    });
  });

  // POST /api/auth/developer/login
  router.post('/auth/developer/login', (req, res) => {
    const body = parseWithSchema(DeveloperLoginSchema, req.body, res);
    if (!body) return;

    const normalizedCode = body.partnerCode.trim().toUpperCase();
    const matched = Object.values(DEVELOPER_PARTNERS).find((p) =>
      timingSafeCompareSecret(normalizedCode, p.accessCode)
    );

    if (!matched) {
      res.status(401).json({
        error: 'Invalid Developer Partner access code.',
        code: 'INVALID_CREDENTIALS',
      });
      return;
    }

    setRoleSessionCookie(res, deps.vaultCrypto, 'developer', matched.id);
    res.json({
      authenticated: true,
      role: 'developer',
      actorId: matched.id,
      profile: {
        id: matched.id,
        name: matched.name,
        market: matched.market,
        tier: matched.tier,
      },
      demoMode: deps.demoAllowed,
    });
  });

  // POST /api/auth/developer/demo
  router.post('/auth/developer/demo', (req, res) => {
    if (!deps.demoAllowed) {
      res.status(403).json({
        error: 'Demo sign-in is disabled in strict production mode.',
        code: 'DEMO_DISABLED',
      });
      return;
    }

    const body = parseWithSchema(DemoDeveloperLoginSchema, req.body ?? {}, res);
    if (!body) return;

    const partner =
      body.market === 'dubai'
        ? DEVELOPER_PARTNERS['DEV-EMAAR-DXB']!
        : body.market === 'riyadh'
          ? DEVELOPER_PARTNERS['DEV-ROSHN-RUH']!
          : DEVELOPER_PARTNERS['DEV-SODIC-CAI']!;

    setRoleSessionCookie(res, deps.vaultCrypto, 'developer', partner.id);
    res.json({
      authenticated: true,
      role: 'developer',
      actorId: partner.id,
      profile: {
        id: partner.id,
        name: partner.name,
        market: partner.market,
        tier: partner.tier,
      },
      demoMode: deps.demoAllowed,
    });
  });

  // POST /api/auth/broker/login
  router.post('/auth/broker/login', (req, res) => {
    const body = parseWithSchema(BrokerLoginSchema, req.body, res);
    if (!body) return;

    const normalizedLicense = body.licenseNumber.trim().toUpperCase();
    const matchedBroker = deps.coreDb
      .listBrokers('all')
      .find((b) => b.licenseNumber.trim().toUpperCase() === normalizedLicense);

    const configuredPasscode =
      process.env.BEITEZNAK_BROKER_PASSCODE?.trim() ||
      (deps.demoAllowed ? DEMO_BROKER_PASSCODE : undefined);

    const providedPasscode = body.passcode?.trim() ?? '';
    const passcodeValid = deps.demoAllowed
      ? providedPasscode.length === 0 ||
        (Boolean(configuredPasscode) &&
          timingSafeCompareSecret(providedPasscode, configuredPasscode!))
      : Boolean(configuredPasscode) &&
        providedPasscode.length > 0 &&
        timingSafeCompareSecret(providedPasscode, configuredPasscode!);

    if (!matchedBroker || !passcodeValid) {
      res.status(401).json({
        error: 'Invalid advisor license number or portal passcode.',
        code: 'INVALID_CREDENTIALS',
      });
      return;
    }

    setRoleSessionCookie(res, deps.vaultCrypto, 'broker', matchedBroker.id);
    res.json({
      authenticated: true,
      role: 'broker',
      actorId: matchedBroker.id,
      profile: matchedBroker,
      broker: matchedBroker,
      demoMode: deps.demoAllowed,
    });
  });

  // POST /api/auth/broker/demo
  router.post('/auth/broker/demo', (req, res) => {
    if (!deps.demoAllowed) {
      res.status(403).json({
        error: 'Demo sign-in is disabled in strict production mode.',
        code: 'DEMO_DISABLED',
      });
      return;
    }

    const body = parseWithSchema(DemoBrokerLoginSchema, req.body ?? {}, res);
    if (!body) return;

    const marketBrokers = deps.coreDb.listBrokers(body.market);
    const preferredId =
      body.market === 'dubai'
        ? 'BRK-DXB-01'
        : body.market === 'riyadh'
          ? 'BRK-RUH-01'
          : 'BRK-CAI-01';
    const broker =
      (body.tier
        ? marketBrokers.find((b) => b.tier === body.tier && !b.suspended)
        : marketBrokers.find((b) => b.id === preferredId)) ?? marketBrokers[0];

    if (!broker) {
      res.status(404).json({
        error: 'Seeded demo advisor not found.',
        code: 'BROKER_NOT_FOUND',
      });
      return;
    }

    setRoleSessionCookie(res, deps.vaultCrypto, 'broker', broker.id);
    res.json({
      authenticated: true,
      role: 'broker',
      actorId: broker.id,
      profile: broker,
      broker,
      demoMode: deps.demoAllowed,
    });
  });

  // POST /api/auth/ops/login
  router.post('/auth/ops/login', (req, res) => {
    const body = parseWithSchema(OpsLoginSchema, req.body, res);
    if (!body) return;

    const provided = body.passkey.trim();
    const configuredOpsKey = (
      deps.opsAdminKey ??
      deps.env.opsAdminKey ??
      process.env.VEIL_OPS_ADMIN_KEY
    )?.trim();

    const matchesConfigured =
      Boolean(configuredOpsKey) && timingSafeCompareSecret(provided, configuredOpsKey!);
    const matchesDemo = deps.demoAllowed && timingSafeCompareSecret(provided, DEMO_OPS_PASSKEY);

    if (!matchesConfigured && !matchesDemo) {
      res.status(403).json({
        error: 'Invalid compliance vault passkey.',
        code: 'OPS_AUTH_FORBIDDEN',
      });
      return;
    }

    setRoleSessionCookie(res, deps.vaultCrypto, 'ops', OPS_PROFILE.id);
    res.json({
      authenticated: true,
      role: 'ops',
      actorId: OPS_PROFILE.id,
      profile: OPS_PROFILE,
      demoMode: deps.demoAllowed,
    });
  });

  // POST /api/auth/logout
  router.post('/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({
      ok: true,
      authenticated: false,
      role: 'public',
    });
  });

  return router;
}
