import { z } from 'zod';

export type NodeEnv = 'development' | 'test' | 'production';
export type TelecomProviderType = 'mock' | 'cequens_unifonic' | 'telnyx_livekit';
export type PaymentProviderType = 'mock' | 'paymob_egypt' | 'stripe';
export type KycProviderType = 'mock' | 'valify_egypt' | 'sumsub';

export interface EnvConfig {
  port: number;
  nodeEnv: NodeEnv;
  demoMode: boolean;
  strictProduction: boolean;
  serveClient: boolean;
  vaultMasterKey: string | undefined;
  opsAdminKey: string | undefined;
  webhookHmacSecret: string | undefined;
  corsOrigin: string;
  corsOrigins: string[];
  telecomProvider: TelecomProviderType;
  paymentProvider: PaymentProviderType;
  kycProvider: KycProviderType;
}

export interface EnvOverrides {
  PORT?: string | number;
  NODE_ENV?: NodeEnv;
  DEMO_MODE?: boolean | string;
  SERVE_CLIENT?: boolean | string;
  VEIL_VAULT_MASTER_KEY?: string;
  VEIL_OPS_ADMIN_KEY?: string;
  WEBHOOK_HMAC_SECRET?: string;
  CORS_ORIGIN?: string;
  TELECOM_PROVIDER?: TelecomProviderType;
  PAYMENT_PROVIDER?: PaymentProviderType;
  KYC_PROVIDER?: KycProviderType;
}

const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;
const WEAK_PLACEHOLDER_REGEX =
  /^(changeme|change[-_]?me|replace|your[-_]?|demo|test|admin|secret|password|123456|default|example|placeholder)/i;

const DEFAULT_CORS_ORIGIN =
  'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173';

const BooleanFlagSchema = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    if (typeof val !== 'string') return false;
    const normalized = val.trim().toLowerCase();
    return normalized === 'true' || normalized === '1';
  });

const RawEnvSchema = z.object({
  PORT: z
    .union([z.number(), z.string()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === '') return 4000;
      const parsed = typeof val === 'number' ? val : Number.parseInt(val.trim(), 10);
      return parsed;
    })
    .refine((n) => Number.isInteger(n) && n >= 1 && n <= 65535, {
      message: 'PORT must be an integer between 1 and 65535.',
    }),
  NODE_ENV: z
    .string()
    .optional()
    .transform((val) => (val?.trim() || 'development') as string)
    .pipe(z.enum(['development', 'test', 'production'])),
  DEMO_MODE: BooleanFlagSchema,
  SERVE_CLIENT: BooleanFlagSchema,
  VEIL_VAULT_MASTER_KEY: z
    .string()
    .optional()
    .transform((v) => {
      const trimmed = v?.trim();
      return trimmed && trimmed.length > 0 ? trimmed : undefined;
    }),
  VEIL_OPS_ADMIN_KEY: z
    .string()
    .optional()
    .transform((v) => {
      const trimmed = v?.trim();
      return trimmed && trimmed.length > 0 ? trimmed : undefined;
    }),
  WEBHOOK_HMAC_SECRET: z
    .string()
    .optional()
    .transform((v) => {
      const trimmed = v?.trim();
      return trimmed && trimmed.length > 0 ? trimmed : undefined;
    }),
  CORS_ORIGIN: z
    .string()
    .optional()
    .transform((v) => {
      const trimmed = v?.trim();
      return trimmed && trimmed.length > 0 ? trimmed : DEFAULT_CORS_ORIGIN;
    }),
  TELECOM_PROVIDER: z
    .string()
    .optional()
    .transform((v) => (v?.trim().toLowerCase() || 'mock') as string)
    .pipe(z.enum(['mock', 'cequens_unifonic', 'telnyx_livekit'])),
  PAYMENT_PROVIDER: z
    .string()
    .optional()
    .transform((v) => (v?.trim().toLowerCase() || 'mock') as string)
    .pipe(z.enum(['mock', 'paymob_egypt', 'stripe'])),
  KYC_PROVIDER: z
    .string()
    .optional()
    .transform((v) => (v?.trim().toLowerCase() || 'mock') as string)
    .pipe(z.enum(['mock', 'valify_egypt', 'sumsub'])),
});

function isWeakMasterKeyHex(hexKey: string): boolean {
  const uniqueChars = new Set(hexKey.toLowerCase()).size;
  return uniqueChars < 6;
}

function isWeakAdminSecret(secret: string): boolean {
  if (secret.length < 24) return true;
  if (WEAK_PLACEHOLDER_REGEX.test(secret)) return true;
  const uniqueChars = new Set(secret).size;
  return uniqueChars < 8;
}

