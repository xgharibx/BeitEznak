import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Database,
  FileKey2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  X,
} from 'lucide-react';
import { api } from '../api';
import type {
  Broker,
  ClientProtectionCertificate,
  ComplianceEventRecord,
  Market,
  OpsOverviewResponse,
} from '../types';
import { formatMoney, formatTimestamp } from '../utils/format';
import { BrokerTierBadge } from './StatusBadges';

interface OpsAuditWorkspaceProps {
  market: Market;
  refreshSignal?: number;
  onDataMutated?: () => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number') return val.toLocaleString('en-US');
  if (typeof val === 'string') {
    if (val.length > 44) return `${val.slice(0, 42)}…`;
    return val;
  }
  if (isRecord(val) && typeof val.ciphertextPreview === 'string') {
    const alg = typeof val.algorithm === 'string' ? val.algorithm : 'AES-256-GCM';
    return `${alg} ${val.ciphertextPreview}`;
  }
  if (isRecord(val) && typeof val.start === 'string' && typeof val.end === 'string') {
    return `${val.start}–${val.end}`;
  }
  try {
    const s = JSON.stringify(val);
    return s.length > 44 ? `${s.slice(0, 42)}…` : s;
  } catch {
    return String(val);
  }
}

function formatCellTooltip(val: unknown): string | undefined {
  if (typeof val === 'string') return val;
  if (isRecord(val) && typeof val.ciphertextPreview === 'string') {
    const parts = [
      typeof val.algorithm === 'string' ? `Alg: ${val.algorithm}` : null,
      typeof val.ivPreview === 'string' ? `IV: ${val.ivPreview}` : null,
      typeof val.tagPreview === 'string' ? `Tag: ${val.tagPreview}` : null,
      `Cipher: ${val.ciphertextPreview}`,
    ].filter(Boolean);
    return parts.join(' | ');
  }
  return undefined;
}

type SampleGroup =
  | { kind: 'table'; title: string; rows: Record<string, unknown>[] }
  | { kind: 'tags'; title: string; items: string[] };

function normalizeTableGroups(sample: unknown, defaultLabel: string): SampleGroup[] {
  if (!sample) return [];
  if (Array.isArray(sample)) {
    const rows = sample.filter(isRecord);
    return rows.length > 0 ? [{ kind: 'table', title: defaultLabel, rows }] : [];
  }
  if (isRecord(sample)) {
    const groups: SampleGroup[] = [];
    for (const [key, val] of Object.entries(sample)) {
      if (Array.isArray(val)) {
        const stringItems = val.filter((item): item is string => typeof item === 'string');
        if (stringItems.length > 0 && stringItems.length === val.length) {
          groups.push({ kind: 'tags', title: key, items: stringItems });
        } else {
          const rows = val.filter(isRecord);
          groups.push({ kind: 'table', title: key, rows });
        }
      } else if (isRecord(val)) {
        groups.push({ kind: 'table', title: key, rows: [val] });
      }
    }
    if (groups.length > 0) return groups;
    return [{ kind: 'table', title: defaultLabel, rows: [sample] }];
  }
  return [];
}

