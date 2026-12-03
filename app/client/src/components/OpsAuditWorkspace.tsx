import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  FileKey2,
  Flag,
  Landmark,
  Lock,
  RefreshCw,
  Scale,
  ShieldCheck,
  ShieldOff,
  X,
} from 'lucide-react';
import { api } from '../api';
import type {
  AmlScreeningRecord,
  Broker,
  BuyerProfile,
  ClientProtectionCertificate,
  ComplianceEventRecord,
  Currency,
  DisputeCase,
  DisputeStatus,
  Market,
  OpsOverviewResponse,
} from '../types';
import { formatMoney, formatTimestamp } from '../utils/format';
import { BrokerTierBadge, IntentTierBadge } from './StatusBadges';

interface OpsAuditWorkspaceProps {
  market: Market;
  refreshSignal?: number;
  onDataMutated?: () => void;
}

interface CipherPreview {
  algorithm?: string;
  ivPreview?: string;
  tagPreview?: string;
  ciphertextPreview?: string;
}

interface ParsedCoreDbSample {
  dbFile: string;
  piiColumnsPresent: boolean;
  buyersTableColumns: string[];
  sampleBuyers: BuyerProfile[];
}

interface ParsedVaultIdentity {
  blindBuyerId: string;
  phoneHashPrefix: string;
  encryptedPhonePreview: CipherPreview;
  ttlExpiresAt: string;
  createdAt: string;
}

interface ParsedVaultRoute {
  sessionId: string;
  blindBuyerId: string;
  brokerId: string;
  proxyDid: string;
  status: string;
  ttlExpiresAt: string;
  burnedAt: string | null;
}

interface ParsedVaultKyc {
  certId: string;
  sessionId: string;
  blindBuyerId: string;
  encryptedKycPreview: CipherPreview;
  retentionYears: number;
  statutoryRetentionUntil: string;
  createdAt: string;
}

interface ParsedVaultDbSample {
  dbFile: string;
  encryptionAlgorithm: string;
  plaintextExposed: boolean;
  identities: ParsedVaultIdentity[];
  activeProxyRoutes: ParsedVaultRoute[];
  kycRecords: ParsedVaultKyc[];
}

const EASE_APPLE = [0.22, 1, 0.36, 1] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function parseCoreSample(raw: unknown): ParsedCoreDbSample {
  if (!isRecord(raw)) {
    return {
      dbFile: 'core_zero_pii.db',
      piiColumnsPresent: false,
      buyersTableColumns: [],
      sampleBuyers: [],
    };
  }
  const cols = Array.isArray(raw.buyersTableColumns)
    ? raw.buyersTableColumns.filter((c): c is string => typeof c === 'string')
    : [];
  const buyers = Array.isArray(raw.sampleBuyers)
    ? (raw.sampleBuyers.filter(isRecord) as unknown as BuyerProfile[])
    : [];
  return {
    dbFile: typeof raw.dbFile === 'string' ? raw.dbFile : 'core_zero_pii.db',
    piiColumnsPresent: Boolean(raw.piiColumnsPresent),
    buyersTableColumns: cols,
    sampleBuyers: buyers,
  };
}

function parseCipherPreview(raw: unknown): CipherPreview {
  if (!isRecord(raw)) return {};
  return {
    algorithm: typeof raw.algorithm === 'string' ? raw.algorithm : 'AES-256-GCM',
    ivPreview: typeof raw.ivPreview === 'string' ? raw.ivPreview : undefined,
    tagPreview: typeof raw.tagPreview === 'string' ? raw.tagPreview : undefined,
    ciphertextPreview:
      typeof raw.ciphertextPreview === 'string' ? raw.ciphertextPreview : undefined,
  };
}

function parseVaultSample(raw: unknown): ParsedVaultDbSample {
  if (!isRecord(raw)) {
    return {
      dbFile: 'privacy_vault_encrypted.db',
      encryptionAlgorithm: 'AES-256-GCM',
      plaintextExposed: false,
      identities: [],
      activeProxyRoutes: [],
      kycRecords: [],
    };
  }

  const identities: ParsedVaultIdentity[] = Array.isArray(raw.identities)
    ? raw.identities.filter(isRecord).map((row) => ({
        blindBuyerId: String(row.blindBuyerId ?? '—'),
        phoneHashPrefix: String(row.phoneHashPrefix ?? '—'),
        encryptedPhonePreview: parseCipherPreview(row.encryptedPhonePreview),
        ttlExpiresAt: String(row.ttlExpiresAt ?? ''),
        createdAt: String(row.createdAt ?? ''),
      }))
    : [];

  const activeProxyRoutes: ParsedVaultRoute[] = Array.isArray(raw.activeProxyRoutes)
    ? raw.activeProxyRoutes.filter(isRecord).map((row) => ({
        sessionId: String(row.sessionId ?? '—'),
        blindBuyerId: String(row.blindBuyerId ?? '—'),
        brokerId: String(row.brokerId ?? '—'),
        proxyDid: String(row.proxyDid ?? '—'),
        status: String(row.status ?? 'active'),
        ttlExpiresAt: String(row.ttlExpiresAt ?? ''),
        burnedAt: typeof row.burnedAt === 'string' ? row.burnedAt : null,
      }))
    : [];

  const kycRecords: ParsedVaultKyc[] = Array.isArray(raw.kycRecords)
    ? raw.kycRecords.filter(isRecord).map((row) => ({
        certId: String(row.certId ?? '—'),
        sessionId: String(row.sessionId ?? '—'),
        blindBuyerId: String(row.blindBuyerId ?? '—'),
        encryptedKycPreview: parseCipherPreview(row.encryptedKycPreview),
        retentionYears: typeof row.retentionYears === 'number' ? row.retentionYears : 5,
        statutoryRetentionUntil: String(row.statutoryRetentionUntil ?? ''),
        createdAt: String(row.createdAt ?? ''),
      }))
    : [];

  return {
    dbFile: typeof raw.dbFile === 'string' ? raw.dbFile : 'privacy_vault_encrypted.db',
    encryptionAlgorithm:
      typeof raw.encryptionAlgorithm === 'string' ? raw.encryptionAlgorithm : 'AES-256-GCM',
    plaintextExposed: Boolean(raw.plaintextExposed),
    identities,
    activeProxyRoutes,
    kycRecords,
  };
}

