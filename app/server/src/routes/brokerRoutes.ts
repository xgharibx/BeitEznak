import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { scanAndScrubLeakage } from '../agents/antiLeakageAgent.js';
import { canBrokerAccessBrief, validateBrokerLicense } from '../agents/meritMatcherAgent.js';
import { auditProposal } from '../agents/proposalAuditAgent.js';
import type { CoreDb } from '../db/coreDb.js';
import {
  parseWithSchema,
  requireAuthenticated,
  requireRole,
  setRoleSessionCookie,
} from '../middleware/security.js';
import type { Market } from '../types.js';
import type { VaultCrypto } from '../vault/crypto.js';

const RegisterBrokerSchema = z.object({
  name: z.string().min(2).max(100),
  agencyName: z.string().min(2).max(120),
  market: z.enum(['cairo', 'dubai']),
  districts: z.array(z.string().min(2).max(80)).min(1).max(10),
  licenseAuthority: z.enum(['GOEIC', 'DLD_RERA', 'REGA_FAL']),
  licenseNumber: z.string().min(4).max(40),
});

const CreateProposalSchema = z.object({
  briefId: z.string().min(3).max(40),
  brokerId: z.string().min(3).max(40),
  projectName: z.string().min(2).max(120),
  district: z.string().min(2).max(100),
  unitType: z.string().min(2).max(80),
  areaSqm: z.number().positive().max(25_000),
  totalPrice: z.number().positive(),
  downPayment: z.number().min(0),
  installmentYears: z.number().int().min(0).max(30),
  monthlyInstallment: z.number().min(0).optional(),
  maintenanceFeePct: z.number().min(0).max(30).default(8),
  deliveryYear: z.number().int().min(2024).max(2040),
  notes: z.string().max(1500).default(''),
});