function DbSampleTable({
  sample,
  defaultLabel,
  accent,
}: {
  sample: unknown;
  defaultLabel: string;
  accent: 'emerald' | 'gold';
}) {
  const groups = normalizeTableGroups(sample, defaultLabel);

  if (groups.length === 0) {
    return (
      <div className="rounded-lg border border-[#1E2732] bg-[#0B0E12] p-4 text-xs text-[#7F8B9B]">
        No sample rows returned yet.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {groups.map((group) => {
        if (group.kind === 'tags') {
          return (
            <div key={group.title} className="overflow-hidden rounded-lg border border-[#1F2833] bg-[#0B0E12]">
              <div className="flex items-center justify-between border-b border-[#1D2530] bg-[#10151B] px-3 py-2">
                <span className="font-mono text-xs font-medium text-[#D5DDE8]">{group.title}</span>
                <span className="font-mono text-[11px] text-[#7F8B9B]">
                  {group.items.length} columns
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 p-3">
                {group.items.map((col) => (
                  <span
                    key={col}
                    className={`rounded border px-2 py-0.5 font-mono text-[11px] ${
                      accent === 'emerald'
                        ? 'border-[#1B4A3B] bg-[#0D261F]/70 text-[#7BE3BC]'
                        : 'border-[#4D3D20] bg-[#261F12]/70 text-[#E5C687]'
                    }`}
                  >
                    {col}
                  </span>
                ))}
              </div>
            </div>
          );
        }

        const columns = Array.from(
          new Set(group.rows.flatMap((row) => Object.keys(row))),
        ).slice(0, 6);

        return (
          <div key={group.title} className="overflow-hidden rounded-lg border border-[#1F2833] bg-[#0B0E12]">
            <div className="flex items-center justify-between border-b border-[#1D2530] bg-[#10151B] px-3 py-2">
              <span className="font-mono text-xs font-medium text-[#D5DDE8]">{group.title}</span>
              <span className="font-mono text-[11px] text-[#7F8B9B]">
                {group.rows.length} {group.rows.length === 1 ? 'row' : 'rows'}
              </span>
            </div>

            {group.rows.length === 0 ? (
              <div className="p-3 text-xs text-[#738090]">Empty table</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead>
                    <tr className="border-b border-[#1A222C] text-[#7F8B9B]">
                      {columns.map((col) => (
                        <th key={col} className="whitespace-nowrap px-3 py-2 font-medium">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#171E27]">
                    {group.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-white/[0.02]">
                        {columns.map((col) => {
                          const raw = row[col];
                          const isCipher =
                            col.toLowerCase().includes('cipher') ||
                            col.toLowerCase().includes('encrypted') ||
                            col.toLowerCase().includes('hash') ||
                            col.toLowerCase().includes('iv');
                          return (
                            <td
                              key={col}
                              className={`max-w-[260px] truncate whitespace-nowrap px-3 py-2 ${
                                isCipher
                                  ? accent === 'gold'
                                    ? 'text-[#E5C687]'
                                    : 'text-[#7BE3BC]'
                                  : 'text-[#D6DCE5]'
                              }`}
                              title={formatCellTooltip(raw)}
                            >
                              {formatCellValue(raw)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function formatMetricLabel(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();
}

export function OpsAuditWorkspace({ market, refreshSignal = 0, onDataMutated }: OpsAuditWorkspaceProps) {
  const [overview, setOverview] = useState<OpsOverviewResponse | null>(null);
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [togglingBrokerId, setTogglingBrokerId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const loadOpsData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [opsRes, brokersRes] = await Promise.all([
        api.getOpsOverview(),
        api.getBrokers(),
      ]);
      setOverview(opsRes);
      setBrokers(brokersRes.brokers ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Ops audit overview');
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
          : 'Ops compliance review cleared — broker restored to merit feed',
      });
      setBanner(
        nextSuspended
          ? `Suspended ${broker.name} (${broker.agencyName}). Broker is blocked from viewing demand briefs and submitting proposals.`
          : `Restored ${broker.name} (${broker.agencyName}) to the active broker pool.`,
      );
      await loadOpsData();
      onDataMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update broker suspension');
    } finally {
      setTogglingBrokerId(null);
    }
  };

  const metricEntries = overview?.metrics ? Object.entries(overview.metrics) : [];
  const complianceEvents: ComplianceEventRecord[] = overview?.complianceEvents ?? [];
  const certificates: ClientProtectionCertificate[] = overview?.certificates ?? [];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#222B36] bg-[#11161C] p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-lg font-semibold text-[#F2EFE9]">
              Internal Ops & Split-Brain Security Audit Console
            </h2>
            {overview?.splitBrainVerified && (
              <span className="inline-flex items-center gap-1.5 rounded border border-[#1B4A3B] bg-[#0D261F] px-2.5 py-0.5 text-xs font-medium text-[#53D8A8]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#18A874]" />
                Split-Brain Verified
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#9CA6B4]">
            Live cryptographic verification comparing isolated Zero-PII Core tables against AES-256-GCM Privacy Vault records.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadOpsData()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-[#283442] bg-[#171D25] px-3.5 py-2 text-xs font-semibold text-[#F2EFE9] transition-colors hover:bg-[#1E2631] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Live Audit
        </button>
      </div>

      {banner && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-[#1B4A3B] bg-[#0D261F]/80 px-4 py-3 text-xs text-[#BCECD9] animate-veil-reveal">
          <span>{banner}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="rounded p-0.5 text-current/70 hover:text-current"
            aria-label="Dismiss message"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-[#5C1F25] bg-[#2B1215] px-4 py-3 text-sm text-[#F7B0B3]">
          {error}
        </div>
      )}

      {/* Telemetry Metrics Bar */}
      {metricEntries.length > 0 && (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            'totalBuyers',
            'activeMaskedSessions',
            'burnedSessions',
            'revealedDeals',
            'spamCallsBlocked',
            'antiLeakageRedactions',
          ]
            .filter((k) => overview?.metrics && k in overview.metrics)
            .map((key) => {
              const val = overview!.metrics[key];
              return (
                <div
                  key={key}
                  className="rounded-xl border border-[#222B36] bg-[#11161C] p-4"
                >
                  <div className="text-[11px] text-[#8A95A5]">{formatMetricLabel(key)}</div>
                  <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#F2EFE9]">
                    {typeof val === 'boolean' ? (val ? 'YES' : 'NO') : typeof val === 'number' ? val.toLocaleString('en-US') : String(val)}
                  </div>
                </div>
              );
            })}
        </section>
      )}

      {/* LIVE SPLIT-BRAIN PROOF SPLIT-VIEW */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Core Zero-PII DB */}
        <div className="rounded-xl border border-[#1B4A3B] bg-[#101716] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#1B4A3B] bg-[#0D261F]">
                <Database className="h-4 w-4 text-[#18A874]" />
              </div>
              <div>
                <h3 className="font-mono text-sm font-semibold text-[#F2EFE9]">core_zero_pii.db</h3>
                <p className="text-xs text-[#8BBAA8]">
                  Strictly blind aliases, intent scores, demand briefs — zero phone numbers or legal names.
                </p>
              </div>
            </div>
            <span className="rounded border border-[#1B4A3B] bg-[#0D261F] px-2 py-0.5 font-mono text-[11px] text-[#53D8A8]">
              0 PII Columns
            </span>
          </div>

          <div className="mt-4">
            <DbSampleTable
              sample={overview?.coreDbSample}
              defaultLabel="core_buyers_and_briefs"
              accent="emerald"
            />
          </div>
        </div>

        {/* Encrypted Privacy Vault DB */}
        <div className="rounded-xl border border-[#4D3D20] bg-[#15130F] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#4D3D20] bg-[#261F12]">
                <Lock className="h-4 w-4 text-[#D4AF6A]" />
              </div>
              <div>
                <h3 className="font-mono text-sm font-semibold text-[#F2EFE9]">
                  privacy_vault_encrypted.db
                </h3>
                <p className="text-xs text-[#C2B08B]">
                  AES-256-GCM ciphertext blobs, ephemeral proxy_routes & strict TTL timestamps.
                </p>
              </div>
            </div>
            <span className="rounded border border-[#4D3D20] bg-[#261F12] px-2 py-0.5 font-mono text-[11px] text-[#E5C687]">
              AES-256-GCM
            </span>
          </div>

          <div className="mt-4">
            <DbSampleTable
              sample={overview?.vaultDbSample}
              defaultLabel="vault_ciphertext_and_routes"
              accent="gold"
            />
          </div>
        </div>
      </section>

      {/* ANTI-LEAKAGE COMPLIANCE RADAR + BROKER SUSPENSION CONTROL */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Compliance Event Stream */}
        <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5 xl:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#F2EFE9]">Anti-Leakage Compliance Radar</h3>
              <p className="mt-0.5 text-xs text-[#8A95A5]">
                Live audit feed of redacted contact poaching, bait-price detections, and burned bridges.
              </p>
            </div>
            <span className="font-mono text-xs text-[#9CA6B4]">{complianceEvents.length} events</span>
          </div>

          <div className="mt-4 max-h-96 space-y-2.5 overflow-y-auto pr-1">
            {complianceEvents.length === 0 ? (
              <div className="rounded-lg border border-[#1E2732] bg-[#0D1116] p-6 text-center text-xs text-[#7F8B9B]">
                No compliance incidents logged yet. Try testing a WhatsApp leak or bait price in the Broker Console.
              </div>
            ) : (
              complianceEvents.map((ev, idx) => {
                const evType = String(ev.type ?? ev.eventType ?? 'compliance_event');
                const sev = String(ev.severity ?? 'medium').toLowerCase();
                const isHigh =
                  sev === 'high' ||
                  sev === 'critical' ||
                  evType.toLowerCase().includes('burn') ||
                  evType.toLowerCase().includes('bait') ||
                  evType.toLowerCase().includes('suspend');

                return (
                  <div
                    key={String(ev.id ?? idx)}
                    className={`rounded-lg border p-3.5 text-xs ${
                      isHigh
                        ? 'border-[#5C1F25] bg-[#1C1113]'
                        : 'border-[#4D3A19] bg-[#1A160E]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 font-mono font-semibold ${
                          isHigh ? 'text-[#FF9296]' : 'text-[#F2CE8A]'
                        }`}
                      >
                        {isHigh ? (
                          <AlertTriangle className="h-3.5 w-3.5 text-[#E5484D]" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 text-[#E5A032]" />
                        )}
                        {evType}
                      </span>
                      <span className="font-mono text-[11px] text-[#8A95A5]">
                        {formatTimestamp((ev.createdAt ?? ev.timestamp) as string | undefined)}
                      </span>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-[#DCE2EA]">
                      {String(ev.summary ?? ev.details ?? ev.reason ?? ev.description ?? 'Policy violation recorded')}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-3 font-mono text-[11px] text-[#8A95A5]">
                      {ev.brokerId && <span>Broker: {String(ev.brokerName ?? ev.brokerId)}</span>}
                      {ev.blindBuyerId && <span>Buyer: {String(ev.blindBuyerId)}</span>}
                      {ev.sessionId && <span>Session: {String(ev.sessionId)}</span>}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Broker Suspension Governance */}
        <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5 xl:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#F2EFE9]">Broker Governance & Enforcement</h3>
              <p className="mt-0.5 text-xs text-[#8A95A5]">
                One-click suspension revokes demand feed access and proposal privileges immediately.
              </p>
            </div>
            <span className="font-mono text-xs text-[#9CA6B4]">{brokers.length} brokers</span>
          </div>

          <div className="mt-4 max-h-96 space-y-2.5 overflow-y-auto pr-1">
            {brokers.map((broker) => (
              <div
                key={broker.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3.5 ${
                  broker.suspended
                    ? 'border-[#5C1F25] bg-[#1C1113]'
                    : 'border-[#1E2732] bg-[#0D1116]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#F2EFE9]">{broker.name}</span>
                    <BrokerTierBadge tier={broker.tier} />
                    <span className="font-mono text-[11px] uppercase text-[#7F8B9B]">{broker.market}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#9CA6B4]">
                    <span>{broker.agencyName}</span>
                    <span className="font-mono text-[#D6DCE5]">Merit {broker.meritScore}</span>
                    <span
                      className={`font-mono ${
                        broker.complianceStrikes > 0 ? 'text-[#FF9296]' : 'text-[#53D8A8]'
                      }`}
                    >
                      Strikes {broker.complianceStrikes}/5
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={togglingBrokerId === broker.id}
                  onClick={() => void handleToggleSuspend(broker)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                    broker.suspended
                      ? 'border border-[#1B4A3B] bg-[#0D261F] text-[#7BE3BC] hover:bg-[#13362C]'
                      : 'border border-[#6E232A] bg-[#2B1215] text-[#FF9296] hover:bg-[#3B171B]'
                  }`}
                >
                  {broker.suspended ? (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {togglingBrokerId === broker.id ? 'Updating...' : 'Restore Broker'}
                    </>
                  ) : (
                    <>
                      <ShieldOff className="h-3.5 w-3.5" />
                      {togglingBrokerId === broker.id ? 'Updating...' : 'Suspend'}
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* MASTER CLIENT PROTECTION CERTIFICATES & COMMISSION LEDGER */}
      <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <FileKey2 className="h-5 w-5 text-[#D4AF6A]" />
            <div>
              <h3 className="text-base font-semibold text-[#F2EFE9]">
                Master Client Protection Certificates & Commission Ledger
              </h3>
              <p className="text-xs text-[#8A95A5]">
                Immutable attribution proof generated upon Smart Reveal (Deal Lock), protecting developer commission splits.
              </p>
            </div>
          </div>
          <span className="font-mono text-xs text-[#E5C687]">{certificates.length} issued</span>
        </div>

        {certificates.length === 0 ? (
          <div className="mt-4 rounded-lg border border-[#1E2732] bg-[#0D1116] p-6 text-center text-xs text-[#8A95A5]">
            No Smart Reveal certificates issued yet. Complete &ldquo;Smart Reveal & Reserve Unit&rdquo; in the Buyer Workspace to populate the commission ledger live.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-lg border border-[#1F2833]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#1E2732] bg-[#0D1116] text-[#8A95A5]">
                <tr>
                  <th className="px-4 py-3 font-medium">Certificate ID</th>
                  <th className="px-4 py-3 font-medium">Buyer / Broker</th>
                  <th className="px-4 py-3 font-medium">Unit Code</th>
                  <th className="px-4 py-3 font-medium">Agreed Price</th>
                  <th className="px-4 py-3 font-medium">Platform Net</th>
                  <th className="px-4 py-3 font-medium">Broker Share</th>
                  <th className="px-4 py-3 font-medium">Issued</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#19212B] bg-[#0B0E12]">
                {certificates.map((cert, idx) => {
                  const certId = String(cert.certId ?? cert.certificateId ?? cert.id ?? `CERT-${idx + 1}`);
                  const curr = (cert.currency === 'AED' ? 'AED' : 'EGP') as 'EGP' | 'AED';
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
                    <tr key={certId} className="hover:bg-white/[0.02]">
                      <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-[#E5C687]">
                        {certId}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-[#F2EFE9]">{String(cert.blindBuyerId ?? '—')}</div>
                        <div className="text-[11px] text-[#8A95A5]">
                          {String(cert.brokerName ?? cert.brokerId ?? '—')}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[#D5DDE8]">
                        {String(cert.unitCode ?? '—')}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums text-[#F2EFE9]">
                        {typeof cert.agreedPrice === 'number' ? formatMoney(cert.agreedPrice, curr) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums text-[#53D8A8]">
                        {platformNet !== undefined ? formatMoney(platformNet, curr) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums text-[#C7D0DC]">
                        {brokerCut !== undefined ? formatMoney(brokerCut, curr) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[#8A95A5]">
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
    </div>
  );
}
