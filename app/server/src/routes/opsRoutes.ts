import { Router } from 'express';
import { z } from 'zod';
import type { CoreDb } from '../db/coreDb.js';
import {
  createRequireOpsAdmin,
  parseWithSchema,
  requireOpsAdmin,
} from '../middleware/security.js';
import type { VaultDb } from '../vault/vaultDb.js';

const SuspendBrokerSchema = z.object({
  suspended: z.boolean(),
  reason: z
    .string()
    .max(500)
    .optional()
    .transform((v) => {
      const trimmed = (v ?? '').trim();
      return trimmed.length >= 2 ? trimmed : 'Ops compliance action';
    }),
});

const ResolveDisputeSchema = z.object({
  status: z.enum(['resolved_buyer_favor', 'resolved_broker_favor', 'penalty_applied']),
  resolutionNote: z.string().min(4).max(600),
});

export function createOpsRoutes(deps: {
  coreDb: CoreDb;
  vaultDb: VaultDb;
  opsAdminKey?: string;
}): Router {
  const router = Router();

  // Protect all /api/ops/* endpoints in strict production mode
  router.use('/ops', deps.opsAdminKey ? createRequireOpsAdmin(deps.opsAdminKey) : requireOpsAdmin);

  // GET /api/ops/overview
  router.get('/ops/overview', (_req, res) => {
    const coreAudit = deps.coreDb.getOpsMetricsAndCoreAudit();
    const vaultAudit = deps.vaultDb.getAuditSnapshot();
    const complianceEvents = deps.coreDb.listComplianceEvents(40);
    const certificates = deps.coreDb.listCertificates(25);
    const disputes = deps.coreDb.listDisputeCases(30);
    const amlQueue = deps.coreDb.listAmlScreeningQueue(25);

    // Dynamically verify physical Split-Brain separation & zero-PII isolation
    const physicallySeparateDbs =
      deps.coreDb.dbPath === ':memory:' ||
      deps.vaultDb.dbPath === ':memory:' ||
      deps.coreDb.dbPath !== deps.vaultDb.dbPath;

    const splitBrainVerified =
      physicallySeparateDbs &&
      !coreAudit.coreDbSample.piiColumnsPresent &&
      vaultAudit.allBlobsValidCiphertext &&
      !vaultAudit.plaintextExposed;

    res.json({
      metrics: {
        ...coreAudit.metrics,
        vaultIdentitiesCount: vaultAudit.identitiesCount,
        vaultGhostCredentialsCount: deps.vaultDb.countGhostCredentials(),
        vaultActiveRoutesCount: vaultAudit.activeRoutesCount,
        vaultKycRecordsCount: vaultAudit.kycRecordsCount,
      },
      complianceEvents,
      certificates,
      disputes,
      amlQueue,
      coreDbSample: coreAudit.coreDbSample,
      vaultDbSample: {
        dbFile: vaultAudit.dbFile,
        encryptionAlgorithm: vaultAudit.encryptionAlgorithm,
        plaintextExposed: vaultAudit.plaintextExposed,
        identities: vaultAudit.identities,
        activeProxyRoutes: vaultAudit.activeProxyRoutes,
        kycRecords: vaultAudit.kycRecords,
      },
      splitBrainVerified,
    });
  });

  // POST /api/ops/brokers/:brokerId/suspend
  router.post('/ops/brokers/:brokerId/suspend', (req, res) => {
    const body = parseWithSchema(SuspendBrokerSchema, req.body, res);
    if (!body) return;

    const broker = deps.coreDb.setBrokerSuspended(req.params.brokerId, body.suspended);
    if (!broker) {
      res.status(404).json({ error: 'Broker not found.', code: 'BROKER_NOT_FOUND' });
      return;
    }

    deps.coreDb.logComplianceEvent({
      eventType: 'manual_suspension_toggle',
      severity: body.suspended ? 'high' : 'low',
      market: broker.market,
      brokerId: broker.id,
      sessionId: null,
      blindBuyerId: null,
      summary: `Ops ${body.suspended ? 'suspended' : 'reinstated'} broker ${broker.id} (${
        broker.name
      }). Reason: ${body.reason.trim()}`,
    });

    res.json({ broker });
  });

  // POST /api/ops/disputes/:disputeId/resolve — Arbitrate Escrow / Poaching / Bait Disputes
  router.post('/ops/disputes/:disputeId/resolve', (req, res) => {
    const body = parseWithSchema(ResolveDisputeSchema, req.body, res);
    if (!body) return;

    const resolved = deps.coreDb.resolveDisputeCase(
      String(req.params.disputeId),
      body.status,
      body.resolutionNote
    );
    if (!resolved) {
      res.status(404).json({ error: 'Dispute case not found.', code: 'DISPUTE_NOT_FOUND' });
      return;
    }

    if (body.status === 'penalty_applied') {
      deps.coreDb.applyBrokerComplianceStrike(resolved.brokerId, 10);
    }

    deps.coreDb.logComplianceEvent({
      eventType: 'manual_suspension_toggle',
      severity: body.status === 'penalty_applied' ? 'high' : 'low',
      market: resolved.market,
      brokerId: resolved.brokerId,
      sessionId: resolved.sessionId,
      blindBuyerId: resolved.blindBuyerId,
      summary: `Ops resolved dispute ${resolved.id} (${body.status}): ${body.resolutionNote.trim()}`,
    });

    res.json({ dispute: resolved });
  });

  return router;
}
