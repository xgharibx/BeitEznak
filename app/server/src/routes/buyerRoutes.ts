import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { scanAndScrubLeakage } from '../agents/antiLeakageAgent.js';
import { parseConciergeMessage } from '../agents/conciergeAgent.js';
import { matchBrokersForBrief } from '../agents/meritMatcherAgent.js';
import { evaluateBlindMortgage } from '../agents/mortgageAgent.js';
import type { CoreDb } from '../db/coreDb.js';
import {
  parseWithSchema,
  requireAuthenticated,
  requireRole,
  setBuyerSessionCookie,
} from '../middleware/security.js';
import { currencyForMarket, type Currency, type DemandBrief, type Market } from '../types.js';
import { normalizePhoneNumber, type VaultCrypto } from '../vault/crypto.js';
import type { VaultDb } from '../vault/vaultDb.js';

const OnboardSchema = z.object({
  phone: z
    .string()
    .min(7, 'Phone number is too short')
    .max(25, 'Phone number is too long')
    .refine(
      (val) => {
        const digits = normalizePhoneNumber(val).replace(/\D/g, '');
        return digits.length >= 8 && digits.length <= 16;
      },
      { message: 'Phone number must contain between 8 and 16 digits' }
    ),
  market: z.enum(['cairo', 'dubai', 'riyadh']),
  quietHours: z
    .object({
      start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24h format'),
      end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24h format'),
    })
    .optional(),
});

const ConciergeParseSchema = z.object({
  message: z.string().min(3).max(2000),
  market: z.enum(['cairo', 'dubai', 'riyadh']).default('cairo'),
});

const VerifyBpiSchema = z
  .object({
    targetTier: z.enum(['silver', 'gold']),
    budgetBandMin: z.number().positive().optional(),
    budgetBandMax: z.number().positive().optional(),
    proofSource: z.string().max(120).optional(),
  })
  .refine(
    (data) =>
      data.budgetBandMin === undefined ||
      data.budgetBandMax === undefined ||
      data.budgetBandMax >= data.budgetBandMin,
    {
      message: 'budgetBandMax must be greater than or equal to budgetBandMin',
      path: ['budgetBandMax'],
    }
  );

const UpdatePrivacySchema = z.object({
  pausedHunt: z.boolean().optional(),
  quietHours: z
    .object({
      start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24h format'),
      end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24h format'),
    })
    .optional(),
});

const LinkOptionalPhoneSchema = z.object({
  phone: z
    .string()
    .min(7, 'Phone number is too short')
    .max(25, 'Phone number is too long')
    .refine(
      (val) => {
        const digits = normalizePhoneNumber(val).replace(/\D/g, '');
        return digits.length >= 8 && digits.length <= 16;
      },
      { message: 'Phone number must contain between 8 and 16 digits' }
    ),
});

const RedeemReferralSchema = z.object({
  code: z.string().min(4).max(32),
});

const ProposalDecisionSchema = z.object({
  decision: z.enum(['shortlisted', 'rejected']),
  burnSessionIfOpen: z.boolean().optional(),
});

const BlindMortgageQuoteSchema = z.object({
  monthlyIncome: z.number().positive(),
  monthlyDebt: z.number().min(0).default(0),
  downPayment: z.number().positive(),
  tenorYears: z.number().int().min(5).max(25).default(15),
  employmentType: z.enum(['salaried', 'business_owner', 'expat_investor']).default('salaried'),
});

const AcceptBlindMortgageSchema = BlindMortgageQuoteSchema.extend({
  bankCode: z.string().min(3).max(20),
});

const CreateBriefSchema = z
  .object({
    market: z.enum(['cairo', 'dubai', 'riyadh']).optional(),
    transactionType: z.enum(['buy', 'rent', 'commercial']).default('buy'),
    district: z.string().min(2).max(100),
    unitType: z.string().min(2).max(80),
    budgetMin: z.number().positive(),
    budgetMax: z.number().positive(),
    paymentMode: z.enum(['cash', 'installments', 'mortgage']).default('installments'),
    downPayment: z.number().min(0).default(0),
    timelineDays: z.number().int().min(1).max(1825).default(90),
    notes: z.string().max(1500).default(''),
    clarityScore: z.number().int().min(0).max(100).optional(),
  })
  .refine((data) => data.budgetMax >= data.budgetMin, {
    message: 'budgetMax must be greater than or equal to budgetMin',
    path: ['budgetMax'],
  });