export function loadEnvConfig(
  envSource: NodeJS.ProcessEnv = process.env,
  overrides: EnvOverrides = {}
): EnvConfig {
  const mergedInput: Record<string, unknown> = {
    PORT: overrides.PORT ?? envSource.PORT,
    NODE_ENV: overrides.NODE_ENV ?? envSource.NODE_ENV,
    DEMO_MODE: overrides.DEMO_MODE ?? envSource.DEMO_MODE,
    SERVE_CLIENT: overrides.SERVE_CLIENT ?? envSource.SERVE_CLIENT,
    VEIL_VAULT_MASTER_KEY:
      overrides.VEIL_VAULT_MASTER_KEY ?? envSource.VEIL_VAULT_MASTER_KEY,
    VEIL_OPS_ADMIN_KEY: overrides.VEIL_OPS_ADMIN_KEY ?? envSource.VEIL_OPS_ADMIN_KEY,
    WEBHOOK_HMAC_SECRET: overrides.WEBHOOK_HMAC_SECRET ?? envSource.WEBHOOK_HMAC_SECRET,
    CORS_ORIGIN: overrides.CORS_ORIGIN ?? envSource.CORS_ORIGIN,
    TELECOM_PROVIDER: overrides.TELECOM_PROVIDER ?? envSource.TELECOM_PROVIDER,
    PAYMENT_PROVIDER: overrides.PAYMENT_PROVIDER ?? envSource.PAYMENT_PROVIDER,
    KYC_PROVIDER: overrides.KYC_PROVIDER ?? envSource.KYC_PROVIDER,
  };

  const parsed = RawEnvSchema.safeParse(mergedInput);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `  - ${i.path.join('.') || 'env'}: ${i.message}`)
      .join('\n');
    throw new Error(
      `[VEIL ENV VALIDATION ERROR] Invalid environment configuration:\n${details}`
    );
  }

  const data = parsed.data;
  const strictProduction = data.NODE_ENV === 'production' && !data.DEMO_MODE;
  const securityErrors: string[] = [];

  if (data.VEIL_VAULT_MASTER_KEY && !HEX_64_REGEX.test(data.VEIL_VAULT_MASTER_KEY)) {
    securityErrors.push(
      'VEIL_VAULT_MASTER_KEY must be exactly 64 hexadecimal characters (32 bytes for AES-256-GCM).'
    );
  }

  if (strictProduction) {
    if (!data.VEIL_VAULT_MASTER_KEY) {
      securityErrors.push(
        'VEIL_VAULT_MASTER_KEY is required when NODE_ENV=production and DEMO_MODE!=true (generate 64 hex chars via crypto.randomBytes(32).toString("hex")).'
      );
    } else if (
      HEX_64_REGEX.test(data.VEIL_VAULT_MASTER_KEY) &&
      isWeakMasterKeyHex(data.VEIL_VAULT_MASTER_KEY)
    ) {
      securityErrors.push(
        'VEIL_VAULT_MASTER_KEY is too weak (low entropy). Use cryptographically random 32-byte hex.'
      );
    }

    if (!data.VEIL_OPS_ADMIN_KEY) {
      securityErrors.push(
        'VEIL_OPS_ADMIN_KEY is required when NODE_ENV=production and DEMO_MODE!=true (minimum 24 high-entropy characters).'
      );
    } else if (isWeakAdminSecret(data.VEIL_OPS_ADMIN_KEY)) {
      securityErrors.push(
        'VEIL_OPS_ADMIN_KEY is too weak (must be at least 24 high-entropy characters and not a placeholder value).'
      );
    }

    if (data.WEBHOOK_HMAC_SECRET && data.WEBHOOK_HMAC_SECRET.length < 16) {
      securityErrors.push(
        'WEBHOOK_HMAC_SECRET must be at least 16 characters when explicitly set in production.'
      );
    }
  }

  if (securityErrors.length > 0) {
    throw new Error(
      `[VEIL PRODUCTION SECURITY ERROR] Startup aborted due to insecure or missing configuration:\n${securityErrors
        .map((err) => `  - ${err}`)
        .join('\n')}`
    );
  }

  const corsOrigins = data.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    port: data.PORT,
    nodeEnv: data.NODE_ENV,
    demoMode: data.DEMO_MODE,
    strictProduction,
    serveClient: data.SERVE_CLIENT,
    vaultMasterKey: data.VEIL_VAULT_MASTER_KEY,
    opsAdminKey: data.VEIL_OPS_ADMIN_KEY,
    webhookHmacSecret: data.WEBHOOK_HMAC_SECRET,
    corsOrigin: data.CORS_ORIGIN,
    corsOrigins,
    telecomProvider: data.TELECOM_PROVIDER,
    paymentProvider: data.PAYMENT_PROVIDER,
    kycProvider: data.KYC_PROVIDER,
  };
}
