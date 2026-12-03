import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { Router } from 'express';
import { z } from 'zod';
import { scanAndScrubLeakage } from '../agents/antiLeakageAgent.js';
import type { CoreDb } from '../db/coreDb.js';
import {
  parseWithSchema,
  requireAuthenticated,
  requireRole,
} from '../middleware/security.js';
import {
  currencyForMarket,
  type ClientProtectionCertificate,
  type Currency,
  type Market,
} from '../types.js';
import { safeEqualStrings, sha256Hex } from '../vault/crypto.js';
import type { VaultDb } from '../vault/vaultDb.js';

const CreateSessionSchema = z.object({
  briefId: z.string().min(3).max(40),
  brokerId: z.string().min(3).max(40),
});

const SendMessageSchema = z.object({
  senderRole: z.enum(['buyer', 'broker']),
  body: z.string().min(1).max(2000),
});

const CallSessionSchema = z.object({
  callerRole: z.enum(['buyer', 'broker']),
  simulatedHour: z.number().int().min(0).max(23).optional(),
});

const BurnSessionSchema = z.object({
  reason: z
    .string()
    .max(500)
    .optional()
    .transform((v) => {
      const trimmed = (v ?? '').trim();
      return trimmed.length >= 2 ? trimmed : 'Buyer ended conversation';
    }),
});

const CreateViewingSchema = z.object({
  projectName: z.string().min(2).max(150),
  scheduledAt: z
    .string()
    .min(5)
    .max(80)
    .refine((v) => Number.isFinite(Date.parse(v)), {
      message: 'scheduledAt must be a valid ISO date/time string',
    }),
});

const CheckinViewingSchema = z.object({
  role: z.enum(['buyer', 'broker']),
  qrToken: z.string().min(4).max(80),
  priceAccuracyConfirmed: z.boolean().optional(),
});

const SmartRevealSchema = z.object({
  legalFullName: z.string().min(3).max(150),
  nationalIdOrPassport: z.string().min(5).max(40),
  unitCode: z.string().min(2).max(60),
  agreedPrice: z.number().positive(),
});

const SubmitReviewSchema = z.object({
  role: z.enum(['buyer', 'broker']),
  score: z.number().int().min(1).max(5),
  flags: z.record(z.string(), z.boolean()).default({}),
  comment: z.string().max(1000).default(''),
});

const CreateEscrowEoiSchema = z.object({
  reservationAmount: z.number().positive(),
  requestLegalAudit: z.boolean().default(true),
});

const UpdateEscrowEoiSchema = z.object({
  status: z.enum(['escrow_locked', 'legal_audit_active', 'developer_allocated']).optional(),
  legalAuditRequested: z.boolean().optional(),
});

const CreateDisputeSchema = z.object({
  category: z.enum([
    'bait_pricing',
    'off_platform_poaching',
    'viewing_no_show',
    'commission_dispute',
  ]),
  summary: z.string().min(6).max(1000),
});

const MISCONDUCT_BURN_REGEX =
  /abuse|pushy|spam|harass|bait|mislead|fake|rude|leak|whatsapp|pressure|aggressive|unprofessional/i;

function getMarketLocalHour(market: Market): number {
  const timeZone =
    market === 'dubai' ? 'Asia/Dubai' : market === 'riyadh' ? 'Asia/Riyadh' : 'Africa/Cairo';
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hour12: false,
      timeZone,
    }).format(new Date());
    const parsed = Number.parseInt(hourStr, 10);
    return Number.isFinite(parsed) ? parsed % 24 : new Date().getUTCHours();
  } catch {
    return new Date().getUTCHours();
  }
}

function isWithinQuietHours(quietHours: { start: string; end: string }, currentHour: number): boolean {
  const startHour = Number.parseInt(quietHours.start.split(':')[0] ?? '22', 10);
  const endHour = Number.parseInt(quietHours.end.split(':')[0] ?? '9', 10);
  if (!Number.isFinite(startHour) || !Number.isFinite(endHour)) return false;
  if (startHour === endHour) return false;
  if (startHour > endHour) {
    return currentHour >= startHour || currentHour < endHour;
  }
  return currentHour >= startHour && currentHour < endHour;
}

