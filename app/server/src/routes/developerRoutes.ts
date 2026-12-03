import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { CoreDb } from '../db/coreDb.js';
import { parseWithSchema, requireRole } from '../middleware/security.js';
import type { Currency, Market } from '../types.js';

const CreateInventorySchema = z.object({
  developerName: z.string().min(2).max(100),
  projectName: z.string().min(2).max(120),
  market: z.enum(['cairo', 'dubai', 'riyadh']),
  district: z.string().min(2).max(100),
  unitType: z.string().min(2).max(80),
  areaSqm: z.number().positive().max(25_000),
  officialPrice: z.number().positive(),
  minDownPaymentPct: z.number().min(0).max(100).default(10),
  maxInstallmentYears: z.number().int().min(0).max(25).default(8),
  deliveryYear: z.number().int().min(2025).max(2040).default(2028),
  unitsAvailable: z.number().int().min(1).max(5000).default(10),
});

export function createDeveloperRoutes(deps: { coreDb: CoreDb }): Router {
  const router = Router();

  // Strictly restrict Developer Intelligence Portal to authenticated Developer Partners & Ops
  router.use('/developer', requireRole('developer', 'ops'));

  // GET /api/developer/demand-heatmap?market=cairo|dubai|all
  router.get('/developer/demand-heatmap', (req, res) => {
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

    const clusters = deps.coreDb.getDeveloperDemandHeatmap(rawMarket as Market | 'all');
    const totalActiveBriefs = clusters.reduce((sum, c) => sum + c.activeBriefsCount, 0);
    const totalGold = clusters.reduce((sum, c) => sum + c.goldCount, 0);
    const totalSilver = clusters.reduce((sum, c) => sum + c.silverCount, 0);
    const weightedZeroPhone = clusters.reduce(
      (sum, c) => sum + (c.zeroPhoneSharePct * c.activeBriefsCount) / 100,
      0
    );

    res.json({
      market: rawMarket,
      zeroPiiVerified: true,
      summary: {
        totalActiveBriefs,
        goldSharePct: totalActiveBriefs > 0 ? Math.round((totalGold / totalActiveBriefs) * 100) : 0,
        verifiedIntentSharePct:
          totalActiveBriefs > 0
            ? Math.round(((totalGold + totalSilver) / totalActiveBriefs) * 100)
            : 0,
        zeroPhoneAdoptionPct:
          totalActiveBriefs > 0 ? Math.round((weightedZeroPhone / totalActiveBriefs) * 100) : 0,
        clustersCount: clusters.length,
      },
      clusters,
    });
  });

  // GET /api/developer/inventory?market=cairo|dubai|all
  router.get('/developer/inventory', (req, res) => {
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

    const inventory = deps.coreDb.listDeveloperInventory(rawMarket as Market | 'all');
    res.json({ inventory });
  });

  // POST /api/developer/inventory
  router.post('/developer/inventory', (req, res) => {
    const body = parseWithSchema(CreateInventorySchema, req.body, res);
    if (!body) return;

    const currency: Currency =
      body.market === 'dubai' ? 'AED' : body.market === 'riyadh' ? 'SAR' : 'EGP';
    const prefix = body.market === 'dubai' ? 'DXB' : body.market === 'riyadh' ? 'RUH' : 'CAI';
    const id = `INV-${prefix}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    const item = deps.coreDb.createDeveloperInventoryItem({
      id,
      developerName: body.developerName.trim(),
      projectName: body.projectName.trim(),
      market: body.market,
      district: body.district.trim(),
      unitType: body.unitType.trim(),
      areaSqm: body.areaSqm,
      officialPrice: body.officialPrice,
      currency,
      minDownPaymentPct: body.minDownPaymentPct,
      maxInstallmentYears: body.maxInstallmentYears,
      deliveryYear: body.deliveryYear,
      unitsAvailable: body.unitsAvailable,
      verifiedAt: new Date().toISOString(),
    });

    res.status(201).json({ item });
  });

  return router;
}
