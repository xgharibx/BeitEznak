import { Router } from 'express';
import { z } from 'zod';
import type { PaymentAdapter } from '../adapters/paymentAdapter.js';
import type { CoreDb } from '../db/coreDb.js';
import { parseWithSchema } from '../middleware/security.js';
import type { Currency, Market } from '../types.js';
import type { VaultCrypto } from '../vault/crypto.js';

const PaymentWebhookSchema = z.object({
  eventId: z.string().min(4).max(120),
  eventType: z.enum(['hold.pre_authorized', 'hold.released', 'hold.forfeited']),
  blindBuyerId: z.string().min(3).max(40),
  holdReference: z.string().min(2).max(120).optional(),
  amount: z.number().positive().optional(),
  currency: z.enum(['EGP', 'AED']).optional(),
  reason: z.string().max(400).optional(),
  occurredAt: z.string().max(80).optional(),
});

function defaultHoldDisplay(market: Market, amount?: number, currency?: Currency): string {
  if (typeof amount === 'number' && currency) {
    return `${currency} ${Math.round(amount).toLocaleString('en-US')} Refundable Hold`;
  }
  return market === 'dubai' ? 'AED 2,500 Refundable Hold' : 'EGP 10,000 Refundable Hold';
}

export function createWebhookRoutes(deps: {
  coreDb: CoreDb;
  vaultCrypto: VaultCrypto;
  paymentAdapter: PaymentAdapter;
  webhookHmacSecret?: string;
}): Router {
  const router = Router();

  // POST /api/webhooks/payments — HMAC-verified & strictly idempotent by eventId
  router.post('/webhooks/payments', (req, res) => {
    const signatureHeader = req.header('X-Veil-Webhook-Signature');
    const effectiveSecret =
      deps.webhookHmacSecret?.trim() ||
      process.env.WEBHOOK_HMAC_SECRET?.trim() ||
      deps.vaultCrypto.getDerivedWebhookSecret();

    const rawPayload = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
    const signatureValid = deps.paymentAdapter.verifyWebhookSignature(
      rawPayload,
      signatureHeader,
      effectiveSecret
    );

    if (!signatureValid) {
      res.status(401).json({
        error: 'Invalid or missing webhook signature.',
        code: 'INVALID_WEBHOOK_SIGNATURE',
      });
      return;
    }

    const body = parseWithSchema(PaymentWebhookSchema, req.body, res);
    if (!body) return;

    // Fast-path idempotency check before touching domain state
    const existingRecord = deps.coreDb.getIdempotencyKey(body.eventId);
    if (existingRecord) {
      res.status(200).json({
        ok: true,
        deduplicated: true,
        eventId: body.eventId,
      });
      return;
    }

    const buyer = deps.coreDb.getBuyer(body.blindBuyerId);
    if (!buyer) {
      res.status(404).json({
        error: 'Buyer profile not found.',
        code: 'BUYER_NOT_FOUND',
      });
      return;
    }

    // Atomic claim prevents duplicate side effects under concurrent webhook retries
    const claimed = deps.coreDb.tryClaimIdempotencyKey({
      key: body.eventId,
      source: 'payment_webhook',
      status: 'processing',
      responseJson: '{}',
    });

    if (!claimed) {
      res.status(200).json({
        ok: true,
        deduplicated: true,
        eventId: body.eventId,
      });
      return;
    }

    try {
      let updatedBuyer = buyer;

      if (body.eventType === 'hold.pre_authorized') {
        const nextTier = buyer.intentTier === 'explorer' ? 'silver' : buyer.intentTier;
        updatedBuyer =
          deps.coreDb.updateBuyer(buyer.blindBuyerId, {
            intentTier: nextTier,
            holdStatus: 'pre_authorized',
            holdAmountDisplay: defaultHoldDisplay(buyer.market, body.amount, body.currency),
            trustScore: Math.min(100, Math.max(buyer.trustScore + 15, 80)),
          }) ?? buyer;
      } else if (body.eventType === 'hold.released') {
        updatedBuyer =
          deps.coreDb.updateBuyer(buyer.blindBuyerId, {
            holdStatus: 'released',
            trustScore: Math.min(100, buyer.trustScore + 3),
          }) ?? buyer;
      } else if (body.eventType === 'hold.forfeited') {
        updatedBuyer =
          deps.coreDb.updateBuyer(buyer.blindBuyerId, {
            holdStatus: 'forfeited',
            trustScore: Math.max(0, buyer.trustScore - 20),
            showUpRate: Math.max(0, buyer.showUpRate - 15),
          }) ?? buyer;

        const reasonSummary = body.reason?.trim() || 'Confirmed viewing no-show';
        deps.coreDb.logComplianceEvent({
          eventType: 'hold_forfeited',
          severity: 'medium',
          market: buyer.market,
          brokerId: null,
          sessionId: null,
          blindBuyerId: buyer.blindBuyerId,
          summary: `Payment webhook ${body.eventId} forfeited refundable hold for ${buyer.blindBuyerId}. Reason: ${reasonSummary}`,
        });
      }

      const responsePayload = {
        ok: true as const,
        deduplicated: false as const,
        eventId: body.eventId,
        eventType: body.eventType,
        provider: deps.paymentAdapter.provider,
        buyer: updatedBuyer,
      };

      deps.coreDb.updateIdempotencyKey(
        body.eventId,
        'processed',
        JSON.stringify(responsePayload)
      );

      res.status(200).json(responsePayload);
    } catch (err) {
      deps.coreDb.deleteIdempotencyKey(body.eventId);
      throw err;
    }
  });

  return router;
}