export function createSessionRoutes(deps: {
  coreDb: CoreDb;
  vaultDb: VaultDb;
  currentHourProvider?: (market: Market) => number;
}): Router {
  const router = Router();
  const resolveHour = deps.currentHourProvider ?? getMarketLocalHour;

  // POST /api/sessions
  router.post('/sessions', requireRole('buyer'), (req, res) => {
    const body = parseWithSchema(CreateSessionSchema, req.body, res);
    if (!body) return;

    const brief = deps.coreDb.getBrief(body.briefId);
    if (!brief) {
      res.status(404).json({ error: 'Demand brief not found.', code: 'BRIEF_NOT_FOUND' });
      return;
    }

    if (brief.blindBuyerId !== req.veilActor!.actorId) {
      res.status(403).json({
        error: 'Forbidden. Only the brief owner can open a masked session.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const broker = deps.coreDb.getBroker(body.brokerId);
    if (!broker) {
      res.status(404).json({ error: 'Broker not found.', code: 'BROKER_NOT_FOUND' });
      return;
    }

    if (broker.suspended) {
      res.status(403).json({
        error: 'Cannot open a masked session with a suspended broker.',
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

    // Idempotent reuse if an active or revealed session already exists for this pair
    const existing = deps.coreDb.findOpenSession(brief.id, broker.id);
    if (existing) {
      res.status(200).json({ session: existing });
      return;
    }

    const prefix = brief.market === 'dubai' ? 'DXB' : brief.market === 'riyadh' ? 'RUH' : 'CAI';
    const sessionId = `SES-${prefix}-${crypto
      .randomBytes(3)
      .toString('hex')
      .toUpperCase()}`;

    const vaultRoute = deps.vaultDb.allocateProxyRoute({
      sessionId,
      blindBuyerId: brief.blindBuyerId,
      brokerId: broker.id,
      market: brief.market,
      ttlDays: 7,
    });

    deps.coreDb.createSession({
      id: sessionId,
      briefId: brief.id,
      blindBuyerId: brief.blindBuyerId,
      brokerId: broker.id,
      proxyDid: vaultRoute.proxyDid,
      ttlExpiresAt: vaultRoute.ttlExpiresAt,
    });

    deps.coreDb.addChatMessage({
      sessionId,
      senderRole: 'system',
      senderLabel: 'VEIL Shield',
      body: `Masked session active on ${vaultRoute.proxyDid}. Real phone numbers are isolated inside the encrypted Privacy Vault. Off-platform solicitation is automatically scrubbed.`,
      redacted: false,
      redactionReason: null,
    });

    const hydrated = deps.coreDb.getSession(sessionId)!;
    res.status(201).json({ session: hydrated });
  });

  // GET /api/sessions/:sessionId
  router.get('/sessions/:sessionId', requireAuthenticated, (req, res) => {
    const session = deps.coreDb.getSession(String(req.params.sessionId));
    if (!session) {
      res.status(404).json({ error: 'Session not found.', code: 'SESSION_NOT_FOUND' });
      return;
    }

    const actor = req.veilActor!;
    const allowed =
      actor.role === 'ops' ||
      (actor.role === 'buyer' && session.blindBuyerId === actor.actorId) ||
      (actor.role === 'broker' && session.brokerId === actor.actorId);

    if (!allowed) {
      res.status(403).json({
        error: 'Forbidden. You are not a participant in this masked session.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const viewing = deps.coreDb.getLatestViewingForSession(session.id);
    const review = deps.coreDb.getReviewBySession(session.id);
    const escrowEoi = deps.coreDb.getEscrowEoiBySession(session.id);
    const disputes = deps.coreDb.listDisputeCasesBySession(session.id);

    res.json({ session, viewing, review, escrowEoi, disputes });
  });

  // POST /api/sessions/:sessionId/messages
  router.post('/sessions/:sessionId/messages', requireRole('buyer', 'broker'), (req, res) => {
    const body = parseWithSchema(SendMessageSchema, req.body, res);
    if (!body) return;

    const session = deps.coreDb.getSession(String(req.params.sessionId));
    if (!session) {
      res.status(404).json({ error: 'Session not found.', code: 'SESSION_NOT_FOUND' });
      return;
    }

    const actor = req.veilActor!;
    const isParticipant =
      (actor.role === 'buyer' && session.blindBuyerId === actor.actorId) ||
      (actor.role === 'broker' && session.brokerId === actor.actorId);
    if (!isParticipant) {
      res.status(403).json({
        error: 'Forbidden. You are not a participant in this masked session.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }
    if (body.senderRole !== actor.role) {
      res.status(403).json({
        error: 'Forbidden. Sender role must match your authenticated account role.',
        code: 'ROLE_SPOOF_FORBIDDEN',
      });
      return;
    }

    if (session.status === 'burned') {
      res.status(410).json({
        error: 'This session has been burned. Messaging is permanently disabled.',
        code: 'BRIDGE_BURNED',
      });
      return;
    }

    const brief = deps.coreDb.getBrief(session.briefId);
    const market: Market = brief?.market ?? 'cairo';

    let finalBody = body.body.trim();
    let redacted = false;
    let redactionReason: string | null = null;
    let complianceStrike = false;

    // Enforce real-time Arabic/English Anti-Leakage Guardian strictly before Smart Reveal
    if (session.status !== 'revealed') {
      const scan = scanAndScrubLeakage(finalBody);
      if (scan.redacted) {
        finalBody = scan.cleanedBody;
        redacted = true;
        redactionReason = scan.reason;

        if (body.senderRole === 'broker') {
          complianceStrike = true;
          const strikeResult = deps.coreDb.applyBrokerComplianceStrike(session.brokerId, 8);
          deps.coreDb.logComplianceEvent({
            eventType: 'anti_leakage_redaction',
            severity: scan.severity === 'critical' ? 'critical' : 'high',
            market,
            brokerId: session.brokerId,
            sessionId: session.id,
            blindBuyerId: session.blindBuyerId,
            summary: `Anti-Leakage Shield scrubbed broker message in ${session.id} (${scan.reason}) — automatic -8 Merit strike applied.`,
          });
          if (strikeResult.autoSuspended) {
            deps.coreDb.logComplianceEvent({
              eventType: 'auto_suspension',
              severity: 'critical',
              market,
              brokerId: session.brokerId,
              sessionId: session.id,
              blindBuyerId: session.blindBuyerId,
              summary: `Broker ${session.brokerId} auto-suspended after repeated compliance violations.`,
            });
          }
        } else {
          deps.coreDb.logComplianceEvent({
            eventType: 'anti_leakage_redaction',
            severity: 'low',
            market,
            brokerId: session.brokerId,
            sessionId: session.id,
            blindBuyerId: session.blindBuyerId,
            summary: `Protective anti-leakage scrub prevented buyer from exposing personal contact before Deal Lock in ${session.id}.`,
          });
        }
      }
    }

    const senderLabel =
      body.senderRole === 'buyer'
        ? `Blind Buyer ${session.blindBuyerId}`
        : `${session.brokerName} (${session.agencyName})`;

    const message = deps.coreDb.addChatMessage({
      sessionId: session.id,
      senderRole: body.senderRole,
      senderLabel,
      body: finalBody,
      redacted,
      redactionReason,
    });

    const updatedSession = deps.coreDb.getSession(session.id)!;
    res.status(201).json({
      message,
      session: updatedSession,
      complianceStrike,
    });
  });

  // POST /api/sessions/:sessionId/call
  router.post('/sessions/:sessionId/call', requireRole('buyer', 'broker'), (req, res) => {
    const body = parseWithSchema(CallSessionSchema, req.body, res);
    if (!body) return;

    const t0 = performance.now();
    const session = deps.coreDb.getSession(String(req.params.sessionId));
    if (!session) {
      res.status(404).json({ error: 'Session not found.', code: 'SESSION_NOT_FOUND' });
      return;
    }

    const actor = req.veilActor!;
    const isParticipant =
      (actor.role === 'buyer' && session.blindBuyerId === actor.actorId) ||
      (actor.role === 'broker' && session.brokerId === actor.actorId);
    if (!isParticipant) {
      res.status(403).json({
        error: 'Forbidden. You are not a participant in this masked session.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }
    if (body.callerRole !== actor.role) {
      res.status(403).json({
        error: 'Forbidden. Caller role must match your authenticated account role.',
        code: 'ROLE_SPOOF_FORBIDDEN',
      });
      return;
    }

    const brief = deps.coreDb.getBrief(session.briefId);
    const market: Market = brief?.market ?? 'cairo';

    // Check Core session state AND physical Vault proxy route table
    const activeRoute = deps.vaultDb.getActiveProxyRoute(session.id);
    if (session.status === 'burned' || !activeRoute) {
      deps.coreDb.logComplianceEvent({
        eventType: 'spam_call_blocked',
        severity: 'high',
        market,
        brokerId: session.brokerId,
        sessionId: session.id,
        blindBuyerId: session.blindBuyerId,
        summary: `Blocked ${body.callerRole} redial attempt on destroyed proxy route for ${session.id} (HTTP 410 BRIDGE_BURNED).`,
      });
      res.status(410).json({
        error: 'This session has expired. Proxy route permanently destroyed.',
        code: 'BRIDGE_BURNED',
      });
      return;
    }

    // Enforce Buyer Pause Hunt (Ghost Mode) & Quiet Hours for incoming broker calls
    // simulatedHour override is strictly disallowed in production
    const buyer = deps.coreDb.getBuyer(session.blindBuyerId);
    if (body.callerRole === 'broker') {
      if (buyer?.pausedHunt) {
        deps.coreDb.logComplianceEvent({
          eventType: 'quiet_hours_blocked',
          severity: 'medium',
          market,
          brokerId: session.brokerId,
          sessionId: session.id,
          blindBuyerId: session.blindBuyerId,
          summary: `Blocked broker call while buyer had Pause Hunt (Ghost Mode) active in ${session.id}.`,
        });
        res.status(403).json({
          connected: false,
          error: 'Buyer has enabled Pause Hunt (Ghost Mode). All advisor calls are paused until resumed.',
          code: 'BUYER_PAUSED_HUNT',
        });
        return;
      }

      const allowSimulatedHour = process.env.NODE_ENV !== 'production';
      const currentHour =
        allowSimulatedHour && typeof body.simulatedHour === 'number'
          ? body.simulatedHour
          : resolveHour(market);
      if (buyer && isWithinQuietHours(buyer.quietHours, currentHour)) {
        deps.coreDb.logComplianceEvent({
          eventType: 'quiet_hours_blocked',
          severity: 'medium',
          market,
          brokerId: session.brokerId,
          sessionId: session.id,
          blindBuyerId: session.blindBuyerId,
          summary: `Blocked broker call during buyer quiet hours (${buyer.quietHours.start}-${buyer.quietHours.end}) in ${session.id}.`,
        });
        res.status(403).json({
          connected: false,
          error: `Call blocked by Buyer Quiet Hours (${buyer.quietHours.start}–${buyer.quietHours.end}).`,
          code: 'QUIET_HOURS_ACTIVE',
          quietHours: buyer.quietHours,
        });
        return;
      }
    }

    const latencyMs = Math.max(1, Math.round((performance.now() - t0) * 100) / 100);
    const isZeroPhoneBuyer = buyer?.authMode === 'ghost_key';
    const channelMode = isZeroPhoneBuyer ? 'in_app_webrtc' : 'carrier_pstn_masked';
    const whisper = isZeroPhoneBuyer
      ? body.callerRole === 'broker'
        ? `BeitEznak Zero-Phone WebRTC Audio — Connecting ${session.brokerName} to Ghost Buyer ${session.blindBuyerId}. Zero phone number on file.`
        : `BeitEznak Zero-Phone WebRTC Audio — In-app encrypted voice relay to ${session.brokerName}. No phone number required.`
      : body.callerRole === 'broker'
        ? `BeitEznak Masked Call — Connecting ${session.brokerName} to Blind Buyer ${session.blindBuyerId} via ${activeRoute.proxyDid}. Buyer phone remains encrypted in Vault.`
        : `BeitEznak Masked Call — Connecting Blind Buyer ${session.blindBuyerId} to ${session.brokerName} via ${activeRoute.proxyDid}. Your real number is hidden.`;

    res.json({
      connected: true,
      proxyDid: isZeroPhoneBuyer ? 'IN-APP WEBRTC (ZERO-PHONE)' : activeRoute.proxyDid,
      channelMode,
      whisper,
      latencyMs,
    });
  });

  // POST /api/sessions/:sessionId/burn — BURN THE BRIDGE (<200ms Vault Route Destruction)
  router.post('/sessions/:sessionId/burn', requireRole('buyer'), (req, res) => {
    const body = parseWithSchema(BurnSessionSchema, req.body ?? {}, res);
    if (!body) return;

    const existing = deps.coreDb.getSession(String(req.params.sessionId));
    if (!existing) {
      res.status(404).json({ error: 'Session not found.', code: 'SESSION_NOT_FOUND' });
      return;
    }

    if (existing.blindBuyerId !== req.veilActor!.actorId) {
      res.status(403).json({
        error: 'Forbidden. Only the buyer who owns this private line can burn the bridge.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    if (existing.status === 'burned') {
      res.json({
        session: existing,
        burnLatencyMs: existing.burnLatencyMs ?? 1,
      });
      return;
    }

    const t0 = performance.now();
    // 1. Permanently delete proxy route from Privacy Vault DB
    deps.vaultDb.burnProxyRoute(existing.id);

    const brief = deps.coreDb.getBrief(existing.briefId);
    const market: Market = brief?.market ?? 'cairo';

    // 2. Apply compliance penalty if burn reason cites abuse/pushiness/bait
    const misconductReported = MISCONDUCT_BURN_REGEX.test(body.reason);
    if (misconductReported) {
      const strike = deps.coreDb.applyBrokerComplianceStrike(existing.brokerId, 10);
      if (strike.autoSuspended) {
        deps.coreDb.logComplianceEvent({
          eventType: 'auto_suspension',
          severity: 'critical',
          market,
          brokerId: existing.brokerId,
          sessionId: existing.id,
          blindBuyerId: existing.blindBuyerId,
          summary: `Broker ${existing.brokerId} auto-suspended after misconduct Burn-the-Bridge report.`,
        });
      }
    }

    const burnLatencyMs = Math.max(1, Math.round((performance.now() - t0) * 100) / 100);

    // 3. Lock session in Core DB & record immutable system audit line
    deps.coreDb.markSessionBurned(existing.id, body.reason.trim(), burnLatencyMs);
    deps.coreDb.addChatMessage({
      sessionId: existing.id,
      senderRole: 'system',
      senderLabel: 'VEIL Burn Protocol',
      body: `BRIDGE BURNED in ${burnLatencyMs}ms. Proxy DID ${existing.proxyDid} permanently destroyed in Privacy Vault. Reason: ${body.reason.trim()}.`,
      redacted: false,
      redactionReason: null,
    });

    deps.coreDb.logComplianceEvent({
      eventType: 'bridge_burned',
      severity: misconductReported ? 'high' : 'medium',
      market,
      brokerId: existing.brokerId,
      sessionId: existing.id,
      blindBuyerId: existing.blindBuyerId,
      summary: `Proxy route destroyed in ${burnLatencyMs}ms for ${existing.id} (${
        misconductReported ? 'misconduct penalty applied' : 'buyer-initiated teardown'
      }).`,
    });

    const burnedSession = deps.coreDb.getSession(existing.id)!;
    res.json({
      session: burnedSession,
      burnLatencyMs,
    });
  });

  // POST /api/sessions/:sessionId/viewings
  router.post('/sessions/:sessionId/viewings', requireRole('buyer', 'broker'), (req, res) => {
    const body = parseWithSchema(CreateViewingSchema, req.body, res);
    if (!body) return;

    const session = deps.coreDb.getSession(String(req.params.sessionId));
    if (!session) {
      res.status(404).json({ error: 'Session not found.', code: 'SESSION_NOT_FOUND' });
      return;
    }

    const actor = req.veilActor!;
    const isParticipant =
      (actor.role === 'buyer' && session.blindBuyerId === actor.actorId) ||
      (actor.role === 'broker' && session.brokerId === actor.actorId);
    if (!isParticipant) {
      res.status(403).json({
        error: 'Forbidden. Only session participants can schedule a viewing pass.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    if (session.status === 'burned') {
      res.status(410).json({
        error: 'Cannot schedule a viewing on a burned session.',
        code: 'BRIDGE_BURNED',
      });
      return;
    }

    const viewingId = `VW-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const qrToken = `VEIL-QR-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

    const viewing = deps.coreDb.createViewing({
      id: viewingId,
      sessionId: session.id,
      briefId: session.briefId,
      blindBuyerId: session.blindBuyerId,
      brokerId: session.brokerId,
      projectName: body.projectName.trim(),
      scheduledAt: body.scheduledAt.trim(),
      qrToken,
      checkedInBuyer: false,
      checkedInBroker: false,
      priceAccuracyConfirmed: null,
      status: 'scheduled',
    });

    deps.coreDb.updateBriefStatus(session.briefId, 'viewing');
    deps.coreDb.addChatMessage({
      sessionId: session.id,
      senderRole: 'system',
      senderLabel: 'VEIL Viewing Pass',
      body: `QR Viewing Pass ${viewing.id} issued for ${viewing.projectName} (${viewing.scheduledAt}). Both sides scan on-site to release refundable holds & verify listed pricing.`,
      redacted: false,
      redactionReason: null,
    });

    res.status(201).json({ viewing });
  });

  // POST /api/viewings/:viewingId/checkin
  router.post('/viewings/:viewingId/checkin', requireRole('buyer', 'broker'), (req, res) => {
    const body = parseWithSchema(CheckinViewingSchema, req.body, res);
    if (!body) return;

    const viewing = deps.coreDb.getViewing(String(req.params.viewingId));
    if (!viewing) {
      res.status(404).json({ error: 'Viewing pass not found.', code: 'VIEWING_NOT_FOUND' });
      return;
    }

    const actor = req.veilActor!;
    const isParticipant =
      (actor.role === 'buyer' && viewing.blindBuyerId === actor.actorId) ||
      (actor.role === 'broker' && viewing.brokerId === actor.actorId);
    if (!isParticipant) {
      res.status(403).json({
        error: 'Forbidden. You are not authorized to check in on this viewing pass.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }
    if (body.role !== actor.role) {
      res.status(403).json({
        error: 'Forbidden. Check-in role must match your authenticated account role.',
        code: 'ROLE_SPOOF_FORBIDDEN',
      });
      return;
    }

    if (!safeEqualStrings(viewing.qrToken, body.qrToken.trim())) {
      res.status(403).json({
        error: 'Invalid QR Viewing Pass token.',
        code: 'INVALID_QR_TOKEN',
      });
      return;
    }

    const brief = deps.coreDb.getBrief(viewing.briefId);
    const market: Market = brief?.market ?? 'cairo';

    const alreadyCheckedIn =
      (body.role === 'buyer' && viewing.checkedInBuyer) ||
      (body.role === 'broker' && viewing.checkedInBroker);

    if (alreadyCheckedIn) {
      res.json({
        viewing,
        buyer: deps.coreDb.getBuyer(viewing.blindBuyerId),
        broker: deps.coreDb.getBroker(viewing.brokerId),
        holdReleased: false,
        brokerAutoSuspended: false,
      });
      return;
    }

    const nextCheckedInBuyer = viewing.checkedInBuyer || body.role === 'buyer';
    const nextCheckedInBroker = viewing.checkedInBroker || body.role === 'broker';
    let nextPriceAccuracy = viewing.priceAccuracyConfirmed;
    let brokerAutoSuspended = false;

    if (body.role === 'buyer' && typeof body.priceAccuracyConfirmed === 'boolean') {
      nextPriceAccuracy = body.priceAccuracyConfirmed;
      if (body.priceAccuracyConfirmed === false) {
        // Bait-and-switch on site! 3 bait strikes -> automatic broker suspension
        const strike = deps.coreDb.applyBrokerBaitStrike(viewing.brokerId);
        brokerAutoSuspended = strike.autoSuspended;

        deps.coreDb.logComplianceEvent({
          eventType: 'bait_viewing_strike',
          severity: 'high',
          market,
          brokerId: viewing.brokerId,
          sessionId: viewing.sessionId,
          blindBuyerId: viewing.blindBuyerId,
          summary: `Buyer reported bait pricing at viewing ${viewing.id} — broker ${viewing.brokerId} now at ${strike.baitStrikes}/3 bait strikes.`,
        });

        if (strike.autoSuspended) {
          deps.coreDb.logComplianceEvent({
            eventType: 'auto_suspension',
            severity: 'critical',
            market,
            brokerId: viewing.brokerId,
            sessionId: viewing.sessionId,
            blindBuyerId: viewing.blindBuyerId,
            summary: `AUTO-SUSPENDED: Broker ${viewing.brokerId} reached 3/3 bait-price strikes.`,
          });
        }
      } else {
        deps.coreDb.adjustBrokerStats(viewing.brokerId, { meritDelta: 2, accuracyDelta: 1 });
      }
    }

    const completedNow = nextCheckedInBuyer && nextCheckedInBroker;
    const newlyCompleted = completedNow && viewing.status !== 'completed';
    const nextStatus = completedNow ? 'completed' : viewing.status;

    const updatedViewing = deps.coreDb.updateViewingCheckin({
      viewingId: viewing.id,
      checkedInBuyer: nextCheckedInBuyer,
      checkedInBroker: nextCheckedInBroker,
      priceAccuracyConfirmed: nextPriceAccuracy,
      status: nextStatus,
    })!;

    let buyer = deps.coreDb.getBuyer(viewing.blindBuyerId);
    let holdReleased = false;

    if (newlyCompleted && buyer) {
      const releaseHold = buyer.holdStatus === 'pre_authorized';
      holdReleased = releaseHold;
      buyer = deps.coreDb.updateBuyer(buyer.blindBuyerId, {
        holdStatus: releaseHold ? 'released' : buyer.holdStatus,
        showUpRate: Math.min(100, buyer.showUpRate + 2),
        trustScore: Math.min(100, buyer.trustScore + 5),
      });
    }

    const broker = deps.coreDb.getBroker(viewing.brokerId);
    res.json({
      viewing: updatedViewing,
      buyer,
      broker,
      holdReleased,
      brokerAutoSuspended,
    });
  });

  // POST /api/sessions/:sessionId/smart-reveal — Deal Lock + Encrypted Vault KYC + Certificate
  router.post('/sessions/:sessionId/smart-reveal', requireRole('buyer'), (req, res) => {
    const body = parseWithSchema(SmartRevealSchema, req.body, res);
    if (!body) return;

    const session = deps.coreDb.getSession(String(req.params.sessionId));
    if (!session) {
      res.status(404).json({ error: 'Session not found.', code: 'SESSION_NOT_FOUND' });
      return;
    }

    if (session.blindBuyerId !== req.veilActor!.actorId) {
      res.status(403).json({
        error: 'Forbidden. Only the owning buyer can authorize Smart Reveal & legal KYC.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    if (session.status === 'burned') {
      res.status(410).json({
        error: 'Cannot execute Smart Reveal on a burned session.',
        code: 'BRIDGE_BURNED',
      });
      return;
    }

    if (session.status === 'revealed') {
      res.status(409).json({
        error: 'This session has already completed Smart Reveal.',
        code: 'ALREADY_REVEALED',
        clientProtectionCertId: session.clientProtectionCertId,
      });
      return;
    }

    const brief = deps.coreDb.getBrief(session.briefId);
    const market: Market = brief?.market ?? 'cairo';
    const currency: Currency = currencyForMarket(market);
    const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const certId = `CERT-VEIL-${market.toUpperCase()}-${dateStamp}-${crypto
      .randomBytes(3)
      .toString('hex')
      .toUpperCase()}`;

    // 1. Encrypt legal KYC payload with AES-256-GCM and store STRICTLY in Privacy Vault DB
    const vaultKyc = deps.vaultDb.storeEncryptedDealKyc({
      certId,
      sessionId: session.id,
      blindBuyerId: session.blindBuyerId,
      legalFullName: body.legalFullName,
      nationalIdOrPassport: body.nationalIdOrPassport,
      unitCode: body.unitCode,
      agreedPrice: body.agreedPrice,
    });

    // 2. Calculate developer commission split & Buyer Closing Perks (ZERO PII in Core DB!)
    const developerCommissionPct = market === 'dubai' ? 4.0 : 2.5;
    const developerCommissionAmount = Math.round(body.agreedPrice * (developerCommissionPct / 100));
    const veilPlatformFeeAmount = Math.round(developerCommissionAmount * 0.3);
    const brokerPayoutAmount = developerCommissionAmount - veilPlatformFeeAmount;

    const buyerClosingPerks =
      market === 'dubai'
        ? [
            'Legal Contract Audit — RERA SPA Review (AED 3,500 Value)',
            'Snagging Credit — Certified Handover Inspection (AED 4,000 Value)',
            'DLD Master Client Protection Certificate',
          ]
        : market === 'riyadh'
          ? [
              'Legal Contract Audit — REGA / Wafi SPA Review (SAR 4,000 Value)',
              'Snagging Credit — Certified Handover Inspection (SAR 4,500 Value)',
              'REGA Master Client Protection Certificate',
            ]
          : [
              'Legal Contract Audit — Independent Developer SPA Review (EGP 15,000 Value)',
              'Snagging Credit — Post-Handover Engineering Inspection (EGP 20,000 Value)',
              'Master Developer Client Protection Certificate',
            ];

    const issuedAt = new Date().toISOString();
    const certificateHash = sha256Hex(
      `${certId}|${session.id}|${session.blindBuyerId}|${session.brokerId}|${body.unitCode}|${body.agreedPrice}|${issuedAt}`
    );

    const certificate: ClientProtectionCertificate = deps.coreDb.createCertificate({
      certId,
      sessionId: session.id,
      briefId: session.briefId,
      blindBuyerId: session.blindBuyerId,
      brokerId: session.brokerId,
      brokerName: session.brokerName,
      agencyName: session.agencyName,
      market,
      unitCode: body.unitCode.trim(),
      agreedPrice: body.agreedPrice,
      currency,
      developerCommissionPct,
      developerCommissionAmount,
      veilPlatformFeeAmount,
      brokerPayoutAmount,
      buyerClosingPerks,
      kycStoredInVaultOnly: true,
      retentionYears: vaultKyc.retentionYears,
      certificateHash,
      issuedAt,
    });

    deps.coreDb.markSessionRevealed(session.id, certId);
    deps.coreDb.updateBriefStatus(session.briefId, 'revealed');
    deps.coreDb.adjustBrokerStats(session.brokerId, { closedDealsDelta: 1, meritDelta: 3 });

    deps.coreDb.addChatMessage({
      sessionId: session.id,
      senderRole: 'system',
      senderLabel: 'VEIL Smart Reveal',
      body: `DEAL LOCKED — Master Client Protection Certificate ${certId} issued for unit ${body.unitCode.trim()}. Buyer KYC sealed in AES-256-GCM Vault (5-year statutory retention). Closing Perks unlocked!`,
      redacted: false,
      redactionReason: null,
    });

    const revealedSession = deps.coreDb.getSession(session.id)!;
    res.status(201).json({
      session: revealedSession,
      certificate,
    });
  });

  // POST /api/sessions/:sessionId/reviews — Double-Blind Simultaneous Review Reveal
  router.post('/sessions/:sessionId/reviews', requireRole('buyer', 'broker'), (req, res) => {
    const body = parseWithSchema(SubmitReviewSchema, req.body, res);
    if (!body) return;

    const session = deps.coreDb.getSession(String(req.params.sessionId));
    if (!session) {
      res.status(404).json({ error: 'Session not found.', code: 'SESSION_NOT_FOUND' });
      return;
    }

    const actor = req.veilActor!;
    const isParticipant =
      (actor.role === 'buyer' && session.blindBuyerId === actor.actorId) ||
      (actor.role === 'broker' && session.brokerId === actor.actorId);
    if (!isParticipant) {
      res.status(403).json({
        error: 'Forbidden. Only session participants can submit a review.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }
    if (body.role !== actor.role) {
      res.status(403).json({
        error: 'Forbidden. Review role must match your authenticated account role.',
        code: 'ROLE_SPOOF_FORBIDDEN',
      });
      return;
    }

    const cleanedComment =
      session.status === 'revealed'
        ? body.comment.trim()
        : scanAndScrubLeakage(body.comment).cleanedBody;

    const result =
      body.role === 'buyer'
        ? deps.coreDb.upsertDoubleBlindReview({
            sessionId: session.id,
            role: 'buyer',
            buyerRating: {
              score: body.score,
              accuratePricing: Boolean(body.flags.accuratePricing ?? true),
              zeroPushiness: Boolean(body.flags.zeroPushiness ?? true),
              comment: cleanedComment,
            },
          })
        : deps.coreDb.upsertDoubleBlindReview({
            sessionId: session.id,
            role: 'broker',
            brokerRating: {
              score: body.score,
              clearRequirements: Boolean(body.flags.clearRequirements ?? true),
              respectful: Boolean(body.flags.respectful ?? true),
              comment: cleanedComment,
            },
          });

    // When BOTH sides submit, simultaneously apply merit/trust updates
    if (result.justRevealed && result.review.revealed) {
      if (result.review.buyerRating) {
        const meritDelta = result.review.buyerRating.score >= 4 ? 2 : -4;
        deps.coreDb.adjustBrokerStats(session.brokerId, { meritDelta });
      }
      if (result.review.brokerRating) {
        const buyer = deps.coreDb.getBuyer(session.blindBuyerId);
        if (buyer) {
          const trustDelta = result.review.brokerRating.score >= 4 ? 2 : -4;
          deps.coreDb.updateBuyer(buyer.blindBuyerId, {
            trustScore: buyer.trustScore + trustDelta,
          });
        }
      }
    }

    res.json({ review: result.review });
  });

  // POST /api/sessions/:sessionId/escrow-eoi — Phase 3 Protected Developer EOI Deposit & Closing Perks Wallet
  router.post('/sessions/:sessionId/escrow-eoi', requireRole('buyer'), (req, res) => {
    const body = parseWithSchema(CreateEscrowEoiSchema, req.body, res);
    if (!body) return;

    const session = deps.coreDb.getSession(String(req.params.sessionId));
    if (!session) {
      res.status(404).json({ error: 'Session not found.', code: 'SESSION_NOT_FOUND' });
      return;
    }

    if (session.blindBuyerId !== req.veilActor!.actorId) {
      res.status(403).json({
        error: 'Forbidden. Only the owning buyer can lock an escrow EOI reservation.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    if (session.status !== 'revealed' || !session.clientProtectionCertId) {
      res.status(400).json({
        error: 'Complete Smart Reveal first to unlock the Protected Escrow EOI rail.',
        code: 'SMART_REVEAL_REQUIRED',
      });
      return;
    }

    const existing = deps.coreDb.getEscrowEoiBySession(session.id);
    if (existing) {
      res.status(200).json({ escrowEoi: existing });
      return;
    }

    const brief = deps.coreDb.getBrief(session.briefId);
    const market: Market = brief?.market ?? 'cairo';
    const currency: Currency = currencyForMarket(market);
    const certs = deps.coreDb.listCertificates(100);
    const cert = certs.find((c) => c.certId === session.clientProtectionCertId);
    const now = new Date().toISOString();

    const escrowEoi = deps.coreDb.createEscrowEoi({
      id: `EOI-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      certId: session.clientProtectionCertId,
      sessionId: session.id,
      blindBuyerId: session.blindBuyerId,
      brokerId: session.brokerId,
      market,
      currency,
      unitCode: cert?.unitCode ?? 'RESERVED-UNIT',
      reservationAmount: body.reservationAmount,
      status: body.requestLegalAudit ? 'legal_audit_active' : 'escrow_locked',
      legalAuditRequested: body.requestLegalAudit,
      snaggingVoucherCode: `SNG-BZN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      createdAt: now,
      updatedAt: now,
    });

    deps.coreDb.addChatMessage({
      sessionId: session.id,
      senderRole: 'system',
      senderLabel: 'BeitEznak Escrow Rail',
      body: `Protected EOI ${escrowEoi.id} locked (${currency} ${body.reservationAmount.toLocaleString('en-US')}). Independent Legal SPA Review ${
        body.requestLegalAudit ? 'activated' : 'ready'
      } & Snagging Voucher ${escrowEoi.snaggingVoucherCode} issued.`,
      redacted: false,
      redactionReason: null,
    });

    res.status(201).json({ escrowEoi });
  });

  // PATCH /api/sessions/:sessionId/escrow-eoi — Advance Closing Perks / Allocation Milestone
  router.patch('/sessions/:sessionId/escrow-eoi', requireRole('buyer'), (req, res) => {
    const body = parseWithSchema(UpdateEscrowEoiSchema, req.body, res);
    if (!body) return;

    const session = deps.coreDb.getSession(String(req.params.sessionId));
    if (!session) {
      res.status(404).json({ error: 'Session not found.', code: 'SESSION_NOT_FOUND' });
      return;
    }
    if (session.blindBuyerId !== req.veilActor!.actorId) {
      res.status(403).json({
        error: 'Forbidden. Only the owning buyer can update this escrow reservation.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const updated = deps.coreDb.updateEscrowEoi(session.id, body);
    if (!updated) {
      res.status(404).json({ error: 'Escrow EOI reservation not found.', code: 'EOI_NOT_FOUND' });
      return;
    }

    res.json({ escrowEoi: updated });
  });

  // POST /api/sessions/:sessionId/disputes — Escalate Poaching / Bait / No-Show to Ops Arbitration Desk
  router.post('/sessions/:sessionId/disputes', requireRole('buyer', 'broker'), (req, res) => {
    const body = parseWithSchema(CreateDisputeSchema, req.body, res);
    if (!body) return;

    const session = deps.coreDb.getSession(String(req.params.sessionId));
    if (!session) {
      res.status(404).json({ error: 'Session not found.', code: 'SESSION_NOT_FOUND' });
      return;
    }

    const actor = req.veilActor!;
    const isParticipant =
      (actor.role === 'buyer' && session.blindBuyerId === actor.actorId) ||
      (actor.role === 'broker' && session.brokerId === actor.actorId);
    if (!isParticipant) {
      res.status(403).json({
        error: 'Forbidden. Only session participants can file a compliance dispute.',
        code: 'FORBIDDEN_RESOURCE',
      });
      return;
    }

    const brief = deps.coreDb.getBrief(session.briefId);
    const market: Market = brief?.market ?? 'cairo';
    const scrubbedSummary = scanAndScrubLeakage(body.summary).cleanedBody;

    const dispute = deps.coreDb.createDisputeCase({
      id: `DSP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      sessionId: session.id,
      market,
      openedByRole: actor.role as 'buyer' | 'broker',
      blindBuyerId: session.blindBuyerId,
      brokerId: session.brokerId,
      category: body.category,
      summary: scrubbedSummary,
      status: 'open',
      resolutionNote: null,
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    });

    deps.coreDb.logComplianceEvent({
      eventType: 'manual_suspension_toggle',
      severity: 'high',
      market,
      brokerId: session.brokerId,
      sessionId: session.id,
      blindBuyerId: session.blindBuyerId,
      summary: `Dispute ${dispute.id} opened by ${actor.role} (${body.category}) — routed to Ops Escrow & Arbitration Desk.`,
    });

    res.status(201).json({ dispute });
  });

  return router;
}
