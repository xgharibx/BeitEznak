import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { evaluateDoubleBlindReview } from '../agents/meritMatcherAgent.js';
import type {
  AgencyComplianceSummary,
  AmlScreeningRecord,
  Broker,
  BrokerPlanKey,
  BrokerReviewRating,
  BrokerSubscription,
  BrokerTier,
  BuyerAuthMode,
  BuyerProfile,
  BuyerReviewRating,
  ChatMessage,
  ClientProtectionCertificate,
  CommissionAdvance,
  ComplianceEvent,
  ComplianceEventType,
  Currency,
  DemandBrief,
  DemandHeatmapCluster,
  DeveloperInventoryItem,
  DisputeCase,
  DisputeCategory,
  DisputeStatus,
  DoubleBlindReview,
  EscrowEoiReservation,
  IntentTier,
  LicenseAuthority,
  Market,
  MaskedSession,
  MortgagePreApproval,
  PaymentMode,
  Proposal,
  ProposalAuditResult,
  TransactionType,
  Viewing,
} from '../types.js';

const FORBIDDEN_PII_COLUMNS = new Set([
  'phone',
  'phone_number',
  'msisdn',
  'mobile',
  'email',
  'real_name',
  'full_name',
  'legal_name',
  'legal_full_name',
  'national_id',
  'passport',
  'national_id_or_passport',
]);

interface RawBuyerRow {
  blind_buyer_id: string;
  market: Market;
  intent_tier: IntentTier;
  trust_score: number;
  show_up_rate: number;
  hold_status: 'none' | 'pre_authorized' | 'released' | 'forfeited';
  hold_amount_display: string | null;
  financial_badge: string | null;
  quiet_hours_start: string;
  quiet_hours_end: string;
  ghost_mode: number;
  auth_mode: BuyerAuthMode | null;
  paused_hunt: number | null;
  referral_code: string | null;
  referred_by_code: string | null;
  referral_bonus_credit: string | null;
  created_at: string;
}

interface RawBriefRow {
  id: string;
  blind_buyer_id: string;
  market: Market;
  transaction_type: TransactionType | null;
  district: string;
  unit_type: string;
  budget_min: number;
  budget_max: number;
  currency: Currency;
  payment_mode: PaymentMode;
  down_payment: number;
  timeline_days: number;
  notes: string;
  clarity_score: number;
  intent_tier: IntentTier;
  buyer_trust_score: number;
  financial_badge: string | null;
  status: 'open' | 'matched' | 'viewing' | 'revealed' | 'closed';
  matched_broker_ids: string;
  created_at: string;
}

interface RawBrokerRow {
  id: string;
  name: string;
  agency_name: string;
  market: Market;
  districts: string;
  license_authority: LicenseAuthority;
  license_number: string;
  license_verified: number;
  tier: BrokerTier;
  merit_score: number;
  response_sla_minutes: number;
  accuracy_rate: number;
  closed_deals: number;
  compliance_strikes: number;
  bait_strikes: number;
  suspended: number;
  created_at: string;
}

interface RawProposalJoinedRow {
  id: string;
  brief_id: string;
  broker_id: string;
  broker_name: string;
  agency_name: string;
  broker_tier: BrokerTier;
  broker_merit_score: number;
  project_name: string;
  district: string;
  unit_type: string;
  area_sqm: number;
  total_price: number;
  down_payment: number;
  installment_years: number;
  monthly_installment: number;
  maintenance_fee_pct: number;
  delivery_year: number;
  notes: string;
  ai_audit_json: string;
  status: 'submitted' | 'shortlisted' | 'rejected' | 'accepted';
  created_at: string;
}

interface RawSessionJoinedRow {
  id: string;
  brief_id: string;
  blind_buyer_id: string;
  broker_id: string;
  broker_name: string;
  agency_name: string;
  proxy_did: string;
  status: 'active' | 'burned' | 'revealed';
  ttl_expires_at: string;
  burned_at: string | null;
  burn_reason: string | null;
  burn_latency_ms: number | null;
  revealed_at: string | null;
  client_protection_cert_id: string | null;
}

interface RawMessageRow {
  id: string;
  session_id: string;
  sender_role: 'buyer' | 'broker' | 'system';
  sender_label: string;
  body: string;
  redacted: number;
  redaction_reason: string | null;
  created_at: string;
}

interface RawViewingRow {
  id: string;
  session_id: string;
  brief_id: string;
  blind_buyer_id: string;
  broker_id: string;
  project_name: string;
  scheduled_at: string;
  qr_token: string;
  checked_in_buyer: number;
  checked_in_broker: number;
  price_accuracy_confirmed: number | null;
  status: 'scheduled' | 'completed' | 'no_show';
}

interface RawReviewRow {
  id: string;
  session_id: string;
  buyer_submitted: number;
  broker_submitted: number;
  revealed: number;
  buyer_rating_json: string | null;
  broker_rating_json: string | null;
}

interface RawComplianceRow {
  id: string;
  event_type: ComplianceEventType;
  severity: 'low' | 'medium' | 'high' | 'critical';
  market: Market;
  broker_id: string | null;
  session_id: string | null;
  blind_buyer_id: string | null;
  summary: string;
  created_at: string;
}

interface RawCertRow {
  cert_id: string;
  session_id: string;
  brief_id: string;
  blind_buyer_id: string;
  broker_id: string;
  broker_name: string;
  agency_name: string;
  market: Market;
  unit_code: string;
  agreed_price: number;
  currency: Currency;
  developer_commission_pct: number;
  developer_commission_amount: number;
  veil_platform_fee_amount: number;
  broker_payout_amount: number;
  buyer_closing_perks_json: string;
  retention_years: number;
  certificate_hash: string;
  issued_at: string;
}

function defaultReferralCode(blindBuyerId: string): string {
  const suffix = blindBuyerId.replace(/^BUY-/i, '').toUpperCase();
  return `IZN-${suffix}`;
}

function mapBuyer(row: RawBuyerRow): BuyerProfile {
  return {
    blindBuyerId: row.blind_buyer_id,
    market: row.market,
    intentTier: row.intent_tier,
    trustScore: row.trust_score,
    showUpRate: row.show_up_rate,
    holdStatus: row.hold_status,
    holdAmountDisplay: row.hold_amount_display,
    financialBadge: row.financial_badge,
    quietHours: {
      start: row.quiet_hours_start,
      end: row.quiet_hours_end,
    },
    ghostMode: Boolean(row.ghost_mode),
    authMode: row.auth_mode === 'ghost_key' ? 'ghost_key' : 'vault_phone',
    pausedHunt: Boolean(row.paused_hunt),
    referralCode: row.referral_code || defaultReferralCode(row.blind_buyer_id),
    referredByCode: row.referred_by_code ?? null,
    referralBonusCredit: row.referral_bonus_credit ?? null,
    createdAt: row.created_at,
  };
}

function mapBrief(row: RawBriefRow): DemandBrief {
  return {
    id: row.id,
    blindBuyerId: row.blind_buyer_id,
    market: row.market,
    transactionType:
      row.transaction_type === 'rent' || row.transaction_type === 'commercial'
        ? row.transaction_type
        : 'buy',
    district: row.district,
    unitType: row.unit_type,
    budgetMin: row.budget_min,
    budgetMax: row.budget_max,
    currency: row.currency,
    paymentMode: row.payment_mode,
    downPayment: row.down_payment,
    timelineDays: row.timeline_days,
    notes: row.notes,
    clarityScore: row.clarity_score,
    intentTier: row.intent_tier,
    buyerTrustScore: row.buyer_trust_score,
    financialBadge: row.financial_badge,
    status: row.status,
    matchedBrokerIds: JSON.parse(row.matched_broker_ids) as string[],
    createdAt: row.created_at,
  };
}

function mapBroker(row: RawBrokerRow): Broker {
  return {
    id: row.id,
    name: row.name,
    agencyName: row.agency_name,
    market: row.market,
    districts: JSON.parse(row.districts) as string[],
    licenseAuthority: row.license_authority,
    licenseNumber: row.license_number,
    licenseVerified: Boolean(row.license_verified),
    tier: row.tier,
    meritScore: row.merit_score,
    responseSlaMinutes: row.response_sla_minutes,
    accuracyRate: row.accuracy_rate,
    closedDeals: row.closed_deals,
    complianceStrikes: row.compliance_strikes,
    suspended: Boolean(row.suspended),
  };
}

function mapProposal(row: RawProposalJoinedRow): Proposal {
  return {
    id: row.id,
    briefId: row.brief_id,
    brokerId: row.broker_id,
    brokerName: row.broker_name,
    agencyName: row.agency_name,
    brokerTier: row.broker_tier,
    brokerMeritScore: row.broker_merit_score,
    projectName: row.project_name,
    district: row.district,
    unitType: row.unit_type,
    areaSqm: row.area_sqm,
    totalPrice: row.total_price,
    downPayment: row.down_payment,
    installmentYears: row.installment_years,
    monthlyInstallment: row.monthly_installment,
    maintenanceFeePct: row.maintenance_fee_pct,
    deliveryYear: row.delivery_year,
    notes: row.notes,
    aiAudit: JSON.parse(row.ai_audit_json) as ProposalAuditResult,
    status: row.status,
    createdAt: row.created_at,
  };
}

function mapMessage(row: RawMessageRow): ChatMessage {
  return {
    id: row.id,
    sessionId: row.session_id,
    senderRole: row.sender_role,
    senderLabel: row.sender_label,
    body: row.body,
    redacted: Boolean(row.redacted),
    redactionReason: row.redaction_reason,
    createdAt: row.created_at,
  };
}

function mapViewing(row: RawViewingRow): Viewing {
  return {
    id: row.id,
    sessionId: row.session_id,
    briefId: row.brief_id,
    blindBuyerId: row.blind_buyer_id,
    brokerId: row.broker_id,
    projectName: row.project_name,
    scheduledAt: row.scheduled_at,
    qrToken: row.qr_token,
    checkedInBuyer: Boolean(row.checked_in_buyer),
    checkedInBroker: Boolean(row.checked_in_broker),
    priceAccuracyConfirmed:
      row.price_accuracy_confirmed === null ? null : Boolean(row.price_accuracy_confirmed),
    status: row.status,
  };
}

function mapReview(row: RawReviewRow): DoubleBlindReview {
  return evaluateDoubleBlindReview({
    id: row.id,
    sessionId: row.session_id,
    buyerSubmitted: Boolean(row.buyer_submitted),
    brokerSubmitted: Boolean(row.broker_submitted),
    buyerRating: row.buyer_rating_json
      ? (JSON.parse(row.buyer_rating_json) as BuyerReviewRating)
      : undefined,
    brokerRating: row.broker_rating_json
      ? (JSON.parse(row.broker_rating_json) as BrokerReviewRating)
      : undefined,
  });
}

function mapCompliance(row: RawComplianceRow): ComplianceEvent {
  return {
    id: row.id,
    eventType: row.event_type,
    severity: row.severity,
    market: row.market,
    brokerId: row.broker_id,
    sessionId: row.session_id,
    blindBuyerId: row.blind_buyer_id,
    summary: row.summary,
    createdAt: row.created_at,
  };
}

