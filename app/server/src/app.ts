import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import {
  createKycAdapter,
  createPaymentAdapter,
  createTelecomAdapter,
  type KycAdapter,
  type PaymentAdapter,
  type TelecomAdapter,
} from './adapters/index.js';
import {
  loadEnvConfig,
  type EnvConfig,
  type KycProviderType,
  type PaymentProviderType,
  type TelecomProviderType,
} from './config/env.js';
import { createCoreDb, type CoreDb } from './db/coreDb.js';
import { seedInitialData } from './db/seed.js';
import {
  createActorMiddleware,
  createApiRateLimiter,
  createHelmetMiddleware,
  genericErrorHandler,
  zeroPiiRequestLogger,
} from './middleware/security.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createBrokerRoutes } from './routes/brokerRoutes.js';
import { createBuyerRoutes } from './routes/buyerRoutes.js';
import { createDeveloperRoutes } from './routes/developerRoutes.js';
import { createOpsRoutes } from './routes/opsRoutes.js';
import { createPublicRoutes } from './routes/publicRoutes.js';
import { createSessionRoutes } from './routes/sessionRoutes.js';
import { createWebhookRoutes } from './routes/webhookRoutes.js';
import type { Market } from './types.js';
import { createVaultCrypto, type VaultCrypto } from './vault/crypto.js';
import { createVaultDb, type VaultDb } from './vault/vaultDb.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DATA_DIR = path.resolve(__dirname, '..', 'data');
const DEFAULT_CLIENT_DIST_DIR = path.resolve(__dirname, '..', '..', 'client', 'dist');

export interface CreateAppOptions {
  dataDir?: string;
  coreDbPath?: string;
  vaultDbPath?: string;
  vaultMasterKeyHex?: string;
  opsAdminKey?: string;
  webhookHmacSecret?: string;
  demoMode?: boolean;
  serveClient?: boolean;
  clientDistDir?: string;
  telecomProvider?: TelecomProviderType;
  paymentProvider?: PaymentProviderType;
  kycProvider?: KycProviderType;
  seed?: boolean;
  silentLogs?: boolean;
  rateLimitMax?: number;
  currentHourProvider?: (market: Market) => number;
}

export interface VeilAdapters {
  telecom: TelecomAdapter;
  payment: PaymentAdapter;
  kyc: KycAdapter;
}

export interface VeilAppInstance {
  app: Express;
  coreDb: CoreDb;
  vaultDb: VaultDb;
  vaultCrypto: VaultCrypto;
  adapters: VeilAdapters;
  env: EnvConfig;
  clientServingActive: boolean;
  close: () => void;
}