function formatCompactMillions(amount: number): string {
  if (amount >= 1_000_000) {
    const m = amount / 1_000_000;
    return Number.isInteger(m) ? `${m}M` : `${m.toFixed(1)}M`;
  }
  if (amount >= 1_000) {
    return `${Math.round(amount / 1_000)}K`;
  }
  return String(Math.round(amount));
}

function formatBudgetBandBadge(market: Market, min?: number, max?: number): string {
  const currency: Currency = currencyForMarket(market);
  const defaultMin = market === 'dubai' ? 2_500_000 : market === 'riyadh' ? 3_000_000 : 12_000_000;
  const defaultMax = market === 'dubai' ? 4_000_000 : market === 'riyadh' ? 4_800_000 : 16_000_000;
  const bandMin = min ?? defaultMin;
  const bandMax = max ?? Math.max(bandMin, defaultMax);
  return `Budget Band Verified: ${currency} ${formatCompactMillions(bandMin)}-${formatCompactMillions(
    bandMax
  )}`;
}

export function createBuyerRoutes(deps: {
  coreDb: CoreDb;
  vaultDb: VaultDb;
  vaultCrypto: VaultCrypto;
}): Router {
  const router = Router();

  // POST /api/buyers/onboard
  router.post('/buyers/onboard', (req, res) => {
    const body = parseWithSchema(OnboardSchema, req.body, res);
    if (!body) return;

    // Anti-abuse deduplication via salted HMAC-SHA256 hash inside Vault DB (never Core DB!)
    const existingBlindId = deps.vaultDb.findBlindBuyerIdByPhoneHash(body.phone);
    if (existingBlindId) {
      const existingBuyer = deps.coreDb.getBuyer(existingBlindId);
      if (existingBuyer) {
        setBuyerSessionCookie(res, deps.vaultCrypto, existingBuyer.blindBuyerId);
        res.status(200).json({ buyer: existingBuyer });
        return;
      }
    }

    const blindBuyerId = deps.coreDb.generateUniqueBlindBuyerId();
    const quietHours = body.quietHours ?? { start: '22:00', end: '09:00' };
    const createdAt = new Date().toISOString();

    // 1. Store AES-256-GCM encrypted phone STRICTLY in Privacy Vault DB
    deps.vaultDb.storeEncryptedIdentity({
      blindBuyerId,
      rawPhone: body.phone,
      ttlDays: 30,
    });

    // 2. Store ZERO-PII buyer profile in Core DB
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

    // 3. Issue signed httpOnly; SameSite=Strict session cookie
    setBuyerSessionCookie(res, deps.vaultCrypto, buyer.blindBuyerId);

    res.status(201).json({ buyer });
  });

  // GET /api/buyers/:blindBuyerId
  router.get('/buyers/:blindBuyerId', requireAuthenticated, (req, res) => {
    const actor = req.veilActor!;
    const targetBuyerId = String(req.params.blindBuyerId);
    const isOwner = actor.role === 'buyer' && actor.actorId === targetBuyerId;
    const isOps = actor.role === 'ops';

    if (!isOwner && !isOps) {
      res.status(403).json({
        error: 'Forbidden. You can only access your own private buyer pass.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const buyer = deps.coreDb.getBuyer(targetBuyerId);
    if (!buyer) {
      res.status(404).json({ error: 'Buyer profile not found.', code: 'BUYER_NOT_FOUND' });
      return;
    }

    const briefs = deps.coreDb.listBriefsByBuyer(buyer.blindBuyerId);
    const sessions = deps.coreDb.listSessionsByBuyer(buyer.blindBuyerId);
    const viewings = deps.coreDb.listViewingsByBuyer(buyer.blindBuyerId);

    res.json({ buyer, briefs, sessions, viewings });
  });

  // POST /api/ai/concierge/parse
  router.post('/ai/concierge/parse', requireRole('buyer'), async (req, res, next) => {
    try {
      const body = parseWithSchema(ConciergeParseSchema, req.body, res);
      if (!body) return;

      const parsed = await parseConciergeMessage(body.message, body.market);
      res.json(parsed);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/buyers/:blindBuyerId/verify-bpi
  router.post('/buyers/:blindBuyerId/verify-bpi', requireRole('buyer'), (req, res) => {
    const targetBuyerId = String(req.params.blindBuyerId);
    if (req.veilActor!.actorId !== targetBuyerId) {
      res.status(403).json({
        error: 'Forbidden. You can only verify BPI for your own private buyer pass.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const body = parseWithSchema(VerifyBpiSchema, req.body, res);
    if (!body) return;

    const existing = deps.coreDb.getBuyer(targetBuyerId);
    if (!existing) {
      res.status(404).json({ error: 'Buyer profile not found.', code: 'BUYER_NOT_FOUND' });
      return;
    }

    if (body.targetTier === 'silver') {
      const holdAmountDisplay =
        existing.market === 'dubai'
          ? 'AED 2,500 Refundable Hold'
          : existing.market === 'riyadh'
            ? 'SAR 2,500 Refundable Hold'
            : 'EGP 10,000 Refundable Hold';

      const updated = deps.coreDb.updateBuyer(existing.blindBuyerId, {
        intentTier: 'silver',
        holdStatus: 'pre_authorized',
        holdAmountDisplay,
        trustScore: Math.min(100, Math.max(existing.trustScore + 18, 80)),
      });

      res.json({ buyer: updated });
      return;
    }

    // Gold Tier: zero-retention blind financial band check (stores ZERO bank statements or PII!)
    const financialBadge = formatBudgetBandBadge(
      existing.market,
      body.budgetBandMin,
      body.budgetBandMax
    );

    const updated = deps.coreDb.updateBuyer(existing.blindBuyerId, {
      intentTier: 'gold',
      financialBadge,
      trustScore: Math.min(100, Math.max(existing.trustScore + 28, 93)),
    });

    res.json({ buyer: updated });
  });

  // POST /api/buyers/:blindBuyerId/briefs
  router.post('/buyers/:blindBuyerId/briefs', requireRole('buyer'), (req, res) => {
    const targetBuyerId = String(req.params.blindBuyerId);
    if (req.veilActor!.actorId !== targetBuyerId) {
      res.status(403).json({
        error: 'Forbidden. You can only publish demand briefs under your own private buyer pass.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const body = parseWithSchema(CreateBriefSchema, req.body, res);
    if (!body) return;

    const buyer = deps.coreDb.getBuyer(targetBuyerId);
    if (!buyer) {
      res.status(404).json({ error: 'Buyer profile not found.', code: 'BUYER_NOT_FOUND' });
      return;
    }

    const market: Market = body.market ?? buyer.market;
    const currency: Currency = currencyForMarket(market);
    const prefix = market === 'dubai' ? 'DXB' : market === 'riyadh' ? 'RUH' : 'CAI';
    const briefId = `BRF-${prefix}-${crypto
      .randomBytes(3)
      .toString('hex')
      .toUpperCase()}`;

    // Scrub brief notes so buyer cannot accidentally persist PII into Core DB
    const scrubbedNotes = scanAndScrubLeakage(body.notes).cleanedBody;

    const computedClarity =
      body.clarityScore ??
      Math.min(
        100,
        70 +
          (body.downPayment > 0 || body.paymentMode === 'cash' ? 10 : 0) +
          (body.timelineDays > 0 ? 10 : 0) +
          (scrubbedNotes.length >= 15 ? 10 : 0)
      );

    // Run Merit Matcher Agent with strict intent-tier gating
    const allBrokers = deps.coreDb.listBrokers(market);
    const rankedMatches = matchBrokersForBrief({
      briefId,
      market,
      district: body.district,
      intentTier: buyer.intentTier,
      brokers: allBrokers,
      limit: 3,
    });
    const matchedBrokers = rankedMatches.map((m) => m.broker);
    const matchedBrokerIds = matchedBrokers.map((b) => b.id);

    const brief: DemandBrief = deps.coreDb.createBrief({
      id: briefId,
      blindBuyerId: buyer.blindBuyerId,
      market,
      transactionType: body.transactionType,
      district: body.district.trim(),
      unitType: body.unitType.trim(),
      budgetMin: body.budgetMin,
      budgetMax: body.budgetMax,
      currency,
      paymentMode: body.paymentMode,
      downPayment: body.downPayment,
      timelineDays: body.timelineDays,
      notes: scrubbedNotes,
      clarityScore: computedClarity,
      intentTier: buyer.intentTier,
      buyerTrustScore: buyer.trustScore,
      financialBadge: buyer.financialBadge,
      status: matchedBrokerIds.length > 0 ? 'matched' : 'open',
      matchedBrokerIds,
      createdAt: new Date().toISOString(),
    });

    res.status(201).json({ brief, matchedBrokers });
  });

  // PATCH /api/buyers/:blindBuyerId/privacy — Live Pause Hunt (Ghost Mode) & Quiet Hours
  router.patch('/buyers/:blindBuyerId/privacy', requireRole('buyer'), (req, res) => {
    const targetBuyerId = String(req.params.blindBuyerId);
    if (req.veilActor!.actorId !== targetBuyerId) {
      res.status(403).json({
        error: 'Forbidden. You can only update privacy controls for your own pass.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const body = parseWithSchema(UpdatePrivacySchema, req.body, res);
    if (!body) return;

    const updated = deps.coreDb.updateBuyer(targetBuyerId, {
      ...(body.pausedHunt !== undefined ? { pausedHunt: body.pausedHunt } : {}),
      ...(body.quietHours ? { quietHours: body.quietHours } : {}),
    });

    if (!updated) {
      res.status(404).json({ error: 'Buyer profile not found.', code: 'BUYER_NOT_FOUND' });
      return;
    }

    res.json({ buyer: updated });
  });

  // POST /api/buyers/:blindBuyerId/link-phone — Optional phone linking for Zero-Phone Ghost Pass buyers
  router.post('/buyers/:blindBuyerId/link-phone', requireRole('buyer'), (req, res) => {
    const targetBuyerId = String(req.params.blindBuyerId);
    if (req.veilActor!.actorId !== targetBuyerId) {
      res.status(403).json({
        error: 'Forbidden. You can only link a phone number to your own private pass.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const body = parseWithSchema(LinkOptionalPhoneSchema, req.body, res);
    if (!body) return;

    const existing = deps.coreDb.getBuyer(targetBuyerId);
    if (!existing) {
      res.status(404).json({ error: 'Buyer profile not found.', code: 'BUYER_NOT_FOUND' });
      return;
    }

    deps.vaultDb.storeEncryptedIdentity({
      blindBuyerId: targetBuyerId,
      rawPhone: body.phone,
      ttlDays: 30,
    });

    const updated = deps.coreDb.updateBuyer(targetBuyerId, {
      authMode: 'vault_phone',
    });

    res.json({ buyer: updated, carrierPstnReady: true });
  });

  // GET /api/buyers/:blindBuyerId/referrals — Zero-PII Viral Growth Loop
  router.get('/buyers/:blindBuyerId/referrals', requireRole('buyer'), (req, res) => {
    const targetBuyerId = String(req.params.blindBuyerId);
    if (req.veilActor!.actorId !== targetBuyerId) {
      res.status(403).json({
        error: 'Forbidden. You can only view your own referral status.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const buyer = deps.coreDb.getBuyer(targetBuyerId);
    if (!buyer) {
      res.status(404).json({ error: 'Buyer profile not found.', code: 'BUYER_NOT_FOUND' });
      return;
    }

    const referralCode = buyer.referralCode ?? `IZN-${buyer.blindBuyerId.replace(/^BUY-/i, '')}`;
    const referralsCount = deps.coreDb.countReferralsByCode(referralCode);

    res.json({
      referralCode,
      referralsCount,
      referredByCode: buyer.referredByCode ?? null,
      bonusCredit: buyer.referralBonusCredit ?? null,
      rewardSummary:
        buyer.market === 'dubai'
          ? '+10 Trust Boost & AED 1,500 Extra Handover Snagging Credit for both parties'
          : '+10 Trust Boost & EGP 5,000 Extra Handover Snagging Credit for both parties',
    });
  });

  // POST /api/buyers/:blindBuyerId/referrals/redeem
  router.post('/buyers/:blindBuyerId/referrals/redeem', requireRole('buyer'), (req, res) => {
    const targetBuyerId = String(req.params.blindBuyerId);
    if (req.veilActor!.actorId !== targetBuyerId) {
      res.status(403).json({
        error: 'Forbidden. You can only redeem referrals on your own pass.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const body = parseWithSchema(RedeemReferralSchema, req.body, res);
    if (!body) return;

    const buyer = deps.coreDb.getBuyer(targetBuyerId);
    if (!buyer) {
      res.status(404).json({ error: 'Buyer profile not found.', code: 'BUYER_NOT_FOUND' });
      return;
    }

    if (buyer.referredByCode) {
      res.status(409).json({
        error: 'A referral perk has already been activated on this private pass.',
        code: 'ALREADY_REFERRED',
      });
      return;
    }

    const normalizedCode = body.code.trim().toUpperCase();
    const referrer = deps.coreDb.findBuyerByReferralCode(normalizedCode);
    if (!referrer) {
      res.status(404).json({
        error: 'Referral code not recognized.',
        code: 'INVALID_REFERRAL_CODE',
      });
      return;
    }

    if (referrer.blindBuyerId === buyer.blindBuyerId) {
      res.status(400).json({
        error: 'You cannot redeem your own referral code.',
        code: 'SELF_REFERRAL',
      });
      return;
    }

    const buyerCredit =
      buyer.market === 'dubai'
        ? 'AED 1,500 Extra Snagging Credit'
        : 'EGP 5,000 Extra Snagging Credit';
    const referrerCredit =
      referrer.market === 'dubai'
        ? 'AED 1,500 Extra Snagging Credit'
        : 'EGP 5,000 Extra Snagging Credit';

    const updatedBuyer = deps.coreDb.updateBuyer(buyer.blindBuyerId, {
      trustScore: Math.min(100, buyer.trustScore + 10),
      referredByCode: referrer.referralCode ?? normalizedCode,
      referralBonusCredit: buyerCredit,
    });

    deps.coreDb.updateBuyer(referrer.blindBuyerId, {
      trustScore: Math.min(100, referrer.trustScore + 10),
      referralBonusCredit: referrer.referralBonusCredit ?? referrerCredit,
    });

    res.json({
      buyer: updatedBuyer,
      bonusCredit: buyerCredit,
    });
  });

  // POST /api/proposals/:proposalId/decision — Buyer Shortlist or Polite Dismiss (+ optional auto-burn)
  router.post('/proposals/:proposalId/decision', requireRole('buyer'), (req, res) => {
    const body = parseWithSchema(ProposalDecisionSchema, req.body, res);
    if (!body) return;

    const proposal = deps.coreDb.getProposal(String(req.params.proposalId));
    if (!proposal) {
      res.status(404).json({ error: 'Proposal not found.', code: 'PROPOSAL_NOT_FOUND' });
      return;
    }

    const brief = deps.coreDb.getBrief(proposal.briefId);
    if (!brief || brief.blindBuyerId !== req.veilActor!.actorId) {
      res.status(403).json({
        error: 'Forbidden. Only the brief owner can shortlist or dismiss offers.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const updatedProposal = deps.coreDb.updateProposalStatus(proposal.id, body.decision)!;
    let burnedSessionId: string | null = null;

    if (body.decision === 'rejected' && body.burnSessionIfOpen) {
      const openSession = deps.coreDb.findOpenSession(proposal.briefId, proposal.brokerId);
      if (openSession && openSession.status === 'active') {
        const burn = deps.vaultDb.burnProxyRoute(openSession.id);
        deps.coreDb.markSessionBurned(
          openSession.id,
          'Buyer politely dismissed proposal from comparison room',
          burn.burnLatencyMs
        );
        deps.coreDb.logComplianceEvent({
          eventType: 'bridge_burned',
          severity: 'low',
          market: brief.market,
          brokerId: proposal.brokerId,
          sessionId: openSession.id,
          blindBuyerId: brief.blindBuyerId,
          summary: `Auto-burned proxy route (${burn.burnLatencyMs}ms) when buyer dismissed proposal ${proposal.id}.`,
        });
        burnedSessionId = openSession.id;
      }
    }

    res.json({
      proposal: updatedProposal,
      burnedSessionId,
    });
  });

  // GET /api/buyers/:blindBuyerId/mortgage — List active Blind Mortgage Pre-Qualifications
  router.get('/buyers/:blindBuyerId/mortgage', requireRole('buyer'), (req, res) => {
    const targetBuyerId = String(req.params.blindBuyerId);
    if (req.veilActor!.actorId !== targetBuyerId) {
      res.status(403).json({
        error: 'Forbidden. You can only view your own blind mortgage pre-qualifications.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const buyer = deps.coreDb.getBuyer(targetBuyerId);
    if (!buyer) {
      res.status(404).json({ error: 'Buyer profile not found.', code: 'BUYER_NOT_FOUND' });
      return;
    }

    const preApprovals = deps.coreDb.listMortgagePreApprovalsByBuyer(targetBuyerId);
    res.json({ buyer, preApprovals });
  });

  // POST /api/buyers/:blindBuyerId/mortgage/quote — Zero-PII Blind Mortgage Underwriting
  router.post('/buyers/:blindBuyerId/mortgage/quote', requireRole('buyer'), (req, res) => {
    const targetBuyerId = String(req.params.blindBuyerId);
    if (req.veilActor!.actorId !== targetBuyerId) {
      res.status(403).json({
        error: 'Forbidden. You can only request mortgage quotes under your own pass.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const body = parseWithSchema(BlindMortgageQuoteSchema, req.body, res);
    if (!body) return;

    const buyer = deps.coreDb.getBuyer(targetBuyerId);
    if (!buyer) {
      res.status(404).json({ error: 'Buyer profile not found.', code: 'BUYER_NOT_FOUND' });
      return;
    }

    const evaluation = evaluateBlindMortgage({
      market: buyer.market,
      monthlyIncome: body.monthlyIncome,
      monthlyDebt: body.monthlyDebt,
      downPayment: body.downPayment,
      tenorYears: body.tenorYears,
      employmentType: body.employmentType,
    });

    res.json({
      market: buyer.market,
      ...evaluation,
      existingPreApprovals: deps.coreDb.listMortgagePreApprovalsByBuyer(targetBuyerId),
    });
  });

  // POST /api/buyers/:blindBuyerId/mortgage/accept — Accept Blind Pre-Approval & Auto-Unlock Gold Priority!
  router.post('/buyers/:blindBuyerId/mortgage/accept', requireRole('buyer'), (req, res) => {
    const targetBuyerId = String(req.params.blindBuyerId);
    if (req.veilActor!.actorId !== targetBuyerId) {
      res.status(403).json({
        error: 'Forbidden. You can only accept a mortgage pre-approval for your own pass.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const body = parseWithSchema(AcceptBlindMortgageSchema, req.body, res);
    if (!body) return;

    const buyer = deps.coreDb.getBuyer(targetBuyerId);
    if (!buyer) {
      res.status(404).json({ error: 'Buyer profile not found.', code: 'BUYER_NOT_FOUND' });
      return;
    }

    const evaluation = evaluateBlindMortgage({
      market: buyer.market,
      monthlyIncome: body.monthlyIncome,
      monthlyDebt: body.monthlyDebt,
      downPayment: body.downPayment,
      tenorYears: body.tenorYears,
      employmentType: body.employmentType,
    });

    const chosen = evaluation.quotes.find(
      (q) => q.bankCode.toUpperCase() === body.bankCode.trim().toUpperCase()
    );
    if (!chosen) {
      res.status(400).json({
        error: 'Selected bank product is not available in your market.',
        code: 'INVALID_BANK_CODE',
      });
      return;
    }

    const badgeLabel = `Mortgage Pre-Qualified: ${chosen.currency} ${formatCompactMillions(
      chosen.maxPropertyBudget
    )} · ${chosen.bankName}`;

    const preApproval = deps.coreDb.createMortgagePreApproval({
      id: `MTG-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      blindBuyerId: buyer.blindBuyerId,
      market: buyer.market,
      currency: chosen.currency,
      bankCode: chosen.bankCode,
      bankName: chosen.bankName,
      productName: chosen.productName,
      maxApprovedBudget: chosen.maxPropertyBudget,
      monthlyPaymentEstimate: chosen.monthlyPayment,
      rateAprPct: chosen.rateAprPct,
      tenorYears: chosen.tenorYears,
      originationCommissionEstimate: chosen.originationCommissionEstimate,
      badgeLabel,
      status: 'active',
      issuedAt: new Date().toISOString(),
    });

    // Automatically elevate buyer to Gold Priority with Zero-PII Bank Attestation Badge!
    const updatedBuyer = deps.coreDb.updateBuyer(buyer.blindBuyerId, {
      intentTier: 'gold',
      financialBadge: badgeLabel,
      trustScore: Math.min(100, Math.max(buyer.trustScore + 26, 94)),
    });

    res.status(201).json({
      preApproval,
      buyer: updatedBuyer,
    });
  });

  return router;
}