function mapCert(row: RawCertRow): ClientProtectionCertificate {
  return {
    certId: row.cert_id,
    sessionId: row.session_id,
    briefId: row.brief_id,
    blindBuyerId: row.blind_buyer_id,
    brokerId: row.broker_id,
    brokerName: row.broker_name,
    agencyName: row.agency_name,
    market: row.market,
    unitCode: row.unit_code,
    agreedPrice: row.agreed_price,
    currency: row.currency,
    developerCommissionPct: row.developer_commission_pct,
    developerCommissionAmount: row.developer_commission_amount,
    veilPlatformFeeAmount: row.veil_platform_fee_amount,
    brokerPayoutAmount: row.broker_payout_amount,
    buyerClosingPerks: JSON.parse(row.buyer_closing_perks_json) as string[],
    kycStoredInVaultOnly: true,
    retentionYears: row.retention_years,
    certificateHash: row.certificate_hash,
    issuedAt: row.issued_at,
  };
}

export function createCoreDb(dbPath: string) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    -- ZERO-PII BUYERS TABLE: Strictly NO phone, real name, email, or National ID columns!
    CREATE TABLE IF NOT EXISTS buyers (
      blind_buyer_id TEXT PRIMARY KEY,
      market TEXT NOT NULL CHECK (market IN ('cairo', 'dubai', 'riyadh')),
      intent_tier TEXT NOT NULL CHECK (intent_tier IN ('explorer', 'silver', 'gold')),
      trust_score INTEGER NOT NULL,
      show_up_rate INTEGER NOT NULL,
      hold_status TEXT NOT NULL CHECK (hold_status IN ('none', 'pre_authorized', 'released', 'forfeited')),
      hold_amount_display TEXT,
      financial_badge TEXT,
      quiet_hours_start TEXT NOT NULL,
      quiet_hours_end TEXT NOT NULL,
      ghost_mode INTEGER NOT NULL DEFAULT 1,
      auth_mode TEXT NOT NULL DEFAULT 'vault_phone' CHECK (auth_mode IN ('ghost_key', 'vault_phone')),
      paused_hunt INTEGER NOT NULL DEFAULT 0,
      referral_code TEXT,
      referred_by_code TEXT,
      referral_bonus_credit TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS demand_briefs (
      id TEXT PRIMARY KEY,
      blind_buyer_id TEXT NOT NULL,
      market TEXT NOT NULL CHECK (market IN ('cairo', 'dubai', 'riyadh')),
      transaction_type TEXT NOT NULL DEFAULT 'buy' CHECK (transaction_type IN ('buy', 'rent', 'commercial')),
      district TEXT NOT NULL,
      unit_type TEXT NOT NULL,
      budget_min REAL NOT NULL,
      budget_max REAL NOT NULL,
      currency TEXT NOT NULL CHECK (currency IN ('EGP', 'AED', 'SAR')),
      payment_mode TEXT NOT NULL CHECK (payment_mode IN ('cash', 'installments', 'mortgage')),
      down_payment REAL NOT NULL,
      timeline_days INTEGER NOT NULL,
      notes TEXT NOT NULL,
      clarity_score INTEGER NOT NULL,
      intent_tier TEXT NOT NULL CHECK (intent_tier IN ('explorer', 'silver', 'gold')),
      buyer_trust_score INTEGER NOT NULL,
      financial_badge TEXT,
      status TEXT NOT NULL CHECK (status IN ('open', 'matched', 'viewing', 'revealed', 'closed')),
      matched_broker_ids TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (blind_buyer_id) REFERENCES buyers(blind_buyer_id)
    );

    CREATE TABLE IF NOT EXISTS brokers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      agency_name TEXT NOT NULL,
      market TEXT NOT NULL CHECK (market IN ('cairo', 'dubai', 'riyadh')),
      districts TEXT NOT NULL,
      license_authority TEXT NOT NULL CHECK (license_authority IN ('GOEIC', 'DLD_RERA', 'REGA_FAL')),
      license_number TEXT NOT NULL,
      license_verified INTEGER NOT NULL DEFAULT 1,
      tier TEXT NOT NULL CHECK (tier IN ('standard', 'pro', 'elite')),
      merit_score INTEGER NOT NULL,
      response_sla_minutes INTEGER NOT NULL,
      accuracy_rate INTEGER NOT NULL,
      closed_deals INTEGER NOT NULL DEFAULT 0,
      compliance_strikes INTEGER NOT NULL DEFAULT 0,
      bait_strikes INTEGER NOT NULL DEFAULT 0,
      suspended INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS proposals (
      id TEXT PRIMARY KEY,
      brief_id TEXT NOT NULL,
      broker_id TEXT NOT NULL,
      project_name TEXT NOT NULL,
      district TEXT NOT NULL,
      unit_type TEXT NOT NULL,
      area_sqm REAL NOT NULL,
      total_price REAL NOT NULL,
      down_payment REAL NOT NULL,
      installment_years INTEGER NOT NULL,
      monthly_installment REAL NOT NULL,
      maintenance_fee_pct REAL NOT NULL,
      delivery_year INTEGER NOT NULL,
      notes TEXT NOT NULL,
      ai_audit_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('submitted', 'shortlisted', 'rejected', 'accepted')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (brief_id) REFERENCES demand_briefs(id),
      FOREIGN KEY (broker_id) REFERENCES brokers(id)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      brief_id TEXT NOT NULL,
      blind_buyer_id TEXT NOT NULL,
      broker_id TEXT NOT NULL,
      proxy_did TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('active', 'burned', 'revealed')),
      ttl_expires_at TEXT NOT NULL,
      burned_at TEXT,
      burn_reason TEXT,
      burn_latency_ms REAL,
      revealed_at TEXT,
      client_protection_cert_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (brief_id) REFERENCES demand_briefs(id),
      FOREIGN KEY (blind_buyer_id) REFERENCES buyers(blind_buyer_id),
      FOREIGN KEY (broker_id) REFERENCES brokers(id)
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      sender_role TEXT NOT NULL CHECK (sender_role IN ('buyer', 'broker', 'system')),
      sender_label TEXT NOT NULL,
      body TEXT NOT NULL,
      redacted INTEGER NOT NULL DEFAULT 0,
      redaction_reason TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES sessions(id)
    );

    CREATE TABLE IF NOT EXISTS viewings (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      brief_id TEXT NOT NULL,
      blind_buyer_id TEXT NOT NULL,
      broker_id TEXT NOT NULL,
      project_name TEXT NOT NULL,
      scheduled_at TEXT NOT NULL,
      qr_token TEXT NOT NULL,
      checked_in_buyer INTEGER NOT NULL DEFAULT 0,
      checked_in_broker INTEGER NOT NULL DEFAULT 0,
      price_accuracy_confirmed INTEGER,
      status TEXT NOT NULL CHECK (status IN ('scheduled', 'completed', 'no_show')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES sessions(id)
    );

    CREATE TABLE IF NOT EXISTS double_blind_reviews (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL UNIQUE,
      buyer_submitted INTEGER NOT NULL DEFAULT 0,
      broker_submitted INTEGER NOT NULL DEFAULT 0,
      revealed INTEGER NOT NULL DEFAULT 0,
      buyer_rating_json TEXT,
      broker_rating_json TEXT,
      created_at TEXT NOT NULL,
      revealed_at TEXT,
      FOREIGN KEY (session_id) REFERENCES sessions(id)
    );

    CREATE TABLE IF NOT EXISTS compliance_events (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
      market TEXT NOT NULL CHECK (market IN ('cairo', 'dubai', 'riyadh')),
      broker_id TEXT,
      session_id TEXT,
      blind_buyer_id TEXT,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS client_protection_certs (
      cert_id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      brief_id TEXT NOT NULL,
      blind_buyer_id TEXT NOT NULL,
      broker_id TEXT NOT NULL,
      broker_name TEXT NOT NULL,
      agency_name TEXT NOT NULL,
      market TEXT NOT NULL CHECK (market IN ('cairo', 'dubai', 'riyadh')),
      unit_code TEXT NOT NULL,
      agreed_price REAL NOT NULL,
      currency TEXT NOT NULL CHECK (currency IN ('EGP', 'AED', 'SAR')),
      developer_commission_pct REAL NOT NULL,
      developer_commission_amount REAL NOT NULL,
      veil_platform_fee_amount REAL NOT NULL,
      broker_payout_amount REAL NOT NULL,
      buyer_closing_perks_json TEXT NOT NULL,
      retention_years INTEGER NOT NULL DEFAULT 5,
      certificate_hash TEXT NOT NULL,
      issued_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      key TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      status TEXT NOT NULL,
      response_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS broker_subscriptions (
      broker_id TEXT PRIMARY KEY,
      plan_key TEXT NOT NULL CHECK (plan_key IN ('standard', 'pro_compliance', 'elite_desk')),
      plan_label TEXT NOT NULL,
      monthly_fee REAL NOT NULL,
      currency TEXT NOT NULL CHECK (currency IN ('EGP', 'AED', 'SAR')),
      masked_minutes_included INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (broker_id) REFERENCES brokers(id)
    );

    CREATE TABLE IF NOT EXISTS commission_advances (
      id TEXT PRIMARY KEY,
      cert_id TEXT NOT NULL UNIQUE,
      broker_id TEXT NOT NULL,
      market TEXT NOT NULL CHECK (market IN ('cairo', 'dubai', 'riyadh')),
      currency TEXT NOT NULL CHECK (currency IN ('EGP', 'AED', 'SAR')),
      gross_broker_payout REAL NOT NULL,
      advance_pct REAL NOT NULL,
      advance_amount REAL NOT NULL,
      factoring_fee_amount REAL NOT NULL,
      net_disbursement_amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'approved_48h',
      requested_at TEXT NOT NULL,
      FOREIGN KEY (broker_id) REFERENCES brokers(id)
    );

    CREATE TABLE IF NOT EXISTS developer_inventory (
      id TEXT PRIMARY KEY,
      developer_name TEXT NOT NULL,
      project_name TEXT NOT NULL,
      market TEXT NOT NULL CHECK (market IN ('cairo', 'dubai', 'riyadh')),
      district TEXT NOT NULL,
      unit_type TEXT NOT NULL,
      area_sqm REAL NOT NULL,
      official_price REAL NOT NULL,
      currency TEXT NOT NULL CHECK (currency IN ('EGP', 'AED', 'SAR')),
      min_down_payment_pct REAL NOT NULL,
      max_installment_years INTEGER NOT NULL,
      delivery_year INTEGER NOT NULL,
      units_available INTEGER NOT NULL,
      verified_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mortgage_preapprovals (
      id TEXT PRIMARY KEY,
      blind_buyer_id TEXT NOT NULL,
      market TEXT NOT NULL CHECK (market IN ('cairo', 'dubai', 'riyadh')),
      currency TEXT NOT NULL CHECK (currency IN ('EGP', 'AED', 'SAR')),
      bank_code TEXT NOT NULL,
      bank_name TEXT NOT NULL,
      product_name TEXT NOT NULL,
      max_approved_budget REAL NOT NULL,
      monthly_payment_estimate REAL NOT NULL,
      rate_apr_pct REAL NOT NULL,
      tenor_years INTEGER NOT NULL,
      origination_commission_estimate REAL NOT NULL,
      badge_label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      issued_at TEXT NOT NULL,
      FOREIGN KEY (blind_buyer_id) REFERENCES buyers(blind_buyer_id)
    );

    CREATE TABLE IF NOT EXISTS escrow_eoi_reservations (
      id TEXT PRIMARY KEY,
      cert_id TEXT NOT NULL UNIQUE,
      session_id TEXT NOT NULL UNIQUE,
      blind_buyer_id TEXT NOT NULL,
      broker_id TEXT NOT NULL,
      market TEXT NOT NULL CHECK (market IN ('cairo', 'dubai', 'riyadh')),
      currency TEXT NOT NULL CHECK (currency IN ('EGP', 'AED', 'SAR')),
      unit_code TEXT NOT NULL,
      reservation_amount REAL NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('escrow_locked', 'legal_audit_active', 'developer_allocated')),
      legal_audit_requested INTEGER NOT NULL DEFAULT 0,
      snagging_voucher_code TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES sessions(id)
    );

    CREATE TABLE IF NOT EXISTS dispute_cases (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      market TEXT NOT NULL CHECK (market IN ('cairo', 'dubai', 'riyadh')),
      opened_by_role TEXT NOT NULL CHECK (opened_by_role IN ('buyer', 'broker')),
      blind_buyer_id TEXT NOT NULL,
      broker_id TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('bait_pricing', 'off_platform_poaching', 'viewing_no_show', 'commission_dispute')),
      summary TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('open', 'resolved_buyer_favor', 'resolved_broker_favor', 'penalty_applied')),
      resolution_note TEXT,
      created_at TEXT NOT NULL,
      resolved_at TEXT,
      FOREIGN KEY (session_id) REFERENCES sessions(id)
    );
  `);

  const existingBriefCols = new Set(
    (db.prepare('PRAGMA table_info(demand_briefs)').all() as Array<{ name: string }>).map(
      (c) => c.name
    )
  );
  if (!existingBriefCols.has('transaction_type')) {
    db.exec("ALTER TABLE demand_briefs ADD COLUMN transaction_type TEXT NOT NULL DEFAULT 'buy'");
  }

  // Non-destructive backward-compatible column migration for pre-existing local SQLite files
  const existingBuyerCols = new Set(
    (db.prepare('PRAGMA table_info(buyers)').all() as Array<{ name: string }>).map((c) => c.name)
  );
  if (!existingBuyerCols.has('auth_mode')) {
    db.exec("ALTER TABLE buyers ADD COLUMN auth_mode TEXT NOT NULL DEFAULT 'vault_phone'");
  }
  if (!existingBuyerCols.has('paused_hunt')) {
    db.exec('ALTER TABLE buyers ADD COLUMN paused_hunt INTEGER NOT NULL DEFAULT 0');
  }
  if (!existingBuyerCols.has('referral_code')) {
    db.exec('ALTER TABLE buyers ADD COLUMN referral_code TEXT');
  }
  if (!existingBuyerCols.has('referred_by_code')) {
    db.exec('ALTER TABLE buyers ADD COLUMN referred_by_code TEXT');
  }
  if (!existingBuyerCols.has('referral_bonus_credit')) {
    db.exec('ALTER TABLE buyers ADD COLUMN referral_bonus_credit TEXT');
  }

  function generateUniqueBlindBuyerId(): string {
    for (let i = 0; i < 30; i++) {
      const code = crypto.randomInt(1000, 9999);
      const id = `BUY-${code}`;
      const exists = db
        .prepare('SELECT 1 AS found FROM buyers WHERE blind_buyer_id = ? LIMIT 1')
        .get(id) as { found: number } | undefined;
      if (!exists) return id;
    }
    return `BUY-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }

  function createBuyer(buyer: BuyerProfile): BuyerProfile {
    const authMode: BuyerAuthMode = buyer.authMode === 'ghost_key' ? 'ghost_key' : 'vault_phone';
    const pausedHunt = Boolean(buyer.pausedHunt);
    const referralCode = buyer.referralCode || defaultReferralCode(buyer.blindBuyerId);
    const referredByCode = buyer.referredByCode ?? null;
    const referralBonusCredit = buyer.referralBonusCredit ?? null;

    db.prepare(`
      INSERT INTO buyers (
        blind_buyer_id, market, intent_tier, trust_score, show_up_rate,
        hold_status, hold_amount_display, financial_badge,
        quiet_hours_start, quiet_hours_end, ghost_mode,
        auth_mode, paused_hunt, referral_code, referred_by_code, referral_bonus_credit,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      buyer.blindBuyerId,
      buyer.market,
      buyer.intentTier,
      buyer.trustScore,
      buyer.showUpRate,
      buyer.holdStatus,
      buyer.holdAmountDisplay,
      buyer.financialBadge,
      buyer.quietHours.start,
      buyer.quietHours.end,
      buyer.ghostMode ? 1 : 0,
      authMode,
      pausedHunt ? 1 : 0,
      referralCode,
      referredByCode,
      referralBonusCredit,
      buyer.createdAt
    );
    return {
      ...buyer,
      authMode,
      pausedHunt,
      referralCode,
      referredByCode,
      referralBonusCredit,
    };
  }

  function findBuyerByReferralCode(code: string): BuyerProfile | null {
    const normalized = code.trim().toUpperCase();
    const row = db
      .prepare('SELECT * FROM buyers WHERE UPPER(referral_code) = ? LIMIT 1')
      .get(normalized) as RawBuyerRow | undefined;
    if (row) return mapBuyer(row);
    // Fallback for seeded codes matching BUY-XXXX -> IZN-XXXX
    if (normalized.startsWith('IZN-')) {
      const candidateId = `BUY-${normalized.slice(4)}`;
      return getBuyer(candidateId);
    }
    return null;
  }

  function countReferralsByCode(code: string): number {
    const normalized = code.trim().toUpperCase();
    return Number(
      (
        db
          .prepare('SELECT COUNT(*) AS cnt FROM buyers WHERE UPPER(referred_by_code) = ?')
          .get(normalized) as { cnt: number }
      ).cnt
    );
  }

  function getBuyer(blindBuyerId: string): BuyerProfile | null {
    const row = db
      .prepare('SELECT * FROM buyers WHERE blind_buyer_id = ? LIMIT 1')
      .get(blindBuyerId) as RawBuyerRow | undefined;
    return row ? mapBuyer(row) : null;
  }

  function listBuyers(limit = 50): BuyerProfile[] {
    const rows = db
      .prepare('SELECT * FROM buyers ORDER BY created_at DESC LIMIT ?')
      .all(limit) as unknown as RawBuyerRow[];
    return rows.map(mapBuyer);
  }

  function updateBuyer(
    blindBuyerId: string,
    patch: {
      intentTier?: IntentTier;
      trustScore?: number;
      showUpRate?: number;
      holdStatus?: BuyerProfile['holdStatus'];
      holdAmountDisplay?: string | null;
      financialBadge?: string | null;
      quietHours?: { start: string; end: string };
      ghostMode?: boolean;
      authMode?: BuyerAuthMode;
      pausedHunt?: boolean;
      referredByCode?: string | null;
      referralBonusCredit?: string | null;
    }
  ): BuyerProfile | null {
    const existing = getBuyer(blindBuyerId);
    if (!existing) return null;

    const updated: BuyerProfile = {
      ...existing,
      intentTier: patch.intentTier ?? existing.intentTier,
      trustScore:
        typeof patch.trustScore === 'number'
          ? Math.max(0, Math.min(100, Math.round(patch.trustScore)))
          : existing.trustScore,
      showUpRate:
        typeof patch.showUpRate === 'number'
          ? Math.max(0, Math.min(100, Math.round(patch.showUpRate)))
          : existing.showUpRate,
      holdStatus: patch.holdStatus ?? existing.holdStatus,
      holdAmountDisplay:
        patch.holdAmountDisplay !== undefined
          ? patch.holdAmountDisplay
          : existing.holdAmountDisplay,
      financialBadge:
        patch.financialBadge !== undefined ? patch.financialBadge : existing.financialBadge,
      quietHours: patch.quietHours ?? existing.quietHours,
      ghostMode: patch.ghostMode !== undefined ? patch.ghostMode : existing.ghostMode,
      authMode: patch.authMode ?? existing.authMode ?? 'vault_phone',
      pausedHunt: patch.pausedHunt !== undefined ? patch.pausedHunt : Boolean(existing.pausedHunt),
      referredByCode:
        patch.referredByCode !== undefined ? patch.referredByCode : (existing.referredByCode ?? null),
      referralBonusCredit:
        patch.referralBonusCredit !== undefined
          ? patch.referralBonusCredit
          : (existing.referralBonusCredit ?? null),
    };

    db.prepare(`
      UPDATE buyers
      SET intent_tier = ?, trust_score = ?, show_up_rate = ?,
          hold_status = ?, hold_amount_display = ?, financial_badge = ?,
          quiet_hours_start = ?, quiet_hours_end = ?, ghost_mode = ?,
          auth_mode = ?, paused_hunt = ?, referred_by_code = ?, referral_bonus_credit = ?
      WHERE blind_buyer_id = ?
    `).run(
      updated.intentTier,
      updated.trustScore,
      updated.showUpRate,
      updated.holdStatus,
      updated.holdAmountDisplay,
      updated.financialBadge,
      updated.quietHours.start,
      updated.quietHours.end,
      updated.ghostMode ? 1 : 0,
      updated.authMode ?? 'vault_phone',
      updated.pausedHunt ? 1 : 0,
      updated.referredByCode ?? null,
      updated.referralBonusCredit ?? null,
      blindBuyerId
    );

    // Sync denormalized intent tier, trust score & badge on buyer's open/matched briefs
    db.prepare(`
      UPDATE demand_briefs
      SET intent_tier = ?, buyer_trust_score = ?, financial_badge = ?
      WHERE blind_buyer_id = ? AND status IN ('open', 'matched', 'viewing')
    `).run(updated.intentTier, updated.trustScore, updated.financialBadge, blindBuyerId);

    return updated;
  }

  function createBrief(brief: DemandBrief): DemandBrief {
    const transactionType: TransactionType =
      brief.transactionType === 'rent' || brief.transactionType === 'commercial'
        ? brief.transactionType
        : 'buy';
    db.prepare(`
      INSERT INTO demand_briefs (
        id, blind_buyer_id, market, transaction_type, district, unit_type,
        budget_min, budget_max, currency, payment_mode, down_payment,
        timeline_days, notes, clarity_score, intent_tier, buyer_trust_score,
        financial_badge, status, matched_broker_ids, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      brief.id,
      brief.blindBuyerId,
      brief.market,
      transactionType,
      brief.district,
      brief.unitType,
      brief.budgetMin,
      brief.budgetMax,
      brief.currency,
      brief.paymentMode,
      brief.downPayment,
      brief.timelineDays,
      brief.notes,
      brief.clarityScore,
      brief.intentTier,
      brief.buyerTrustScore,
      brief.financialBadge,
      brief.status,
      JSON.stringify(brief.matchedBrokerIds),
      brief.createdAt
    );
    return { ...brief, transactionType };
  }

  function getBrief(briefId: string): DemandBrief | null {
    const row = db
      .prepare('SELECT * FROM demand_briefs WHERE id = ? LIMIT 1')
      .get(briefId) as RawBriefRow | undefined;
    return row ? mapBrief(row) : null;
  }

  function listBriefsByBuyer(blindBuyerId: string): DemandBrief[] {
    const rows = db
      .prepare('SELECT * FROM demand_briefs WHERE blind_buyer_id = ? ORDER BY created_at DESC')
      .all(blindBuyerId) as unknown as RawBriefRow[];
    return rows.map(mapBrief);
  }

  function listBriefsByMarket(market: Market): DemandBrief[] {
    const rows = db
      .prepare('SELECT * FROM demand_briefs WHERE market = ? ORDER BY created_at DESC')
      .all(market) as unknown as RawBriefRow[];
    return rows.map(mapBrief);
  }

  function updateBriefStatus(briefId: string, status: DemandBrief['status']): void {
    db.prepare('UPDATE demand_briefs SET status = ? WHERE id = ?').run(status, briefId);
  }

  function createBroker(broker: Broker & { baitStrikes?: number; createdAt?: string }): Broker {
    db.prepare(`
      INSERT INTO brokers (
        id, name, agency_name, market, districts,
        license_authority, license_number, license_verified,
        tier, merit_score, response_sla_minutes, accuracy_rate,
        closed_deals, compliance_strikes, bait_strikes, suspended, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      broker.id,
      broker.name,
      broker.agencyName,
      broker.market,
      JSON.stringify(broker.districts),
      broker.licenseAuthority,
      broker.licenseNumber,
      broker.licenseVerified ? 1 : 0,
      broker.tier,
      broker.meritScore,
      broker.responseSlaMinutes,
      broker.accuracyRate,
      broker.closedDeals,
      broker.complianceStrikes,
      broker.baitStrikes ?? 0,
      broker.suspended ? 1 : 0,
      broker.createdAt ?? new Date().toISOString()
    );
    return getBroker(broker.id)!;
  }

  function getBroker(brokerId: string): Broker | null {
    const row = db
      .prepare('SELECT * FROM brokers WHERE id = ? LIMIT 1')
      .get(brokerId) as RawBrokerRow | undefined;
    return row ? mapBroker(row) : null;
  }

  function listBrokers(market?: Market | 'all'): Broker[] {
    if (market && market !== 'all') {
      const rows = db
        .prepare('SELECT * FROM brokers WHERE market = ? ORDER BY merit_score DESC, closed_deals DESC')
        .all(market) as unknown as RawBrokerRow[];
      return rows.map(mapBroker);
    }
    const rows = db
      .prepare('SELECT * FROM brokers ORDER BY merit_score DESC, closed_deals DESC')
      .all() as unknown as RawBrokerRow[];
    return rows.map(mapBroker);
  }

  function applyBrokerComplianceStrike(
    brokerId: string,
    meritPenalty = 8
  ): { broker: Broker | null; autoSuspended: boolean } {
    const row = db
      .prepare('SELECT * FROM brokers WHERE id = ? LIMIT 1')
      .get(brokerId) as RawBrokerRow | undefined;
    if (!row) return { broker: null, autoSuspended: false };

    const newStrikes = row.compliance_strikes + 1;
    const newMerit = Math.max(0, row.merit_score - meritPenalty);
    const shouldSuspend = row.suspended === 1 || newStrikes >= 5;
    const newlySuspended = row.suspended === 0 && shouldSuspend;

    db.prepare(`
      UPDATE brokers
      SET compliance_strikes = ?, merit_score = ?, suspended = ?
      WHERE id = ?
    `).run(newStrikes, newMerit, shouldSuspend ? 1 : 0, brokerId);

    return { broker: getBroker(brokerId), autoSuspended: newlySuspended };
  }

  function applyBrokerBaitStrike(brokerId: string): {
    broker: Broker | null;
    baitStrikes: number;
    autoSuspended: boolean;
  } {
    const row = db
      .prepare('SELECT * FROM brokers WHERE id = ? LIMIT 1')
      .get(brokerId) as RawBrokerRow | undefined;
    if (!row) return { broker: null, baitStrikes: 0, autoSuspended: false };

    const newBaitStrikes = row.bait_strikes + 1;
    const newComplianceStrikes = row.compliance_strikes + 1;
    const newAccuracy = Math.max(0, row.accuracy_rate - 15);
    const newMerit = Math.max(0, row.merit_score - 12);
    const shouldSuspend = row.suspended === 1 || newBaitStrikes >= 3;
    const newlySuspended = row.suspended === 0 && shouldSuspend;

    db.prepare(`
      UPDATE brokers
      SET bait_strikes = ?, compliance_strikes = ?, accuracy_rate = ?, merit_score = ?, suspended = ?
      WHERE id = ?
    `).run(
      newBaitStrikes,
      newComplianceStrikes,
      newAccuracy,
      newMerit,
      shouldSuspend ? 1 : 0,
      brokerId
    );

    return {
      broker: getBroker(brokerId),
      baitStrikes: newBaitStrikes,
      autoSuspended: newlySuspended,
    };
  }

  function adjustBrokerStats(
    brokerId: string,
    deltas: { meritDelta?: number; accuracyDelta?: number; closedDealsDelta?: number }
  ): Broker | null {
    const row = db
      .prepare('SELECT * FROM brokers WHERE id = ? LIMIT 1')
      .get(brokerId) as RawBrokerRow | undefined;
    if (!row) return null;

    const newMerit = Math.max(0, Math.min(100, row.merit_score + (deltas.meritDelta ?? 0)));
    const newAccuracy = Math.max(0, Math.min(100, row.accuracy_rate + (deltas.accuracyDelta ?? 0)));
    const newClosed = Math.max(0, row.closed_deals + (deltas.closedDealsDelta ?? 0));

    db.prepare(`
      UPDATE brokers
      SET merit_score = ?, accuracy_rate = ?, closed_deals = ?
      WHERE id = ?
    `).run(newMerit, newAccuracy, newClosed, brokerId);

    return getBroker(brokerId);
  }

  function setBrokerSuspended(brokerId: string, suspended: boolean): Broker | null {
    const existing = getBroker(brokerId);
    if (!existing) return null;
    db.prepare('UPDATE brokers SET suspended = ? WHERE id = ?').run(suspended ? 1 : 0, brokerId);
    return getBroker(brokerId);
  }

  function createProposal(params: {
    id: string;
    briefId: string;
    brokerId: string;
    projectName: string;
    district: string;
    unitType: string;
    areaSqm: number;
    totalPrice: number;
    downPayment: number;
    installmentYears: number;
    monthlyInstallment: number;
    maintenanceFeePct: number;
    deliveryYear: number;
    notes: string;
    aiAudit: ProposalAuditResult;
    status?: Proposal['status'];
    createdAt?: string;
  }): Proposal {
    const createdAt = params.createdAt ?? new Date().toISOString();
    db.prepare(`
      INSERT INTO proposals (
        id, brief_id, broker_id, project_name, district, unit_type,
        area_sqm, total_price, down_payment, installment_years,
        monthly_installment, maintenance_fee_pct, delivery_year,
        notes, ai_audit_json, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      params.id,
      params.briefId,
      params.brokerId,
      params.projectName,
      params.district,
      params.unitType,
      params.areaSqm,
      params.totalPrice,
      params.downPayment,
      params.installmentYears,
      params.monthlyInstallment,
      params.maintenanceFeePct,
      params.deliveryYear,
      params.notes,
      JSON.stringify(params.aiAudit),
      params.status ?? 'submitted',
      createdAt
    );

    const row = db
      .prepare(`
        SELECT p.*, b.name AS broker_name, b.agency_name, b.tier AS broker_tier, b.merit_score AS broker_merit_score
        FROM proposals p
        JOIN brokers b ON b.id = p.broker_id
        WHERE p.id = ?
        LIMIT 1
      `)
      .get(params.id) as unknown as RawProposalJoinedRow;
    return mapProposal(row);
  }

  function listProposalsByBrief(briefId: string): Proposal[] {
    const rows = db
      .prepare(`
        SELECT p.*, b.name AS broker_name, b.agency_name, b.tier AS broker_tier, b.merit_score AS broker_merit_score
        FROM proposals p
        JOIN brokers b ON b.id = p.broker_id
        WHERE p.brief_id = ?
        ORDER BY p.created_at DESC
      `)
      .all(briefId) as unknown as RawProposalJoinedRow[];
    return rows.map(mapProposal);
  }

  function listProposalsByBroker(brokerId: string): Proposal[] {
    const rows = db
      .prepare(`
        SELECT p.*, b.name AS broker_name, b.agency_name, b.tier AS broker_tier, b.merit_score AS broker_merit_score
        FROM proposals p
        JOIN brokers b ON b.id = p.broker_id
        WHERE p.broker_id = ?
        ORDER BY p.created_at DESC
      `)
      .all(brokerId) as unknown as RawProposalJoinedRow[];
    return rows.map(mapProposal);
  }

  function getProposal(proposalId: string): Proposal | null {
    const row = db
      .prepare(`
        SELECT p.*, b.name AS broker_name, b.agency_name, b.tier AS broker_tier, b.merit_score AS broker_merit_score
        FROM proposals p
        JOIN brokers b ON b.id = p.broker_id
        WHERE p.id = ?
        LIMIT 1
      `)
      .get(proposalId) as RawProposalJoinedRow | undefined;
    return row ? mapProposal(row) : null;
  }

  function updateProposalStatus(
    proposalId: string,
    status: Proposal['status']
  ): Proposal | null {
    const result = db
      .prepare('UPDATE proposals SET status = ? WHERE id = ?')
      .run(status, proposalId);
    if (Number(result.changes) === 0) return null;
    return getProposal(proposalId);
  }

  function listChatMessages(sessionId: string): ChatMessage[] {
    const rows = db
      .prepare('SELECT * FROM chat_messages WHERE session_id = ? ORDER BY created_at ASC, rowid ASC')
      .all(sessionId) as unknown as RawMessageRow[];
    return rows.map(mapMessage);
  }

  function hydrateSession(row: RawSessionJoinedRow): MaskedSession {
    return {
      id: row.id,
      briefId: row.brief_id,
      blindBuyerId: row.blind_buyer_id,
      brokerId: row.broker_id,
      brokerName: row.broker_name,
      agencyName: row.agency_name,
      proxyDid: row.proxy_did,
      status: row.status,
      ttlExpiresAt: row.ttl_expires_at,
      burnedAt: row.burned_at,
      burnReason: row.burn_reason,
      burnLatencyMs: row.burn_latency_ms,
      revealedAt: row.revealed_at,
      clientProtectionCertId: row.client_protection_cert_id,
      messages: listChatMessages(row.id),
    };
  }

  function createSession(params: {
    id: string;
    briefId: string;
    blindBuyerId: string;
    brokerId: string;
    proxyDid: string;
    ttlExpiresAt: string;
    createdAt?: string;
  }): MaskedSession {
    const createdAt = params.createdAt ?? new Date().toISOString();
    db.prepare(`
      INSERT INTO sessions (
        id, brief_id, blind_buyer_id, broker_id, proxy_did,
        status, ttl_expires_at, created_at
      ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)
    `).run(
      params.id,
      params.briefId,
      params.blindBuyerId,
      params.brokerId,
      params.proxyDid,
      params.ttlExpiresAt,
      createdAt
    );
    return getSession(params.id)!;
  }

  function getSession(sessionId: string): MaskedSession | null {
    const row = db
      .prepare(`
        SELECT s.*, b.name AS broker_name, b.agency_name
        FROM sessions s
        JOIN brokers b ON b.id = s.broker_id
        WHERE s.id = ?
        LIMIT 1
      `)
      .get(sessionId) as RawSessionJoinedRow | undefined;
    return row ? hydrateSession(row) : null;
  }

  function findOpenSession(briefId: string, brokerId: string): MaskedSession | null {
    const row = db
      .prepare(`
        SELECT s.*, b.name AS broker_name, b.agency_name
        FROM sessions s
        JOIN brokers b ON b.id = s.broker_id
        WHERE s.brief_id = ? AND s.broker_id = ? AND s.status IN ('active', 'revealed')
        LIMIT 1
      `)
      .get(briefId, brokerId) as RawSessionJoinedRow | undefined;
    return row ? hydrateSession(row) : null;
  }

  function listSessionsByBuyer(blindBuyerId: string): MaskedSession[] {
    const rows = db
      .prepare(`
        SELECT s.*, b.name AS broker_name, b.agency_name
        FROM sessions s
        JOIN brokers b ON b.id = s.broker_id
        WHERE s.blind_buyer_id = ?
        ORDER BY s.created_at DESC
      `)
      .all(blindBuyerId) as unknown as RawSessionJoinedRow[];
    return rows.map(hydrateSession);
  }

  function listSessionsByBroker(brokerId: string): MaskedSession[] {
    const rows = db
      .prepare(`
        SELECT s.*, b.name AS broker_name, b.agency_name
        FROM sessions s
        JOIN brokers b ON b.id = s.broker_id
        WHERE s.broker_id = ?
        ORDER BY s.created_at DESC
      `)
      .all(brokerId) as unknown as RawSessionJoinedRow[];
    return rows.map(hydrateSession);
  }

  function markSessionBurned(
    sessionId: string,
    reason: string,
    burnLatencyMs: number
  ): MaskedSession | null {
    const burnedAt = new Date().toISOString();
    db.prepare(`
      UPDATE sessions
      SET status = 'burned', burned_at = ?, burn_reason = ?, burn_latency_ms = ?
      WHERE id = ?
    `).run(burnedAt, reason, burnLatencyMs, sessionId);
    return getSession(sessionId);
  }

  function markSessionRevealed(sessionId: string, certId: string): MaskedSession | null {
    const revealedAt = new Date().toISOString();
    db.prepare(`
      UPDATE sessions
      SET status = 'revealed', revealed_at = ?, client_protection_cert_id = ?
      WHERE id = ?
    `).run(revealedAt, certId, sessionId);
    return getSession(sessionId);
  }

  function addChatMessage(msg: Omit<ChatMessage, 'id' | 'createdAt'> & { id?: string; createdAt?: string }): ChatMessage {
    const id = msg.id ?? `MSG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const createdAt = msg.createdAt ?? new Date().toISOString();
    db.prepare(`
      INSERT INTO chat_messages (
        id, session_id, sender_role, sender_label, body,
        redacted, redaction_reason, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      msg.sessionId,
      msg.senderRole,
      msg.senderLabel,
      msg.body,
      msg.redacted ? 1 : 0,
      msg.redactionReason,
      createdAt
    );
    return {
      id,
      sessionId: msg.sessionId,
      senderRole: msg.senderRole,
      senderLabel: msg.senderLabel,
      body: msg.body,
      redacted: msg.redacted,
      redactionReason: msg.redactionReason,
      createdAt,
    };
  }

  function createViewing(viewing: Viewing): Viewing {
    db.prepare(`
      INSERT INTO viewings (
        id, session_id, brief_id, blind_buyer_id, broker_id,
        project_name, scheduled_at, qr_token,
        checked_in_buyer, checked_in_broker, price_accuracy_confirmed,
        status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      viewing.id,
      viewing.sessionId,
      viewing.briefId,
      viewing.blindBuyerId,
      viewing.brokerId,
      viewing.projectName,
      viewing.scheduledAt,
      viewing.qrToken,
      viewing.checkedInBuyer ? 1 : 0,
      viewing.checkedInBroker ? 1 : 0,
      viewing.priceAccuracyConfirmed === null ? null : viewing.priceAccuracyConfirmed ? 1 : 0,
      viewing.status,
      new Date().toISOString()
    );
    return viewing;
  }

  function getViewing(viewingId: string): Viewing | null {
    const row = db
      .prepare('SELECT * FROM viewings WHERE id = ? LIMIT 1')
      .get(viewingId) as RawViewingRow | undefined;
    return row ? mapViewing(row) : null;
  }

  function getLatestViewingForSession(sessionId: string): Viewing | null {
    const row = db
      .prepare('SELECT * FROM viewings WHERE session_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(sessionId) as RawViewingRow | undefined;
    return row ? mapViewing(row) : null;
  }

  function listViewingsByBuyer(blindBuyerId: string): Viewing[] {
    const rows = db
      .prepare('SELECT * FROM viewings WHERE blind_buyer_id = ? ORDER BY created_at DESC')
      .all(blindBuyerId) as unknown as RawViewingRow[];
    return rows.map(mapViewing);
  }

  function updateViewingCheckin(params: {
    viewingId: string;
    checkedInBuyer: boolean;
    checkedInBroker: boolean;
    priceAccuracyConfirmed: boolean | null;
    status: Viewing['status'];
  }): Viewing | null {
    db.prepare(`
      UPDATE viewings
      SET checked_in_buyer = ?, checked_in_broker = ?, price_accuracy_confirmed = ?, status = ?
      WHERE id = ?
    `).run(
      params.checkedInBuyer ? 1 : 0,
      params.checkedInBroker ? 1 : 0,
      params.priceAccuracyConfirmed === null ? null : params.priceAccuracyConfirmed ? 1 : 0,
      params.status,
      params.viewingId
    );
    return getViewing(params.viewingId);
  }

  function getReviewBySession(sessionId: string): DoubleBlindReview | null {
    const row = db
      .prepare('SELECT * FROM double_blind_reviews WHERE session_id = ? LIMIT 1')
      .get(sessionId) as RawReviewRow | undefined;
    return row ? mapReview(row) : null;
  }

  function upsertDoubleBlindReview(params: {
    sessionId: string;
    role: 'buyer' | 'broker';
    buyerRating?: BuyerReviewRating;
    brokerRating?: BrokerReviewRating;
  }): { review: DoubleBlindReview; justRevealed: boolean } {
    const existing = db
      .prepare('SELECT * FROM double_blind_reviews WHERE session_id = ? LIMIT 1')
      .get(params.sessionId) as RawReviewRow | undefined;

    const now = new Date().toISOString();

    if (!existing) {
      const id = `REV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const buyerSub = params.role === 'buyer' ? 1 : 0;
      const brokerSub = params.role === 'broker' ? 1 : 0;
      db.prepare(`
        INSERT INTO double_blind_reviews (
          id, session_id, buyer_submitted, broker_submitted, revealed,
          buyer_rating_json, broker_rating_json, created_at, revealed_at
        ) VALUES (?, ?, ?, ?, 0, ?, ?, ?, NULL)
      `).run(
        id,
        params.sessionId,
        buyerSub,
        brokerSub,
        params.buyerRating ? JSON.stringify(params.buyerRating) : null,
        params.brokerRating ? JSON.stringify(params.brokerRating) : null,
        now
      );
      return { review: getReviewBySession(params.sessionId)!, justRevealed: false };
    }

    const nextBuyerSubmitted = params.role === 'buyer' ? 1 : existing.buyer_submitted;
    const nextBrokerSubmitted = params.role === 'broker' ? 1 : existing.broker_submitted;
    const nextBuyerJson =
      params.role === 'buyer' && params.buyerRating
        ? JSON.stringify(params.buyerRating)
        : existing.buyer_rating_json;
    const nextBrokerJson =
      params.role === 'broker' && params.brokerRating
        ? JSON.stringify(params.brokerRating)
        : existing.broker_rating_json;

    const nextRevealed = nextBuyerSubmitted === 1 && nextBrokerSubmitted === 1 ? 1 : 0;
    const justRevealed = existing.revealed === 0 && nextRevealed === 1;

    db.prepare(`
      UPDATE double_blind_reviews
      SET buyer_submitted = ?, broker_submitted = ?, revealed = ?,
          buyer_rating_json = ?, broker_rating_json = ?,
          revealed_at = COALESCE(revealed_at, ?)
      WHERE session_id = ?
    `).run(
      nextBuyerSubmitted,
      nextBrokerSubmitted,
      nextRevealed,
      nextBuyerJson,
      nextBrokerJson,
      nextRevealed === 1 ? now : null,
      params.sessionId
    );

    return { review: getReviewBySession(params.sessionId)!, justRevealed };
  }

  function logComplianceEvent(event: Omit<ComplianceEvent, 'id' | 'createdAt'> & { id?: string; createdAt?: string }): ComplianceEvent {
    const id = event.id ?? `CMP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const createdAt = event.createdAt ?? new Date().toISOString();
    db.prepare(`
      INSERT INTO compliance_events (
        id, event_type, severity, market, broker_id, session_id, blind_buyer_id, summary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      event.eventType,
      event.severity,
      event.market,
      event.brokerId,
      event.sessionId,
      event.blindBuyerId,
      event.summary,
      createdAt
    );
    return {
      id,
      eventType: event.eventType,
      severity: event.severity,
      market: event.market,
      brokerId: event.brokerId,
      sessionId: event.sessionId,
      blindBuyerId: event.blindBuyerId,
      summary: event.summary,
      createdAt,
    };
  }

  function listComplianceEvents(limit = 50): ComplianceEvent[] {
    const rows = db
      .prepare('SELECT * FROM compliance_events ORDER BY created_at DESC LIMIT ?')
      .all(limit) as unknown as RawComplianceRow[];
    return rows.map(mapCompliance);
  }

  function createCertificate(cert: ClientProtectionCertificate): ClientProtectionCertificate {
    db.prepare(`
      INSERT INTO client_protection_certs (
        cert_id, session_id, brief_id, blind_buyer_id, broker_id,
        broker_name, agency_name, market, unit_code, agreed_price, currency,
        developer_commission_pct, developer_commission_amount,
        veil_platform_fee_amount, broker_payout_amount,
        buyer_closing_perks_json, retention_years, certificate_hash, issued_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      cert.certId,
      cert.sessionId,
      cert.briefId,
      cert.blindBuyerId,
      cert.brokerId,
      cert.brokerName,
      cert.agencyName,
      cert.market,
      cert.unitCode,
      cert.agreedPrice,
      cert.currency,
      cert.developerCommissionPct,
      cert.developerCommissionAmount,
      cert.veilPlatformFeeAmount,
      cert.brokerPayoutAmount,
      JSON.stringify(cert.buyerClosingPerks),
      cert.retentionYears,
      cert.certificateHash,
      cert.issuedAt
    );
    return cert;
  }

  function listCertificates(limit = 30): ClientProtectionCertificate[] {
    const rows = db
      .prepare('SELECT * FROM client_protection_certs ORDER BY issued_at DESC LIMIT ?')
      .all(limit) as unknown as RawCertRow[];
    return rows.map(mapCert);
  }

  function getPublicStats(market: Market | 'all') {
    const marketFilter = market === 'all' ? '' : ' AND market = ?';
    const args = market === 'all' ? [] : [market];

    const spamCallsBlocked = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM compliance_events WHERE event_type IN ('spam_call_blocked', 'quiet_hours_blocked')${marketFilter}`
          )
          .get(...args) as { cnt: number }
      ).cnt
    );

    const bridgesBurned = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM compliance_events WHERE event_type = 'bridge_burned'${marketFilter}`
          )
          .get(...args) as { cnt: number }
      ).cnt
    );

    const baitFlagsCaught = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM compliance_events WHERE event_type IN ('bait_price_flag', 'bait_viewing_strike')${marketFilter}`
          )
          .get(...args) as { cnt: number }
      ).cnt
    );

    const brokers = listBrokers(market).filter((b) => !b.suspended && b.licenseVerified);

    return {
      spamCallsBlocked,
      bridgesBurned,
      activeVerifiedBrokers: brokers.length,
      baitFlagsCaught,
      zeroPiiGuarantee: true as const,
      leaderboard: brokers.slice(0, 10),
    };
  }

  function getOpsMetricsAndCoreAudit() {
    const buyersColumnsInfo = db.prepare('PRAGMA table_info(buyers)').all() as Array<{
      name: string;
    }>;
    const buyersTableColumns = buyersColumnsInfo.map((c) => c.name);
    const piiColumnsPresent = buyersTableColumns.some((col) =>
      FORBIDDEN_PII_COLUMNS.has(col.toLowerCase())
    );

    const totalBuyers = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM buyers').get() as { cnt: number }).cnt
    );
    const goldBuyers = Number(
      (
        db.prepare("SELECT COUNT(*) AS cnt FROM buyers WHERE intent_tier = 'gold'").get() as {
          cnt: number;
        }
      ).cnt
    );
    const silverBuyers = Number(
      (
        db.prepare("SELECT COUNT(*) AS cnt FROM buyers WHERE intent_tier = 'silver'").get() as {
          cnt: number;
        }
      ).cnt
    );
    const totalBriefs = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM demand_briefs').get() as { cnt: number }).cnt
    );
    const totalBrokers = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM brokers').get() as { cnt: number }).cnt
    );
    const activeBrokers = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM brokers WHERE suspended = 0').get() as { cnt: number }).cnt
    );
    const suspendedBrokers = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM brokers WHERE suspended = 1').get() as { cnt: number }).cnt
    );
    const activeMaskedSessions = Number(
      (db.prepare("SELECT COUNT(*) AS cnt FROM sessions WHERE status = 'active'").get() as { cnt: number }).cnt
    );
    const burnedSessions = Number(
      (db.prepare("SELECT COUNT(*) AS cnt FROM sessions WHERE status = 'burned'").get() as { cnt: number }).cnt
    );
    const revealedDeals = Number(
      (db.prepare("SELECT COUNT(*) AS cnt FROM sessions WHERE status = 'revealed'").get() as { cnt: number }).cnt
    );
    const spamCallsBlocked = Number(
      (
        db
          .prepare(
            "SELECT COUNT(*) AS cnt FROM compliance_events WHERE event_type IN ('spam_call_blocked', 'quiet_hours_blocked')"
          )
          .get() as { cnt: number }
      ).cnt
    );
    const baitFlagsCaught = Number(
      (
        db
          .prepare(
            "SELECT COUNT(*) AS cnt FROM compliance_events WHERE event_type IN ('bait_price_flag', 'bait_viewing_strike')"
          )
          .get() as { cnt: number }
      ).cnt
    );
    const antiLeakageRedactions = Number(
      (
        db
          .prepare(
            "SELECT COUNT(*) AS cnt FROM compliance_events WHERE event_type = 'anti_leakage_redaction'"
          )
          .get() as { cnt: number }
      ).cnt
    );
    const zeroPhoneBuyers = Number(
      (
        db
          .prepare("SELECT COUNT(*) AS cnt FROM buyers WHERE auth_mode = 'ghost_key'")
          .get() as { cnt: number }
      ).cnt
    );
    const zeroPhoneAdoptionPct =
      totalBuyers > 0 ? Math.round((zeroPhoneBuyers / totalBuyers) * 100) : 0;
    const matchedBriefs = Number(
      (
        db
          .prepare("SELECT COUNT(*) AS cnt FROM demand_briefs WHERE status IN ('matched', 'viewing', 'revealed')")
          .get() as { cnt: number }
      ).cnt
    );
    const briefToMatchRatePct =
      totalBriefs > 0 ? Math.round((matchedBriefs / totalBriefs) * 100) : 100;
    const totalViewings = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM viewings').get() as { cnt: number }).cnt
    );
    const completedViewings = Number(
      (
        db
          .prepare("SELECT COUNT(*) AS cnt FROM viewings WHERE status = 'completed'")
          .get() as { cnt: number }
      ).cnt
    );
    const viewingCompletionRatePct =
      totalViewings > 0 ? Math.round((completedViewings / totalViewings) * 100) : 100;
    const brokerSaasMrrEgp = Number(
      (
        db
          .prepare("SELECT COALESCE(SUM(monthly_fee), 0) AS total FROM broker_subscriptions WHERE currency = 'EGP'")
          .get() as { total: number }
      ).total
    );
    const brokerSaasMrrAed = Number(
      (
        db
          .prepare("SELECT COALESCE(SUM(monthly_fee), 0) AS total FROM broker_subscriptions WHERE currency = 'AED'")
          .get() as { total: number }
      ).total
    );
    const protectedPipelineEgp = Number(
      (
        db
          .prepare("SELECT COALESCE(SUM(veil_platform_fee_amount), 0) AS total FROM client_protection_certs WHERE currency = 'EGP'")
          .get() as { total: number }
      ).total
    );
    const protectedPipelineAed = Number(
      (
        db
          .prepare("SELECT COALESCE(SUM(veil_platform_fee_amount), 0) AS total FROM client_protection_certs WHERE currency = 'AED'")
          .get() as { total: number }
      ).total
    );
    const referralsCompleted = Number(
      (
        db
          .prepare('SELECT COUNT(*) AS cnt FROM buyers WHERE referred_by_code IS NOT NULL')
          .get() as { cnt: number }
      ).cnt
    );
    const developerListingsCount = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM developer_inventory').get() as { cnt: number }).cnt
    );
    const mortgagePreApprovalsCount = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM mortgage_preapprovals').get() as { cnt: number }).cnt
    );
    const escrowEoiCount = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM escrow_eoi_reservations').get() as { cnt: number }).cnt
    );
    const openDisputesCount = Number(
      (
        db
          .prepare("SELECT COUNT(*) AS cnt FROM dispute_cases WHERE status = 'open'")
          .get() as { cnt: number }
      ).cnt
    );
    const brokerSaasMrrSar = Number(
      (
        db
          .prepare("SELECT COALESCE(SUM(monthly_fee), 0) AS total FROM broker_subscriptions WHERE currency = 'SAR'")
          .get() as { total: number }
      ).total
    );
    const riyadhBrokersCount = Number(
      (
        db
          .prepare("SELECT COUNT(*) AS cnt FROM brokers WHERE market = 'riyadh'")
          .get() as { cnt: number }
      ).cnt
    );

    return {
      metrics: {
        totalBuyers,
        goldBuyers,
        silverBuyers,
        zeroPhoneBuyers,
        zeroPhoneAdoptionPct,
        totalBriefs,
        briefToMatchRatePct,
        viewingCompletionRatePct,
        totalBrokers,
        activeBrokers,
        suspendedBrokers,
        riyadhBrokersCount,
        activeMaskedSessions,
        burnedSessions,
        revealedDeals,
        spamCallsBlocked,
        baitFlagsCaught,
        antiLeakageRedactions,
        brokerSaasMrrEgp,
        brokerSaasMrrAed,
        brokerSaasMrrSar,
        protectedPipelineEgp,
        protectedPipelineAed,
        referralsCompleted,
        developerListingsCount,
        mortgagePreApprovalsCount,
        escrowEoiCount,
        openDisputesCount,
      },
      coreDbSample: {
        dbFile: path.basename(dbPath),
        piiColumnsPresent,
        buyersTableColumns,
        sampleBuyers: listBuyers(8),
      },
    };
  }

  function getBrokerSubscription(brokerId: string): BrokerSubscription | null {
    const row = db
      .prepare('SELECT * FROM broker_subscriptions WHERE broker_id = ? LIMIT 1')
      .get(brokerId) as
      | {
          broker_id: string;
          plan_key: BrokerPlanKey;
          plan_label: string;
          monthly_fee: number;
          currency: Currency;
          masked_minutes_included: number;
          status: 'active';
          updated_at: string;
        }
      | undefined;
    if (!row) return null;
    return {
      brokerId: row.broker_id,
      planKey: row.plan_key,
      planLabel: row.plan_label,
      monthlyFee: row.monthly_fee,
      currency: row.currency,
      maskedMinutesIncluded: row.masked_minutes_included,
      status: row.status,
      updatedAt: row.updated_at,
    };
  }

  function upsertBrokerSubscription(sub: BrokerSubscription): BrokerSubscription {
    db.prepare(`
      INSERT OR REPLACE INTO broker_subscriptions (
        broker_id, plan_key, plan_label, monthly_fee, currency,
        masked_minutes_included, status, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      sub.brokerId,
      sub.planKey,
      sub.planLabel,
      sub.monthlyFee,
      sub.currency,
      sub.maskedMinutesIncluded,
      sub.status,
      sub.updatedAt
    );
    return sub;
  }

  function listCertificatesByBroker(brokerId: string): ClientProtectionCertificate[] {
    const rows = db
      .prepare('SELECT * FROM client_protection_certs WHERE broker_id = ? ORDER BY issued_at DESC')
      .all(brokerId) as unknown as RawCertRow[];
    return rows.map(mapCert);
  }

  function listCommissionAdvancesByBroker(brokerId: string): CommissionAdvance[] {
    const rows = db
      .prepare('SELECT * FROM commission_advances WHERE broker_id = ? ORDER BY requested_at DESC')
      .all(brokerId) as Array<{
      id: string;
      cert_id: string;
      broker_id: string;
      market: Market;
      currency: Currency;
      gross_broker_payout: number;
      advance_pct: number;
      advance_amount: number;
      factoring_fee_amount: number;
      net_disbursement_amount: number;
      status: 'approved_48h';
      requested_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      certId: r.cert_id,
      brokerId: r.broker_id,
      market: r.market,
      currency: r.currency,
      grossBrokerPayout: r.gross_broker_payout,
      advancePct: r.advance_pct,
      advanceAmount: r.advance_amount,
      factoringFeeAmount: r.factoring_fee_amount,
      netDisbursementAmount: r.net_disbursement_amount,
      status: r.status,
      requestedAt: r.requested_at,
    }));
  }

  function createCommissionAdvance(adv: CommissionAdvance): CommissionAdvance {
    db.prepare(`
      INSERT INTO commission_advances (
        id, cert_id, broker_id, market, currency, gross_broker_payout,
        advance_pct, advance_amount, factoring_fee_amount, net_disbursement_amount,
        status, requested_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      adv.id,
      adv.certId,
      adv.brokerId,
      adv.market,
      adv.currency,
      adv.grossBrokerPayout,
      adv.advancePct,
      adv.advanceAmount,
      adv.factoringFeeAmount,
      adv.netDisbursementAmount,
      adv.status,
      adv.requestedAt
    );
    return adv;
  }

  function listDeveloperInventory(market: Market | 'all' = 'all'): DeveloperInventoryItem[] {
    const rows = (
      market === 'all'
        ? db.prepare('SELECT * FROM developer_inventory ORDER BY verified_at DESC').all()
        : db
            .prepare('SELECT * FROM developer_inventory WHERE market = ? ORDER BY verified_at DESC')
            .all(market)
    ) as Array<{
      id: string;
      developer_name: string;
      project_name: string;
      market: Market;
      district: string;
      unit_type: string;
      area_sqm: number;
      official_price: number;
      currency: Currency;
      min_down_payment_pct: number;
      max_installment_years: number;
      delivery_year: number;
      units_available: number;
      verified_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      developerName: r.developer_name,
      projectName: r.project_name,
      market: r.market,
      district: r.district,
      unitType: r.unit_type,
      areaSqm: r.area_sqm,
      officialPrice: r.official_price,
      currency: r.currency,
      minDownPaymentPct: r.min_down_payment_pct,
      maxInstallmentYears: r.max_installment_years,
      deliveryYear: r.delivery_year,
      unitsAvailable: r.units_available,
      verifiedAt: r.verified_at,
    }));
  }

  function createDeveloperInventoryItem(item: DeveloperInventoryItem): DeveloperInventoryItem {
    db.prepare(`
      INSERT INTO developer_inventory (
        id, developer_name, project_name, market, district, unit_type,
        area_sqm, official_price, currency, min_down_payment_pct,
        max_installment_years, delivery_year, units_available, verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      item.id,
      item.developerName,
      item.projectName,
      item.market,
      item.district,
      item.unitType,
      item.areaSqm,
      item.officialPrice,
      item.currency,
      item.minDownPaymentPct,
      item.maxInstallmentYears,
      item.deliveryYear,
      item.unitsAvailable,
      item.verifiedAt
    );
    return item;
  }

  function getDeveloperDemandHeatmap(market: Market | 'all' = 'all'): DemandHeatmapCluster[] {
    // STRICTLY ZERO-PII AGGREGATION: Joins ONLY non-PII brief & auth_mode metadata, never exposes buyer IDs
    const rows = (
      market === 'all'
        ? db
            .prepare(`
              SELECT d.market, d.district, d.unit_type, d.currency, d.budget_min, d.budget_max,
                     d.payment_mode, d.timeline_days, d.clarity_score, d.intent_tier, b.auth_mode
              FROM demand_briefs d
              JOIN buyers b ON b.blind_buyer_id = d.blind_buyer_id
            `)
            .all()
        : db
            .prepare(`
              SELECT d.market, d.district, d.unit_type, d.currency, d.budget_min, d.budget_max,
                     d.payment_mode, d.timeline_days, d.clarity_score, d.intent_tier, b.auth_mode
              FROM demand_briefs d
              JOIN buyers b ON b.blind_buyer_id = d.blind_buyer_id
              WHERE d.market = ?
            `)
            .all(market)
    ) as Array<{
      market: Market;
      district: string;
      unit_type: string;
      currency: Currency;
      budget_min: number;
      budget_max: number;
      payment_mode: PaymentMode;
      timeline_days: number;
      clarity_score: number;
      intent_tier: IntentTier;
      auth_mode: BuyerAuthMode | null;
    }>;

    const grouped = new Map<
      string,
      {
        market: Market;
        district: string;
        unitType: string;
        currency: Currency;
        rows: typeof rows;
      }
    >();

    for (const r of rows) {
      const key = `${r.market}|${r.district.toLowerCase()}|${r.unit_type.toLowerCase()}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.rows.push(r);
      } else {
        grouped.set(key, {
          market: r.market,
          district: r.district,
          unitType: r.unit_type,
          currency: r.currency,
          rows: [r],
        });
      }
    }

    const clusters: DemandHeatmapCluster[] = [];
    for (const bucket of grouped.values()) {
      const count = bucket.rows.length;
      const goldCount = bucket.rows.filter((r) => r.intent_tier === 'gold').length;
      const silverCount = bucket.rows.filter((r) => r.intent_tier === 'silver').length;
      const explorerCount = bucket.rows.filter((r) => r.intent_tier === 'explorer').length;
      const avgBudgetMin = Math.round(
        bucket.rows.reduce((sum, r) => sum + r.budget_min, 0) / count
      );
      const avgBudgetMax = Math.round(
        bucket.rows.reduce((sum, r) => sum + r.budget_max, 0) / count
      );
      const totalBuyingPower = Math.round(
        bucket.rows.reduce((sum, r) => sum + (r.budget_min + r.budget_max) / 2, 0)
      );
      const avgTimelineDays = Math.round(
        bucket.rows.reduce((sum, r) => sum + r.timeline_days, 0) / count
      );
      const avgClarityScore = Math.round(
        bucket.rows.reduce((sum, r) => sum + r.clarity_score, 0) / count
      );
      const zeroPhoneCount = bucket.rows.filter((r) => r.auth_mode === 'ghost_key').length;
      const zeroPhoneSharePct = Math.round((zeroPhoneCount / count) * 100);

      const modeCounts: Record<PaymentMode, number> = {
        cash: 0,
        installments: 0,
        mortgage: 0,
      };
      for (const r of bucket.rows) {
        modeCounts[r.payment_mode] += 1;
      }
      const dominantPaymentMode = (
        Object.entries(modeCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'installments'
      ) as PaymentMode;

      clusters.push({
        market: bucket.market,
        district: bucket.district,
        unitType: bucket.unitType,
        currency: bucket.currency,
        activeBriefsCount: count,
        goldCount,
        silverCount,
        explorerCount,
        avgBudgetMin,
        avgBudgetMax,
        totalBuyingPower,
        dominantPaymentMode,
        avgTimelineDays,
        avgClarityScore,
        zeroPhoneSharePct,
      });
    }

    return clusters.sort((a, b) => b.totalBuyingPower - a.totalBuyingPower);
  }

  // Phase 3: Embedded Blind Mortgage Pre-Approvals
  function createMortgagePreApproval(record: MortgagePreApproval): MortgagePreApproval {
    db.prepare(`
      INSERT INTO mortgage_preapprovals (
        id, blind_buyer_id, market, currency, bank_code, bank_name, product_name,
        max_approved_budget, monthly_payment_estimate, rate_apr_pct, tenor_years,
        origination_commission_estimate, badge_label, status, issued_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      record.id,
      record.blindBuyerId,
      record.market,
      record.currency,
      record.bankCode,
      record.bankName,
      record.productName,
      record.maxApprovedBudget,
      record.monthlyPaymentEstimate,
      record.rateAprPct,
      record.tenorYears,
      record.originationCommissionEstimate,
      record.badgeLabel,
      record.status,
      record.issuedAt
    );
    return record;
  }

  function listMortgagePreApprovalsByBuyer(blindBuyerId: string): MortgagePreApproval[] {
    const rows = db
      .prepare('SELECT * FROM mortgage_preapprovals WHERE blind_buyer_id = ? ORDER BY issued_at DESC')
      .all(blindBuyerId) as Array<{
      id: string;
      blind_buyer_id: string;
      market: Market;
      currency: Currency;
      bank_code: string;
      bank_name: string;
      product_name: string;
      max_approved_budget: number;
      monthly_payment_estimate: number;
      rate_apr_pct: number;
      tenor_years: number;
      origination_commission_estimate: number;
      badge_label: string;
      status: 'active';
      issued_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      blindBuyerId: r.blind_buyer_id,
      market: r.market,
      currency: r.currency,
      bankCode: r.bank_code,
      bankName: r.bank_name,
      productName: r.product_name,
      maxApprovedBudget: r.max_approved_budget,
      monthlyPaymentEstimate: r.monthly_payment_estimate,
      rateAprPct: r.rate_apr_pct,
      tenorYears: r.tenor_years,
      originationCommissionEstimate: r.origination_commission_estimate,
      badgeLabel: r.badge_label,
      status: r.status,
      issuedAt: r.issued_at,
    }));
  }

  // Phase 3: Protected Escrow / EOI Reservation & Closing Perks Rail
  function mapEscrowEoi(r: {
    id: string;
    cert_id: string;
    session_id: string;
    blind_buyer_id: string;
    broker_id: string;
    market: Market;
    currency: Currency;
    unit_code: string;
    reservation_amount: number;
    status: EscrowEoiReservation['status'];
    legal_audit_requested: number;
    snagging_voucher_code: string;
    created_at: string;
    updated_at: string;
  }): EscrowEoiReservation {
    return {
      id: r.id,
      certId: r.cert_id,
      sessionId: r.session_id,
      blindBuyerId: r.blind_buyer_id,
      brokerId: r.broker_id,
      market: r.market,
      currency: r.currency,
      unitCode: r.unit_code,
      reservationAmount: r.reservation_amount,
      status: r.status,
      legalAuditRequested: Boolean(r.legal_audit_requested),
      snaggingVoucherCode: r.snagging_voucher_code,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function createEscrowEoi(record: EscrowEoiReservation): EscrowEoiReservation {
    db.prepare(`
      INSERT INTO escrow_eoi_reservations (
        id, cert_id, session_id, blind_buyer_id, broker_id, market, currency,
        unit_code, reservation_amount, status, legal_audit_requested,
        snagging_voucher_code, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      record.id,
      record.certId,
      record.sessionId,
      record.blindBuyerId,
      record.brokerId,
      record.market,
      record.currency,
      record.unitCode,
      record.reservationAmount,
      record.status,
      record.legalAuditRequested ? 1 : 0,
      record.snaggingVoucherCode,
      record.createdAt,
      record.updatedAt
    );
    return record;
  }

  function getEscrowEoiBySession(sessionId: string): EscrowEoiReservation | null {
    const row = db
      .prepare('SELECT * FROM escrow_eoi_reservations WHERE session_id = ? LIMIT 1')
      .get(sessionId) as Parameters<typeof mapEscrowEoi>[0] | undefined;
    return row ? mapEscrowEoi(row) : null;
  }

  function updateEscrowEoi(
    sessionId: string,
    patch: { status?: EscrowEoiReservation['status']; legalAuditRequested?: boolean }
  ): EscrowEoiReservation | null {
    const existing = getEscrowEoiBySession(sessionId);
    if (!existing) return null;
    const nextStatus = patch.status ?? existing.status;
    const nextLegal =
      patch.legalAuditRequested !== undefined
        ? patch.legalAuditRequested
        : existing.legalAuditRequested;
    const updatedAt = new Date().toISOString();
    db.prepare(`
      UPDATE escrow_eoi_reservations
      SET status = ?, legal_audit_requested = ?, updated_at = ?
      WHERE session_id = ?
    `).run(nextStatus, nextLegal ? 1 : 0, updatedAt, sessionId);
    return {
      ...existing,
      status: nextStatus,
      legalAuditRequested: nextLegal,
      updatedAt,
    };
  }

  // Phase 3: Dispute Resolution & Arbitration Desk
  function mapDispute(r: {
    id: string;
    session_id: string;
    market: Market;
    opened_by_role: 'buyer' | 'broker';
    blind_buyer_id: string;
    broker_id: string;
    category: DisputeCategory;
    summary: string;
    status: DisputeStatus;
    resolution_note: string | null;
    created_at: string;
    resolved_at: string | null;
  }): DisputeCase {
    return {
      id: r.id,
      sessionId: r.session_id,
      market: r.market,
      openedByRole: r.opened_by_role,
      blindBuyerId: r.blind_buyer_id,
      brokerId: r.broker_id,
      category: r.category,
      summary: r.summary,
      status: r.status,
      resolutionNote: r.resolution_note,
      createdAt: r.created_at,
      resolvedAt: r.resolved_at,
    };
  }

  function createDisputeCase(dispute: DisputeCase): DisputeCase {
    db.prepare(`
      INSERT INTO dispute_cases (
        id, session_id, market, opened_by_role, blind_buyer_id, broker_id,
        category, summary, status, resolution_note, created_at, resolved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      dispute.id,
      dispute.sessionId,
      dispute.market,
      dispute.openedByRole,
      dispute.blindBuyerId,
      dispute.brokerId,
      dispute.category,
      dispute.summary,
      dispute.status,
      dispute.resolutionNote,
      dispute.createdAt,
      dispute.resolvedAt
    );
    return dispute;
  }

  function listDisputeCases(limit = 40): DisputeCase[] {
    const rows = db
      .prepare('SELECT * FROM dispute_cases ORDER BY created_at DESC LIMIT ?')
      .all(limit) as Array<Parameters<typeof mapDispute>[0]>;
    return rows.map(mapDispute);
  }

  function listDisputeCasesBySession(sessionId: string): DisputeCase[] {
    const rows = db
      .prepare('SELECT * FROM dispute_cases WHERE session_id = ? ORDER BY created_at DESC')
      .all(sessionId) as Array<Parameters<typeof mapDispute>[0]>;
    return rows.map(mapDispute);
  }

  function resolveDisputeCase(
    disputeId: string,
    status: Exclude<DisputeStatus, 'open'>,
    resolutionNote: string
  ): DisputeCase | null {
    const resolvedAt = new Date().toISOString();
    const res = db
      .prepare(`
        UPDATE dispute_cases
        SET status = ?, resolution_note = ?, resolved_at = ?
        WHERE id = ?
      `)
      .run(status, resolutionNote.trim(), resolvedAt, disputeId);
    if (Number(res.changes) === 0) return null;
    const row = db
      .prepare('SELECT * FROM dispute_cases WHERE id = ? LIMIT 1')
      .get(disputeId) as Parameters<typeof mapDispute>[0] | undefined;
    return row ? mapDispute(row) : null;
  }

  // Phase 3: GoAML / FRA / SAFIU Statutory Screening Queue (Zero Plaintext PII)
  function listAmlScreeningQueue(limit = 25): AmlScreeningRecord[] {
    const certs = listCertificates(limit);
    return certs.map((c) => ({
      certId: c.certId,
      sessionId: c.sessionId,
      blindBuyerId: c.blindBuyerId,
      market: c.market,
      agreedPrice: c.agreedPrice,
      currency: c.currency,
      pepStatus: 'cleared',
      sanctionsStatus: 'cleared',
      regulatorFiling:
        c.market === 'dubai'
          ? 'UAE GoAML DNFBP'
          : c.market === 'riyadh'
            ? 'KSA SAFIU / REGA'
            : 'Egypt FRA / EMLCU',
      retentionYears: c.retentionYears,
      screenedAt: c.issuedAt,
    }));
  }

  // Phase 3: Brokerage Agency Compliance & Fine-Risk Radar
  function getAgencyComplianceSummary(brokerId: string): AgencyComplianceSummary | null {
    const broker = getBroker(brokerId);
    if (!broker) return null;
    const marketBrokers = listBrokers(broker.market);
    const agencyPeers = marketBrokers.filter(
      (b) => b.agencyName.toLowerCase() === broker.agencyName.toLowerCase()
    );
    const peers = agencyPeers.length > 0 ? agencyPeers : [broker];
    const activeAdvisorsCount = peers.filter((b) => !b.suspended).length;
    const avgMeritScore = Math.round(
      peers.reduce((s, b) => s + b.meritScore, 0) / peers.length
    );
    const avgAccuracyRate = Math.round(
      peers.reduce((s, b) => s + b.accuracyRate, 0) / peers.length
    );
    const avgResponseSlaMinutes = Math.round(
      peers.reduce((s, b) => s + b.responseSlaMinutes, 0) / peers.length
    );
    const totalAgencyStrikes = peers.reduce((s, b) => s + b.complianceStrikes, 0);
    const totalClosedDeals = peers.reduce((s, b) => s + b.closedDeals, 0);
    const fineRiskGrade =
      totalAgencyStrikes >= 3 || peers.some((b) => b.suspended)
        ? 'CRITICAL'
        : totalAgencyStrikes >= 1
          ? 'ELEVATED'
          : 'LOW';

    return {
      agencyName: broker.agencyName,
      market: broker.market,
      regulatorName:
        broker.market === 'dubai'
          ? 'UAE Cabinet Res. 56/57 & DLD RERA'
          : broker.market === 'riyadh'
            ? 'KSA CST Anti-Spam & REGA FAL'
            : 'Egypt NTRA & Law 21/2022 GOEIC',
      activeAdvisorsCount,
      avgMeritScore,
      avgAccuracyRate,
      avgResponseSlaMinutes,
      totalAgencyStrikes,
      fineRiskGrade,
      totalClosedDeals,
    };
  }

  function getIdempotencyKey(key: string): {
    key: string;
    source: string;
    status: string;
    responseJson: string;
    createdAt: string;
  } | null {
    const row = db
      .prepare(
        'SELECT key, source, status, response_json, created_at FROM idempotency_keys WHERE key = ? LIMIT 1'
      )
      .get(key) as
      | {
          key: string;
          source: string;
          status: string;
          response_json: string;
          created_at: string;
        }
      | undefined;
    if (!row) return null;
    return {
      key: row.key,
      source: row.source,
      status: row.status,
      responseJson: row.response_json,
      createdAt: row.created_at,
    };
  }

  function tryClaimIdempotencyKey(params: {
    key: string;
    source: string;
    status: string;
    responseJson: string;
  }): boolean {
    const result = db
      .prepare(`
        INSERT OR IGNORE INTO idempotency_keys (key, source, status, response_json, created_at)
        VALUES (?, ?, ?, ?, ?)
      `)
      .run(
        params.key,
        params.source,
        params.status,
        params.responseJson,
        new Date().toISOString()
      );
    return Number(result.changes) > 0;
  }

  function updateIdempotencyKey(key: string, status: string, responseJson: string): void {
    db.prepare(`
      UPDATE idempotency_keys
      SET status = ?, response_json = ?
      WHERE key = ?
    `).run(status, responseJson, key);
  }

  function deleteIdempotencyKey(key: string): void {
    db.prepare('DELETE FROM idempotency_keys WHERE key = ?').run(key);
  }

  function ping(): boolean {
    try {
      const row = db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
      return row?.ok === 1;
    } catch {
      return false;
    }
  }

  function close() {
    db.close();
  }

  return {
    dbPath,
    generateUniqueBlindBuyerId,
    createBuyer,
    getBuyer,
    findBuyerByReferralCode,
    countReferralsByCode,
    listBuyers,
    updateBuyer,
    createBrief,
    getBrief,
    listBriefsByBuyer,
    listBriefsByMarket,
    updateBriefStatus,
    createBroker,
    getBroker,
    listBrokers,
    applyBrokerComplianceStrike,
    applyBrokerBaitStrike,
    adjustBrokerStats,
    setBrokerSuspended,
    createProposal,
    getProposal,
    updateProposalStatus,
    listProposalsByBrief,
    listProposalsByBroker,
    getBrokerSubscription,
    upsertBrokerSubscription,
    listCertificatesByBroker,
    listCommissionAdvancesByBroker,
    createCommissionAdvance,
    listDeveloperInventory,
    createDeveloperInventoryItem,
    getDeveloperDemandHeatmap,
    createMortgagePreApproval,
    listMortgagePreApprovalsByBuyer,
    createEscrowEoi,
    getEscrowEoiBySession,
    updateEscrowEoi,
    createDisputeCase,
    listDisputeCases,
    listDisputeCasesBySession,
    resolveDisputeCase,
    listAmlScreeningQueue,
    getAgencyComplianceSummary,
    createSession,
    getSession,
    findOpenSession,
    listSessionsByBuyer,
    listSessionsByBroker,
    markSessionBurned,
    markSessionRevealed,
    addChatMessage,
    listChatMessages,
    createViewing,
    getViewing,
    getLatestViewingForSession,
    listViewingsByBuyer,
    updateViewingCheckin,
    getReviewBySession,
    upsertDoubleBlindReview,
    logComplianceEvent,
    listComplianceEvents,
    createCertificate,
    listCertificates,
    getIdempotencyKey,
    tryClaimIdempotencyKey,
    updateIdempotencyKey,
    deleteIdempotencyKey,
    getPublicStats,
    getOpsMetricsAndCoreAudit,
    ping,
    close,
  };
}

export type CoreDb = ReturnType<typeof createCoreDb>;