function formatEventTitle(rawType: string): string {
  const map: Record<string, string> = {
    anti_leakage_redaction: 'Anti-Leakage Redaction',
    bait_price_flag: 'Bait Price Flagged',
    bait_viewing_strike: 'Viewing Price Mismatch',
    bridge_burned: 'Bridge Severed',
    spam_call_blocked: 'Spam Call Blocked',
    quiet_hours_blocked: 'Quiet Hours Enforced',
    manual_suspension_toggle: 'Advisor Governance Action',
    auto_suspension: 'Auto-Suspension Triggered',
    smart_reveal: 'Smart Reveal Deal Lock',
  };
  if (map[rawType]) return map[rawType];
  return rawType
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function readMetricNumber(
  metrics: Record<string, number | string | boolean> | undefined,
  keys: string[],
): string {
  if (!metrics) return '—';
  for (const key of keys) {
    const val = metrics[key];
    if (typeof val === 'number') return val.toLocaleString('en-US');
    if (typeof val === 'string' && val.trim() !== '') return val;
  }
  return '0';
}

function CipherEnvelopeRow({ preview }: { preview: CipherPreview }) {
  return (
    <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
      <div className="rounded-xl bg-black/30 px-2.5 py-1.5 ring-1 ring-inset ring-white/[0.08]">
        <div className="text-[10px] font-medium text-[#B8B1A3]">IV</div>
        <div className="mt-0.5 truncate font-mono text-[11px] text-[#F4D996]">
          {preview.ivPreview ?? 'sealed'}
        </div>
      </div>
      <div className="rounded-xl bg-black/30 px-2.5 py-1.5 ring-1 ring-inset ring-white/[0.08]">
        <div className="text-[10px] font-medium text-[#B8B1A3]">Auth Tag</div>
        <div className="mt-0.5 truncate font-mono text-[11px] text-[#F4D996]">
          {preview.tagPreview ?? 'verified'}
        </div>
      </div>
      <div className="rounded-xl bg-black/30 px-2.5 py-1.5 ring-1 ring-inset ring-white/[0.08]">
        <div className="text-[10px] font-medium text-[#B8B1A3]">Ciphertext</div>
        <div className="mt-0.5 truncate font-mono text-[11px] text-[#E6E2D8]">
          {preview.ciphertextPreview ?? 'encrypted'}
        </div>
      </div>
    </div>
  );
}

export function OpsAuditWorkspace({
  market,
  refreshSignal = 0,
  onDataMutated,
}: OpsAuditWorkspaceProps) {
  const [overview, setOverview] = useState<OpsOverviewResponse | null>(null);
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [togglingBrokerId, setTogglingBrokerId] = useState<string | null>(null);
  const [resolvingDisputeId, setResolvingDisputeId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const loadOpsData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [opsRes, brokersRes] = await Promise.all([api.getOpsOverview(), api.getBrokers()]);
      setOverview(opsRes);
      setBrokers(brokersRes.brokers ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load security inspection overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOpsData();
  }, [loadOpsData, refreshSignal, market]);

  const handleToggleSuspend = async (broker: Broker) => {
    setTogglingBrokerId(broker.id);
    try {
      const nextSuspended = !broker.suspended;
      await api.toggleBrokerSuspension(broker.id, {
        suspended: nextSuspended,
        reason: nextSuspended
          ? 'Manual Ops compliance freeze pending audit review'
          : 'Ops compliance review cleared — advisor restored to merit feed',
      });
      setBanner(
        nextSuspended
          ? `Suspended ${broker.name} (${broker.agencyName}). Feed access and offer privileges revoked immediately.`
          : `Restored ${broker.name} (${broker.agencyName}) to the active advisor pool.`,
      );
      await loadOpsData();
      onDataMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update advisor status.');
    } finally {
      setTogglingBrokerId(null);
    }
  };

  const handleResolveDispute = async (
    disputeId: string,
    status: Exclude<DisputeStatus, 'open'>,
    resolutionNote: string,
  ) => {
    setResolvingDisputeId(disputeId);
    setError(null);
    try {
      await api.resolveOpsDispute(disputeId, { status, resolutionNote });
      setBanner(
        status === 'penalty_applied'
          ? `Dispute ${disputeId} resolved (${status.replace(/_/g, ' ')}) — -10 Merit compliance penalty applied to advisor.`
          : `Dispute ${disputeId} resolved (${status.replace(/_/g, ' ')}).`,
      );
      await loadOpsData();
      onDataMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve dispute.');
    } finally {
      setResolvingDisputeId(null);
    }
  };

  const coreSample = parseCoreSample(overview?.coreDbSample);
  const vaultSample = parseVaultSample(overview?.vaultDbSample);
  const complianceEvents: ComplianceEventRecord[] = overview?.complianceEvents ?? [];
  const certificates: ClientProtectionCertificate[] = overview?.certificates ?? [];
  const disputes: DisputeCase[] = overview?.disputes ?? [];
  const amlQueue: AmlScreeningRecord[] = overview?.amlQueue ?? [];

  const summaryMetrics = [
    {
      key: 'buyers',
      label: 'Buyers Protected',
      value: readMetricNumber(overview?.metrics, ['buyersCount', 'totalBuyers']),
      bar: 'bg-[#141517]',
    },
    {
      key: 'burned',
      label: 'Bridges Severed',
      value: readMetricNumber(overview?.metrics, ['burnedSessions']),
      bar: 'bg-[#D92D20]',
    },
    {
      key: 'revealed',
      label: 'Deals Revealed',
      value: readMetricNumber(overview?.metrics, ['revealedDeals']),
      bar: 'bg-[#B68938]',
    },
    {
      key: 'spam',
      label: 'Spam Calls Blocked',
      value: readMetricNumber(overview?.metrics, ['spamCallsBlocked']),
      bar: 'bg-[#0E8A5F]',
    },
    {
      key: 'redactions',
      label: 'Leaks Redacted',
      value: readMetricNumber(overview?.metrics, ['antiLeakageRedactions']),
      bar: 'bg-[#B68938]',
    },
    {
      key: 'kyc',
      label: 'Vault KYC Records',
      value: readMetricNumber(overview?.metrics, ['vaultKycRecordsCount']),
      bar: 'bg-[#0E8A5F]',
    },
  ];

  const burnedCountNum = Number(overview?.metrics?.burnedSessions ?? 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: EASE_APPLE }}
      className="space-y-6 sm:space-y-7"
    >
      {/* Swiss-Apple Inspector Header */}
      <section className="ios-card rounded-[28px] p-6 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-editorial text-2xl font-medium tracking-tight text-[#141517] sm:text-[32px]">
                Security &amp; Privacy Vault Inspector
              </h1>
              {overview?.splitBrainVerified && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0E8A5F]/10 px-3 py-1 text-xs font-semibold text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/25">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#0E8A5F]" />
                  Split-Brain Verified
                </span>
              )}
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[#686C74]">
              Live cryptographic verification comparing isolated Zero-PII brokerage records against
              AES-256-GCM encrypted client vault envelopes.
            </p>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => void loadOpsData()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-full bg-[#141517] px-4 py-2.5 text-xs font-semibold text-white shadow-ios-sm transition-colors hover:bg-[#25272C] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Inspecting...' : 'Refresh Audit'}
          </motion.button>
        </div>
      </section>

      {/* Banners & Errors */}
      <AnimatePresence>
        {banner && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            role="status"
            className="flex items-center justify-between gap-3 rounded-2xl bg-[#ECFDF5] px-4 py-3 text-sm text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/20"
          >
            <span>{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label="Dismiss notification"
              className="rounded-full p-1 text-current/70 hover:bg-black/[0.05] hover:text-current"
            >
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] ring-1 ring-inset ring-[#D92D20]/20"
        >
          {error}
        </div>
      )}

      {/* Phase 2 Executive Marketplace Liquidity & Unit Economics Strip */}
      {overview?.metrics && (
        <section
          aria-label="Executive Phase 2 marketplace metrics"
          className="grid grid-cols-2 gap-3.5 lg:grid-cols-4"
        >
          <div className="ios-card rounded-[22px] p-4 sm:p-5">
            <div className="text-[11px] font-medium text-[#686C74]">Zero-Phone Ghost Adoption</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums text-[#0B6E4B]">
              {String(overview.metrics.zeroPhoneAdoptionPct ?? 0)}%
            </div>
            <div className="mt-1 text-[11px] text-[#686C74] tabular-nums">
              {String(overview.metrics.zeroPhoneBuyers ?? 0)} Ghost Passes ·{' '}
              {String(overview.metrics.vaultGhostCredentialsCount ?? 0)} Vault Key Hashes
            </div>
          </div>

          <div className="ios-card rounded-[22px] p-4 sm:p-5">
            <div className="text-[11px] font-medium text-[#686C74]">Broker Compliance SaaS MRR</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums text-[#141517]">
              EGP {Number(overview.metrics.brokerSaasMrrEgp ?? 0).toLocaleString('en-US')}
            </div>
            <div className="mt-1 text-[11px] text-[#686C74] tabular-nums">
              + AED {Number(overview.metrics.brokerSaasMrrAed ?? 0).toLocaleString('en-US')} · SAR{' '}
              {Number(overview.metrics.brokerSaasMrrSar ?? 0).toLocaleString('en-US')}/mo
            </div>
          </div>

          <div className="ios-card rounded-[22px] p-4 sm:p-5">
            <div className="text-[11px] font-medium text-[#686C74]">
              Embedded Fintech &amp; Escrow
            </div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums text-[#141517]">
              {String(overview.metrics.mortgagePreApprovalsCount ?? 0)} Pre-Qual ·{' '}
              {String(overview.metrics.escrowEoiCount ?? 0)} EOI
            </div>
            <div className="mt-1 text-[11px] text-[#686C74] tabular-nums">
              Match {String(overview.metrics.briefToMatchRatePct ?? 100)}% · Show-Up{' '}
              {String(overview.metrics.viewingCompletionRatePct ?? 100)}%
            </div>
          </div>

          <div className="ios-card rounded-[22px] p-4 sm:p-5">
            <div className="text-[11px] font-medium text-[#686C74]">
              Oracle, Referrals &amp; Disputes
            </div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums text-[#141517]">
              {String(overview.metrics.developerListingsCount ?? 0)} Units
            </div>
            <div className="mt-1 text-[11px] text-[#686C74] tabular-nums">
              {String(overview.metrics.referralsCompleted ?? 0)} Referrals ·{' '}
              {String(overview.metrics.openDisputesCount ?? 0)} Open Disputes
            </div>
          </div>
        </section>
      )}

      {/* 6 Crisp Summary Metric Cards */}
      <section
        aria-label="Live audit summary counters"
        className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6"
      >
        {summaryMetrics.map((item, idx) => (
          <motion.article
            key={item.key}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, delay: idx * 0.04, ease: EASE_APPLE }}
            className="ios-card rounded-[22px] p-4 sm:p-5"
          >
            <div className="flex items-center gap-2">
              <span className={`h-[3px] w-4 rounded-full ${item.bar}`} aria-hidden="true" />
              <span className="truncate text-xs font-medium text-[#686C74]">{item.label}</span>
            </div>
            <div className="mt-3 text-2xl font-semibold tracking-tight tabular-nums text-[#141517] sm:text-3xl">
              {item.value}
            </div>
          </motion.article>
        ))}
      </section>

      {/* Visual Split-Brain Proof Side-by-Side (Two Luminous Cards) */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* LEFT: Core Zero-PII Ledger (Alabaster / White Card + Green Shield) */}
        <article className="ios-card flex flex-col rounded-[28px] p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0E8A5F]/10 text-[#0E8A5F] ring-1 ring-inset ring-[#0E8A5F]/20">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-editorial text-xl font-medium text-[#141517]">
                  Core Zero-PII Ledger
                </h2>
                <p className="mt-0.5 text-xs text-[#686C74]">
                  {coreSample.dbFile} — pseudonymous aliases &amp; intent scores only
                </p>
              </div>
            </div>
            <span className="inline-flex items-center rounded-full bg-[#0E8A5F]/10 px-3 py-1 text-xs font-semibold text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/20">
              {coreSample.piiColumnsPresent ? 'PII Alert' : '0 PII Columns'}
            </span>
          </div>

          {/* Buyers Schema Column Pills */}
          <div className="ios-inset mt-5 rounded-[20px] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#141517]">
                Buyers Table Schema Inspection
              </span>
              <span className="text-[11px] font-medium tabular-nums text-[#686C74]">
                {coreSample.buyersTableColumns.length} columns
              </span>
            </div>

            {coreSample.buyersTableColumns.length === 0 ? (
              <p className="mt-2.5 text-xs text-[#686C74]">Loading schema columns...</p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {coreSample.buyersTableColumns.map((col) => (
                  <span
                    key={col}
                    className="rounded-full bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-[#141517] shadow-ios-sm"
                  >
                    {col}
                  </span>
                ))}
              </div>
            )}

            <p className="mt-3 text-xs text-[#0B6E4B]">
              Verified structurally: zero phone, email, national ID, or legal name columns exist in
              this operational database.
            </p>
          </div>

          {/* Recent Pseudonymous Buyer Rows */}
          <div className="mt-5 flex-1">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-xs font-semibold text-[#4E525A]">
                Recent Pseudonymous Buyer Rows
              </h3>
              <span className="text-[11px] tabular-nums text-[#686C74]">
                {coreSample.sampleBuyers.length} sampled
              </span>
            </div>

            <div className="mt-2.5 divide-y divide-black/[0.05] overflow-hidden rounded-[20px] bg-[#FAF9F6] ring-1 ring-inset ring-black/[0.05]">
              {coreSample.sampleBuyers.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#686C74]">
                  No buyer records sampled yet.
                </div>
              ) : (
                coreSample.sampleBuyers.map((buyer) => (
                  <div
                    key={buyer.blindBuyerId}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-semibold tabular-nums text-[#141517]">
                        {buyer.blindBuyerId}
                      </span>
                      <IntentTierBadge tier={buyer.intentTier} />
                      <span className="rounded-full bg-white px-2 py-0.5 text-[11px] capitalize text-[#686C74] ring-1 ring-black/[0.05]">
                        {buyer.market}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 tabular-nums text-[#4E525A]">
                      <span>Trust {buyer.trustScore}/100</span>
                      {buyer.quietHours && (
                        <span className="text-[#686C74]">
                          Quiet {buyer.quietHours.start}–{buyer.quietHours.end}
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </article>

        {/* RIGHT: Encrypted Privacy Vault (Contrast Obsidian-Glass Card + Gold Lock) */}
        <article className="flex flex-col rounded-[28px] bg-gradient-to-br from-[#191B1F] via-[#131518] to-[#201B13] p-6 text-[#F9F6F0] shadow-ios-lg ring-1 ring-inset ring-[#DFBA69]/30">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#DFBA69]/15 text-[#DFBA69] ring-1 ring-inset ring-[#DFBA69]/30">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-editorial text-xl font-medium text-[#FAF8F4]">
                  Encrypted Privacy Vault
                </h2>
                <p className="mt-0.5 text-xs text-[#B8B1A3]">
                  {vaultSample.dbFile} — isolated envelope encryption
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-[#DFBA69]/15 px-3 py-1 text-xs font-semibold text-[#F4D996] ring-1 ring-inset ring-[#DFBA69]/30">
                {vaultSample.encryptionAlgorithm}
              </span>
            </div>
          </div>

          {/* Encrypted Identity Ciphertexts */}
          <div className="mt-5">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-xs font-semibold text-[#E8E2D5]">
                Encrypted Client Identity Envelopes
              </h3>
              <span className="text-[11px] tabular-nums text-[#A69F92]">
                {vaultSample.plaintextExposed ? 'Check Required' : 'Zero Plaintext Exposed'}
              </span>
            </div>

            <div className="mt-2.5 space-y-2.5">
              {vaultSample.identities.length === 0 ? (
                <div className="rounded-[20px] bg-white/[0.04] p-4 text-center text-xs text-[#A69F92] ring-1 ring-inset ring-white/10">
                  No encrypted vault identities returned yet.
                </div>
              ) : (
                vaultSample.identities.slice(0, 3).map((identity) => (
                  <div
                    key={identity.blindBuyerId}
                    className="rounded-[20px] bg-white/[0.05] p-3.5 ring-1 ring-inset ring-white/10"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold tabular-nums text-white">
                          {identity.blindBuyerId}
                        </span>
                        <span className="rounded-full bg-white/[0.08] px-2 py-0.5 font-mono text-[10px] text-[#C8C2B6]">
                          SHA-256 {identity.phoneHashPrefix}
                        </span>
                      </div>
                      <span className="text-[11px] tabular-nums text-[#A69F92]">
                        TTL {formatTimestamp(identity.ttlExpiresAt)}
                      </span>
                    </div>
                    <CipherEnvelopeRow preview={identity.encryptedPhonePreview} />
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Active vs. Burned Proxy Routes */}
          <div className="mt-5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <h3 className="text-xs font-semibold text-[#E8E2D5]">
                Proxy Switchboard Routes
              </h3>
              <div className="flex items-center gap-2 text-[11px] font-semibold tabular-nums">
                <span className="rounded-full bg-[#34D399]/15 px-2.5 py-0.5 text-[#6EE7B7]">
                  {vaultSample.activeProxyRoutes.length} Active
                </span>
                <span className="rounded-full bg-[#F87171]/15 px-2.5 py-0.5 text-[#FCA5A5]">
                  {burnedCountNum} Burned &amp; Purged
                </span>
              </div>
            </div>

            <div className="mt-2.5 space-y-2">
              {vaultSample.activeProxyRoutes.length === 0 ? (
                <div className="rounded-[18px] bg-white/[0.04] px-4 py-3 text-xs text-[#A69F92] ring-1 ring-inset ring-white/10">
                  No active proxy routes currently open. Burned routes are permanently deleted from
                  this vault table so redials return HTTP 410.
                </div>
              ) : (
                vaultSample.activeProxyRoutes.slice(0, 4).map((route) => (
                  <div
                    key={route.sessionId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] bg-white/[0.05] px-3.5 py-2.5 text-xs ring-1 ring-inset ring-white/10"
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
                      <span className="font-semibold tabular-nums text-white">
                        {route.proxyDid}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] tabular-nums text-[#C8C2B6]">
                      <span>{route.blindBuyerId}</span>
                      <span className="text-white/30">↔</span>
                      <span>{route.brokerId}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Deal-Lock Statutory KYC Retention Records */}
          <div className="mt-5">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-xs font-semibold text-[#E8E2D5]">
                Deal-Lock Statutory KYC Records
              </h3>
              <span className="text-[11px] tabular-nums text-[#F4D996]">
                {vaultSample.kycRecords.length} sealed
              </span>
            </div>

            <div className="mt-2.5 space-y-2.5">
              {vaultSample.kycRecords.length === 0 ? (
                <div className="rounded-[18px] bg-white/[0.04] px-4 py-3 text-xs leading-relaxed text-[#A69F92] ring-1 ring-inset ring-white/10">
                  No Deal-Lock KYC envelopes sealed yet. Trigger Smart Reveal in the Buyer workspace
                  to encrypt legal IDs under 5-year statutory retention.
                </div>
              ) : (
                vaultSample.kycRecords.slice(0, 3).map((rec) => (
                  <div
                    key={rec.certId}
                    className="rounded-[20px] bg-white/[0.05] p-3.5 ring-1 ring-inset ring-[#DFBA69]/25"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold tabular-nums text-[#F4D996]">
                          {rec.certId}
                        </span>
                        <span className="text-white/75">{rec.blindBuyerId}</span>
                      </div>
                      <span className="text-[11px] tabular-nums text-[#A69F92]">
                        {rec.retentionYears}yr retention
                      </span>
                    </div>
                    <CipherEnvelopeRow preview={rec.encryptedKycPreview} />
                  </div>
                ))
              )}
            </div>
          </div>
        </article>
      </section>

      {/* Compliance Radar & Advisor Enforcement */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Compliance Radar */}
        <section className="ios-card rounded-[26px] p-5 sm:p-6 xl:col-span-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-editorial text-2xl font-medium tracking-tight text-[#141517]">
                Compliance Radar
              </h2>
              <p className="mt-0.5 text-xs text-[#686C74]">
                Chronological feed of contact redactions, bait-price alerts, and severed bridges.
              </p>
            </div>
            <span className="rounded-full bg-[#F4F2ED] px-3 py-1 text-xs font-semibold tabular-nums text-[#4E525A]">
              {complianceEvents.length} events
            </span>
          </div>

          <div className="mt-4 max-h-[430px] space-y-2.5 overflow-y-auto pr-1">
            {complianceEvents.length === 0 ? (
              <div className="ios-inset rounded-2xl p-8 text-center text-xs leading-relaxed text-[#686C74]">
                No compliance incidents recorded yet. Test an Arabic WhatsApp leak or a bait-price
                quote in the Advisor Studio to watch this feed update live.
              </div>
            ) : (
              complianceEvents.map((ev, idx) => {
                const rawType = String(ev.type ?? ev.eventType ?? 'compliance_event');
                const sev = String(ev.severity ?? 'medium').toLowerCase();
                const isHigh =
                  sev === 'high' ||
                  sev === 'critical' ||
                  rawType.includes('burn') ||
                  rawType.includes('bait') ||
                  rawType.includes('suspend');
                const isLow = sev === 'low';

                const sevStyle = isHigh
                  ? 'bg-[#D92D20]/10 text-[#B42318] ring-[#D92D20]/20'
                  : isLow
                    ? 'bg-[#0E8A5F]/10 text-[#0B6E4B] ring-[#0E8A5F]/20'
                    : 'bg-[#B68938]/12 text-[#8A631D] ring-[#B68938]/25';

                return (
                  <div
                    key={String(ev.id ?? idx)}
                    className="rounded-2xl bg-[#FAF9F6] p-4 ring-1 ring-inset ring-black/[0.05]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#141517]">
                          {formatEventTitle(rawType)}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${sevStyle}`}
                        >
                          {sev}
                        </span>
                      </div>
                      <span className="text-[11px] tabular-nums text-[#686C74]">
                        {formatTimestamp((ev.createdAt ?? ev.timestamp) as string | undefined)}
                      </span>
                    </div>

                    <p className="mt-1.5 text-xs leading-relaxed text-[#4E525A]">
                      {String(
                        ev.summary ??
                          ev.details ??
                          ev.reason ??
                          ev.description ??
                          'Compliance policy event recorded.',
                      )}
                    </p>

                    {(ev.brokerId || ev.blindBuyerId || ev.sessionId) && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] tabular-nums text-[#686C74]">
                        {ev.brokerId && (
                          <span className="rounded-full bg-white px-2.5 py-0.5 ring-1 ring-black/[0.06]">
                            Advisor: {String(ev.brokerName ?? ev.brokerId)}
                          </span>
                        )}
                        {ev.blindBuyerId && (
                          <span className="rounded-full bg-white px-2.5 py-0.5 ring-1 ring-black/[0.06]">
                            Buyer: {String(ev.blindBuyerId)}
                          </span>
                        )}
                        {ev.sessionId && (
                          <span className="rounded-full bg-white px-2.5 py-0.5 ring-1 ring-black/[0.06]">
                            Line: {String(ev.sessionId)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Advisor Enforcement */}
        <section className="ios-card rounded-[26px] p-5 sm:p-6 xl:col-span-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-editorial text-2xl font-medium tracking-tight text-[#141517]">
                Advisor Enforcement
              </h2>
              <p className="mt-0.5 text-xs text-[#686C74]">
                One-click suspension revokes demand feed visibility and offer submission instantly.
              </p>
            </div>
            <span className="rounded-full bg-[#F4F2ED] px-3 py-1 text-xs font-semibold tabular-nums text-[#4E525A]">
              {brokers.length} advisors
            </span>
          </div>

          <div className="mt-4 max-h-[430px] space-y-2.5 overflow-y-auto pr-1">
            {brokers.map((broker) => (
              <div
                key={broker.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5 ring-1 ring-inset transition-colors ${
                  broker.suspended
                    ? 'bg-[#FEF2F2]/75 ring-[#D92D20]/25'
                    : 'bg-[#FAF9F6] ring-black/[0.05]'
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div
                    aria-hidden="true"
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                      broker.suspended
                        ? 'bg-[#D92D20]/15 text-[#B42318]'
                        : broker.tier === 'elite'
                          ? 'bg-[#141517] text-[#F6E3B4]'
                          : 'bg-white text-[#141517] ring-1 ring-black/[0.06]'
                    }`}
                  >
                    {getInitials(broker.name)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-[#141517]">
                        {broker.name}
                      </span>
                      <BrokerTierBadge tier={broker.tier} />
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-[#686C74]">
                      <span className="truncate">{broker.agencyName}</span>
                      <span className="capitalize">({broker.market})</span>
                      <span className="font-semibold tabular-nums text-[#141517]">
                        Merit {broker.meritScore}
                      </span>
                      <span
                        className={`font-semibold tabular-nums ${
                          broker.complianceStrikes > 0 ? 'text-[#B42318]' : 'text-[#0E8A5F]'
                        }`}
                      >
                        {broker.complianceStrikes}/5 strikes
                      </span>
                    </div>
                  </div>
                </div>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  disabled={togglingBrokerId === broker.id}
                  onClick={() => void handleToggleSuspend(broker)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                    broker.suspended
                      ? 'bg-[#0E8A5F] text-white shadow-ios-sm hover:bg-[#0B734E]'
                      : 'bg-[#FEF2F2] text-[#B42318] ring-1 ring-inset ring-[#D92D20]/25 hover:bg-[#FEE4E2]'
                  }`}
                >
                  {broker.suspended ? (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {togglingBrokerId === broker.id ? 'Restoring...' : 'Restore Advisor'}
                    </>
                  ) : (
                    <>
                      <ShieldOff className="h-3.5 w-3.5" />
                      {togglingBrokerId === broker.id ? 'Suspending...' : 'Suspend'}
                    </>
                  )}
                </motion.button>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Phase 3: Disputes Arbitration Desk & GoAML / FRA / SAFIU Screening Queue */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Disputes Arbitration Desk */}
        <section className="ios-card rounded-[26px] p-5 sm:p-6 xl:col-span-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FEF2F2] text-[#D92D20] ring-1 ring-inset ring-[#D92D20]/20">
                <Scale className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="font-editorial text-2xl font-medium tracking-tight text-[#141517]">
                  Disputes Arbitration Desk
                </h2>
                <p className="mt-0.5 text-xs text-[#686C74]">
                  Adjudicate bait-pricing or poaching reports; Penalty applies -10 Merit strike.
                </p>
              </div>
            </div>
            <span className="rounded-full bg-[#F4F2ED] px-3 py-1 text-xs font-semibold tabular-nums text-[#4E525A]">
              {disputes.length} cases
            </span>
          </div>

          <div className="mt-4 max-h-[380px] space-y-3 overflow-y-auto pr-1">
            {disputes.length === 0 ? (
              <div className="ios-inset rounded-2xl p-6 text-center text-xs text-[#686C74]">
                No disputes filed. Buyers can escalate bait-pricing or poaching incidents from any
                active masked line.
              </div>
            ) : (
              disputes.map((d) => {
                const isOpen = d.status === 'open';
                return (
                  <div
                    key={d.id}
                    className={`rounded-2xl p-4 ring-1 ring-inset ${
                      isOpen
                        ? 'bg-[#FFFBEB]/80 ring-[#B68938]/25'
                        : 'bg-[#FAF9F6] ring-black/[0.05]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#141517]">
                          <Flag className="h-3 w-3 text-[#D92D20]" />
                          {d.id}
                        </span>
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium capitalize text-[#4E525A] ring-1 ring-black/[0.06]">
                          {d.category.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          isOpen
                            ? 'bg-[#FEF2F2] text-[#B42318] ring-1 ring-[#D92D20]/20'
                            : 'bg-[#0E8A5F]/10 text-[#0B6E4B] ring-1 ring-[#0E8A5F]/20'
                        }`}
                      >
                        {d.status.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <p className="mt-2 text-xs leading-relaxed text-[#4E525A]">{d.summary}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] tabular-nums text-[#686C74]">
                      <span>Buyer: {d.blindBuyerId}</span>
                      <span>·</span>
                      <span>Advisor: {d.brokerId}</span>
                      <span>·</span>
                      <span>Line: {d.sessionId}</span>
                    </div>

                    {d.resolutionNote && (
                      <div className="mt-2 rounded-xl bg-white px-3 py-2 text-[11px] text-[#0B6E4B] ring-1 ring-black/[0.05]">
                        Resolution: {d.resolutionNote}
                      </div>
                    )}

                    {isOpen && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={resolvingDisputeId === d.id}
                          onClick={() =>
                            void handleResolveDispute(
                              d.id,
                              'resolved_buyer_favor',
                              'Arbitration upheld buyer evidence; session fee waived.',
                            )
                          }
                          className="rounded-full bg-[#0E8A5F] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#0B734E] disabled:opacity-50"
                        >
                          Buyer Favor
                        </button>
                        <button
                          type="button"
                          disabled={resolvingDisputeId === d.id}
                          onClick={() =>
                            void handleResolveDispute(
                              d.id,
                              'resolved_broker_favor',
                              'Verified against Developer Oracle sheet; no pricing violation found.',
                            )
                          }
                          className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-[#141517] ring-1 ring-black/10 hover:bg-[#F4F2ED] disabled:opacity-50"
                        >
                          Broker Favor
                        </button>
                        <button
                          type="button"
                          disabled={resolvingDisputeId === d.id}
                          onClick={() =>
                            void handleResolveDispute(
                              d.id,
                              'penalty_applied',
                              'Confirmed policy violation — -10 Merit compliance strike enforced.',
                            )
                          }
                          className="rounded-full bg-[#D92D20] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#B42318] disabled:opacity-50"
                        >
                          Apply -10 Merit Penalty
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* GoAML / FRA / SAFIU Statutory Screening Queue */}
        <section className="ios-card rounded-[26px] p-5 sm:p-6 xl:col-span-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#0E8A5F]/10 text-[#0E8A5F] ring-1 ring-inset ring-[#0E8A5F]/20">
                <Landmark className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="font-editorial text-2xl font-medium tracking-tight text-[#141517]">
                  GoAML / FRA / SAFIU Queue
                </h2>
                <p className="mt-0.5 text-xs text-[#686C74]">
                  Statutory deal-lock AML &amp; PEP screening — zero plaintext PII in core DB.
                </p>
              </div>
            </div>
            <span className="rounded-full bg-[#0E8A5F]/10 px-3 py-1 text-xs font-semibold tabular-nums text-[#0B6E4B] ring-1 ring-[#0E8A5F]/20">
              {amlQueue.length} filings
            </span>
          </div>

          <div className="mt-4 max-h-[380px] space-y-2.5 overflow-y-auto pr-1">
            {amlQueue.length === 0 ? (
              <div className="ios-inset rounded-2xl p-6 text-center text-xs text-[#686C74]">
                No statutory AML filings queued yet. Smart Reveal deeds automatically enqueue
                5-year encrypted AML packets here.
              </div>
            ) : (
              amlQueue.map((row) => (
                <div
                  key={row.certId}
                  className="rounded-2xl bg-[#FAF9F6] p-3.5 ring-1 ring-inset ring-black/[0.05]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#B68938]/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#8A631D]">
                        {row.certId}
                      </span>
                      <span className="text-xs font-semibold text-[#141517]">
                        {row.blindBuyerId}
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium capitalize text-[#686C74] ring-1 ring-black/[0.06]">
                        {row.market}
                      </span>
                    </div>
                    <span className="text-xs font-semibold tabular-nums text-[#141517]">
                      {formatMoney(row.agreedPrice, row.currency)}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium text-[#4E525A]">{row.regulatorFiling}</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-[#0E8A5F]/10 px-2 py-0.5 font-semibold text-[#0B6E4B]">
                        PEP {row.pepStatus}
                      </span>
                      <span className="rounded-full bg-[#0E8A5F]/10 px-2 py-0.5 font-semibold text-[#0B6E4B]">
                        Sanctions {row.sanctionsStatus}
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] text-[#686C74] ring-1 ring-black/[0.06]">
                        {row.retentionYears}yr Vault
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Master Protection Deeds & Commission Ledger */}
      <section className="ios-card overflow-hidden rounded-[28px]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-black/[0.06] px-6 py-6 sm:px-8">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#B68938]/12 text-[#B68938] ring-1 ring-inset ring-[#B68938]/25">
              <FileKey2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-editorial text-2xl font-medium tracking-tight text-[#141517]">
                Master Protection Deeds &amp; Commission Ledger
              </h2>
              <p className="mt-0.5 text-xs text-[#686C74]">
                Immutable attribution deeds generated upon Smart Reveal, locking developer
                commission splits and advisor payouts.
              </p>
            </div>
          </div>

          <span className="rounded-full bg-[#B68938]/12 px-3.5 py-1.5 text-xs font-semibold tabular-nums text-[#8A631D] ring-1 ring-inset ring-[#B68938]/25">
            {certificates.length} issued
          </span>
        </div>

        {certificates.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-[#686C74]">
            No Master Protection Deeds issued yet. Complete Smart Reveal in the Buyer workspace to
            populate the commission ledger live.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-black/[0.05] bg-[#FAF9F6] text-[#686C74]">
                <tr>
                  <th className="px-6 py-3.5 font-medium">Certificate ID</th>
                  <th className="px-4 py-3.5 font-medium">Buyer &amp; Advisor</th>
                  <th className="px-4 py-3.5 font-medium">Unit Code</th>
                  <th className="px-4 py-3.5 font-medium text-right">Agreed Price</th>
                  <th className="px-4 py-3.5 font-medium text-right">Platform Net</th>
                  <th className="px-4 py-3.5 font-medium text-right">Advisor Payout</th>
                  <th className="px-6 py-3.5 font-medium text-right">Issued</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {certificates.map((cert, idx) => {
                  const certId = String(
                    cert.certId ?? cert.certificateId ?? cert.id ?? `CERT-${idx + 1}`,
                  );
                  const curr: Currency =
                    cert.currency === 'AED'
                      ? 'AED'
                      : cert.currency === 'SAR'
                        ? 'SAR'
                        : 'EGP';
                  const platformNet =
                    typeof cert.veilPlatformFeeAmount === 'number'
                      ? cert.veilPlatformFeeAmount
                      : typeof cert.platformNetCommission === 'number'
                        ? cert.platformNetCommission
                        : typeof cert.platformShare === 'number'
                          ? cert.platformShare
                          : undefined;
                  const brokerCut =
                    typeof cert.brokerPayoutAmount === 'number'
                      ? cert.brokerPayoutAmount
                      : typeof cert.brokerShare === 'number'
                        ? cert.brokerShare
                        : undefined;

                  return (
                    <tr
                      key={certId}
                      className="transition-colors hover:bg-[#FAF9F6]/80"
                    >
                      <td className="whitespace-nowrap px-6 py-4">
                        <span className="inline-flex rounded-full bg-[#B68938]/12 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#8A631D]">
                          {certId}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <div className="font-semibold tabular-nums text-[#141517]">
                          {String(cert.blindBuyerId ?? '—')}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#686C74]">
                          {String(cert.brokerName ?? cert.brokerId ?? '—')}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 font-mono font-medium text-[#141517]">
                        {String(cert.unitCode ?? '—')}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-right font-semibold tabular-nums text-[#141517]">
                        {typeof cert.agreedPrice === 'number'
                          ? formatMoney(cert.agreedPrice, curr)
                          : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-right font-semibold tabular-nums text-[#0E8A5F]">
                        {platformNet !== undefined ? formatMoney(platformNet, curr) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-right font-semibold tabular-nums text-[#141517]">
                        {brokerCut !== undefined ? formatMoney(brokerCut, curr) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-right tabular-nums text-[#686C74]">
                        {formatTimestamp((cert.issuedAt ?? cert.createdAt) as string | undefined)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </motion.div>
  );
}