export function createBrokerRoutes(deps: { coreDb: CoreDb; vaultCrypto: VaultCrypto }): Router {
  const router = Router();

  // GET /api/brokers?market=cairo|dubai
  router.get('/brokers', (req, res) => {
    const rawMarket = typeof req.query.market === 'string' ? req.query.market.toLowerCase() : 'all';
    if (rawMarket !== 'cairo' && rawMarket !== 'dubai' && rawMarket !== 'all') {
      res.status(400).json({
        error: "Invalid market parameter. Expected 'cairo', 'dubai', or 'all'.",
        code: 'INVALID_MARKET',
      });
      return;
    }

    const brokers = deps.coreDb.listBrokers(rawMarket as Market | 'all');
    res.json({ brokers });
  });

  // POST /api/brokers/register
  router.post('/brokers/register', (req, res) => {
    const body = parseWithSchema(RegisterBrokerSchema, req.body, res);
    if (!body) return;

    const licenseVerification = validateBrokerLicense(body.licenseAuthority, body.licenseNumber);
    if (!licenseVerification.valid) {
      res.status(400).json({
        error: licenseVerification.reason,
        code: 'INVALID_LICENSE_FORMAT',
        licenseVerification,
      });
      return;
    }

    const prefix = body.market === 'dubai' ? 'BRK-DXB' : 'BRK-CAI';
    const brokerId = `${prefix}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const broker = deps.coreDb.createBroker({
      id: brokerId,
      name: body.name.trim(),
      agencyName: body.agencyName.trim(),
      market: body.market,
      districts: body.districts.map((d) => d.trim()),
      licenseAuthority: body.licenseAuthority,
      licenseNumber: licenseVerification.normalizedNumber,
      licenseVerified: true,
      tier: 'standard', // Meritocratic entry ladder
      meritScore: 72,
      responseSlaMinutes: 15,
      accuracyRate: 100,
      closedDeals: 0,
      complianceStrikes: 0,
      suspended: false,
    });

    setRoleSessionCookie(res, deps.vaultCrypto, 'broker', broker.id);
    res.status(201).json({ broker, licenseVerification });
  });

  // GET /api/brokers/:brokerId/feed
  router.get('/brokers/:brokerId/feed', requireRole('broker'), (req, res) => {
    const targetBrokerId = String(req.params.brokerId);
    if (req.veilActor!.actorId !== targetBrokerId) {
      res.status(403).json({
        error: 'Forbidden. You can only access your own advisor demand feed.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const broker = deps.coreDb.getBroker(targetBrokerId);
    if (!broker) {
      res.status(404).json({ error: 'Broker not found.', code: 'BROKER_NOT_FOUND' });
      return;
    }

    const marketBriefs = deps.coreDb.listBriefsByMarket(broker.market);
    const briefs = marketBriefs.filter((brief) => canBrokerAccessBrief(broker, brief));
    const sessions = deps.coreDb.listSessionsByBroker(broker.id);
    const proposals = deps.coreDb.listProposalsByBroker(broker.id);

    res.json({ broker, briefs, sessions, proposals });
  });

  // POST /api/proposals
  router.post('/proposals', requireRole('broker'), (req, res) => {
    const body = parseWithSchema(CreateProposalSchema, req.body, res);
    if (!body) return;

    if (req.veilActor!.actorId !== body.brokerId) {
      res.status(403).json({
        error: 'Forbidden. You can only submit proposals under your own licensed advisor account.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const brief = deps.coreDb.getBrief(body.briefId);
    if (!brief) {
      res.status(404).json({ error: 'Demand brief not found.', code: 'BRIEF_NOT_FOUND' });
      return;
    }

    const broker = deps.coreDb.getBroker(body.brokerId);
    if (!broker) {
      res.status(404).json({ error: 'Broker not found.', code: 'BROKER_NOT_FOUND' });
      return;
    }

    if (broker.suspended) {
      res.status(403).json({
        error: 'Broker account is suspended and cannot submit proposals.',
        code: 'BROKER_SUSPENDED',
      });
      return;
    }

    if (broker.market !== brief.market) {
      res.status(400).json({
        error: 'Broker market does not match the demand brief market.',
        code: 'MARKET_MISMATCH',
      });
      return;
    }

    // 1. Run Anti-Leakage Scrubber on proposal notes
    const scrub = scanAndScrubLeakage(body.notes);
    let complianceStrike = false;

    if (scrub.redacted) {
      complianceStrike = true;
      const strikeOutcome = deps.coreDb.applyBrokerComplianceStrike(broker.id, 8);
      deps.coreDb.logComplianceEvent({
        eventType: 'anti_leakage_redaction',
        severity: scrub.severity === 'critical' ? 'critical' : 'high',
        market: brief.market,
        brokerId: broker.id,
        sessionId: null,
        blindBuyerId: brief.blindBuyerId,
        summary: `Proposal notes scrubbed for ${broker.id} (${scrub.reason ?? 'contact leakage'}) — -8 Merit strike applied.`,
      });
      if (strikeOutcome.autoSuspended) {
        deps.coreDb.logComplianceEvent({
          eventType: 'auto_suspension',
          severity: 'critical',
          market: brief.market,
          brokerId: broker.id,
          sessionId: null,
          blindBuyerId: brief.blindBuyerId,
          summary: `Broker ${broker.id} auto-suspended after reaching compliance strike threshold.`,
        });
      }
    }

    // 2. Run AI Proposal Audit Agent
    const audit = auditProposal({
      market: brief.market,
      district: body.district,
      areaSqm: body.areaSqm,
      totalPrice: body.totalPrice,
      downPayment: body.downPayment,
      installmentYears: body.installmentYears,
      monthlyInstallment: body.monthlyInstallment,
      maintenanceFeePct: body.maintenanceFeePct,
      deliveryYear: body.deliveryYear,
      briefBudgetMax: brief.budgetMax,
    });

    const proposalId = `PROP-${brief.market === 'dubai' ? 'DXB' : 'CAI'}-${crypto
      .randomBytes(3)
      .toString('hex')
      .toUpperCase()}`;

    if (audit.aiAudit.baitPriceFlag) {
      deps.coreDb.adjustBrokerStats(broker.id, { meritDelta: -4 });
      deps.coreDb.logComplianceEvent({
        eventType: 'bait_price_flag',
        severity: 'high',
        market: brief.market,
        brokerId: broker.id,
        sessionId: null,
        blindBuyerId: brief.blindBuyerId,
        summary: `AI Proposal Auditor flagged ${proposalId} (${body.projectName}) for bait-price anomaly (${audit.aiAudit.pricePerSqm} vs median ${audit.aiAudit.marketMedianPerSqm}/sqm).`,
      });
    }

    const proposal = deps.coreDb.createProposal({
      id: proposalId,
      briefId: brief.id,
      brokerId: broker.id,
      projectName: body.projectName.trim(),
      district: body.district.trim(),
      unitType: body.unitType.trim(),
      areaSqm: body.areaSqm,
      totalPrice: body.totalPrice,
      downPayment: body.downPayment,
      installmentYears: body.installmentYears,
      monthlyInstallment: audit.monthlyInstallment,
      maintenanceFeePct: body.maintenanceFeePct,
      deliveryYear: body.deliveryYear,
      notes: scrub.cleanedBody,
      aiAudit: audit.aiAudit,
      status: 'submitted',
    });

    res.status(201).json({
      proposal,
      notesRedacted: scrub.redacted,
      complianceStrike,
    });
  });

  // GET /api/briefs/:briefId/proposals
  router.get('/briefs/:briefId/proposals', requireAuthenticated, (req, res) => {
    const brief = deps.coreDb.getBrief(String(req.params.briefId));
    if (!brief) {
      res.status(404).json({ error: 'Demand brief not found.', code: 'BRIEF_NOT_FOUND' });
      return;
    }

    const actor = req.veilActor!;
    const allProposals = deps.coreDb.listProposalsByBrief(brief.id);

    if (actor.role === 'ops') {
      res.json({ brief, proposals: allProposals });
      return;
    }

    if (actor.role === 'buyer') {
      if (brief.blindBuyerId !== actor.actorId) {
        res.status(403).json({
          error: 'Forbidden. You can only view proposals for your own demand briefs.',
          code: 'FORBIDDEN_RESOURCE',
        });
        return;
      }
      res.json({ brief, proposals: allProposals });
      return;
    }

    // Broker: only allowed if eligible for the brief or already submitted a proposal;
    // returns ONLY the broker's own proposals so competitors cannot spy on competing quotes.
    const broker = deps.coreDb.getBroker(actor.actorId);
    const ownProposals = allProposals.filter((p) => p.brokerId === actor.actorId);
    if (!broker || (!canBrokerAccessBrief(broker, brief) && ownProposals.length === 0)) {
      res.status(403).json({
        error: 'Forbidden. You do not have access to proposals for this demand brief.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    res.json({ brief, proposals: ownProposals });
  });

  return router;
}
