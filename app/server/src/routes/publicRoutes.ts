import { Router } from 'express';
import type { KycAdapter, PaymentAdapter, TelecomAdapter } from '../adapters/index.js';
import type { CoreDb } from '../db/coreDb.js';
import type { Market } from '../types.js';
import type { VaultDb } from '../vault/vaultDb.js';

export function createPublicRoutes(deps: {
  coreDb: CoreDb;
  vaultDb: VaultDb;
  adapters: {
    telecom: TelecomAdapter;
    payment: PaymentAdapter;
    kyc: KycAdapter;
  };
}): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const coreDbReady = deps.coreDb.ping();
    const vaultDbReady = deps.vaultDb.ping();
    const ok = coreDbReady && vaultDbReady;
    const physicallySeparate =
      deps.coreDb.dbPath === ':memory:' ||
      deps.vaultDb.dbPath === ':memory:' ||
      deps.coreDb.dbPath !== deps.vaultDb.dbPath;

    res.status(ok ? 200 : 503).json({
      ok,
      status: ok ? 'healthy' : 'degraded',
      splitBrainActive: ok && physicallySeparate,
      coreDbReady,
      vaultDbReady,
      adapters: {
        telecom: deps.adapters.telecom.provider,
        payment: deps.adapters.payment.provider,
        kyc: deps.adapters.kyc.provider,
      },
      markets: ['cairo', 'dubai', 'riyadh'],
    });
  });

  router.get('/public/stats', (req, res) => {
    const rawMarket = typeof req.query.market === 'string' ? req.query.market.toLowerCase() : 'all';
    if (
      rawMarket !== 'cairo' &&
      rawMarket !== 'dubai' &&
      rawMarket !== 'riyadh' &&
      rawMarket !== 'all'
    ) {
      res.status(400).json({
        error: "Invalid market parameter. Expected 'cairo', 'dubai', 'riyadh', or 'all'.",
        code: 'INVALID_MARKET',
      });
      return;
    }
    const stats = deps.coreDb.getPublicStats(rawMarket as Market | 'all');
    res.json(stats);
  });

  return router;
}