export function createApp(options: CreateAppOptions = {}): VeilAppInstance {
  const env = loadEnvConfig(process.env, {
    VEIL_VAULT_MASTER_KEY: options.vaultMasterKeyHex,
    VEIL_OPS_ADMIN_KEY: options.opsAdminKey,
    WEBHOOK_HMAC_SECRET: options.webhookHmacSecret,
    DEMO_MODE: options.demoMode,
    SERVE_CLIENT: options.serveClient,
    TELECOM_PROVIDER: options.telecomProvider,
    PAYMENT_PROVIDER: options.paymentProvider,
    KYC_PROVIDER: options.kycProvider,
  });

  const demoAllowed =
    options.demoMode === false
      ? false
      : env.demoMode || (!env.strictProduction && env.nodeEnv !== 'production');

  const dataDir = options.dataDir ?? (process.env.DATA_DIR?.trim() || DEFAULT_DATA_DIR);
  const coreDbPath = options.coreDbPath ?? path.join(dataDir, 'core_zero_pii.db');
  const vaultDbPath = options.vaultDbPath ?? path.join(dataDir, 'privacy_vault_encrypted.db');

  if (
    coreDbPath !== ':memory:' &&
    vaultDbPath !== ':memory:' &&
    path.resolve(coreDbPath) === path.resolve(vaultDbPath)
  ) {
    throw new Error(
      'SECURITY VIOLATION: Core DB and Privacy Vault DB must be physically separate files.'
    );
  }

  const vaultCrypto = createVaultCrypto({
    masterKeyHex: env.vaultMasterKey,
    silentDevWarning: options.silentLogs,
    demoMode: env.demoMode,
  });

  const adapters: VeilAdapters = {
    telecom: createTelecomAdapter(env.telecomProvider),
    payment: createPaymentAdapter(env.paymentProvider),
    kyc: createKycAdapter(env.kycProvider),
  };

  const coreDb = createCoreDb(coreDbPath);
  const vaultDb = createVaultDb(vaultDbPath, vaultCrypto);

  if (options.seed !== false) {
    seedInitialData(coreDb, vaultDb);
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers (Helmet with strict script-src 'self' and Vite/Google Fonts compatibility)
  app.use(createHelmetMiddleware());

  // CORS with credentials enabled for httpOnly cookies
  const configuredOrigins = [...env.corsOrigins];
  if (process.env.VERCEL_URL) {
    configuredOrigins.push(`https://${process.env.VERCEL_URL}`);
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    configuredOrigins.push(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  }

  app.use(
    cors({
      origin(origin, callback) {
        // Allow non-browser clients (curl, server tests, Vite proxy, same-origin SPA) or whitelisted origins
        if (
          !origin ||
          configuredOrigins.includes(origin) ||
          (process.env.VERCEL === '1' && env.demoMode && origin.endsWith('.vercel.app'))
        ) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    })
  );

  // Strict JSON size cap + rawBody capture for HMAC webhook verification + cookie parsing + zero-PII logger
  app.use(
    express.json({
      limit: '64kb',
      verify: (req, _res, buf) => {
        (req as express.Request).rawBody = Buffer.from(buf);
      },
    })
  );
  app.use(cookieParser());
  app.use(zeroPiiRequestLogger(options.silentLogs ?? false));

  // Rate limiting on all /api routes
  app.use('/api', createApiRateLimiter(options.rateLimitMax ?? 400));

  // Signed httpOnly cookie & dev-only persona context
  app.use('/api', createActorMiddleware(vaultCrypto));

  // Mount REST API routes
  app.use('/api', createPublicRoutes({ coreDb, vaultDb, adapters }));
  app.use(
    '/api',
    createAuthRoutes({
      coreDb,
      vaultDb,
      vaultCrypto,
      env,
      opsAdminKey: options.opsAdminKey,
      demoAllowed,
    })
  );
  app.use('/api', createBuyerRoutes({ coreDb, vaultDb, vaultCrypto }));
  app.use('/api', createBrokerRoutes({ coreDb, vaultCrypto }));
  app.use('/api', createDeveloperRoutes({ coreDb }));
  app.use(
    '/api',
    createSessionRoutes({
      coreDb,
      vaultDb,
      currentHourProvider: options.currentHourProvider,
    })
  );
  app.use(
    '/api',
    createWebhookRoutes({
      coreDb,
      vaultCrypto,
      paymentAdapter: adapters.payment,
      webhookHmacSecret: env.webhookHmacSecret,
    })
  );
  app.use(
    '/api',
    createOpsRoutes({
      coreDb,
      vaultDb,
      opsAdminKey: env.opsAdminKey,
    })
  );

  // 404 fallback strictly for unmatched /api paths
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: 'API route not found.',
      code: 'NOT_FOUND',
    });
  });

  // Production / full-stack static SPA serving when client build exists
  const shouldServeClient =
    options.serveClient === true ||
    (options.serveClient !== false && (env.serveClient || env.nodeEnv === 'production'));
  const clientDistDir =
    options.clientDistDir ?? (process.env.CLIENT_DIST_DIR?.trim() || DEFAULT_CLIENT_DIST_DIR);
  const clientIndexHtml = path.join(clientDistDir, 'index.html');
  let clientServingActive = false;

  if (shouldServeClient && fs.existsSync(clientIndexHtml)) {
    clientServingActive = true;
    app.use(
      express.static(clientDistDir, {
        index: 'index.html',
        maxAge: env.nodeEnv === 'production' ? '1h' : 0,
      })
    );

    app.get('*', (req, res, next) => {
      if (req.path === '/api' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(clientIndexHtml);
    });
  }

  // Generic user-safe 500 error handler (never leaks stack traces or PII)
  app.use(genericErrorHandler);

  function close() {
    coreDb.close();
    vaultDb.close();
  }

  return { app, coreDb, vaultDb, vaultCrypto, adapters, env, clientServingActive, close };
}
