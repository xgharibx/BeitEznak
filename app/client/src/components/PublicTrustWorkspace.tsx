import { useCallback, useEffect, useState } from 'react';
import {
  BadgeCheck,
  Flame,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { api } from '../api';
import type { Market, PublicStatsResponse } from '../types';
import { BrokerTierBadge } from './StatusBadges';

interface PublicTrustWorkspaceProps {
  market: Market;
  refreshSignal?: number;
}

export function PublicTrustWorkspace({ market, refreshSignal = 0 }: PublicTrustWorkspaceProps) {
  const [scope, setScope] = useState<Market | 'all'>(market);
  const [stats, setStats] = useState<PublicStatsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setScope(market);
  }, [market]);

  const loadStats = useCallback(async (selectedScope: Market | 'all') => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPublicStats(selectedScope);
      setStats(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load public transparency stats');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStats(scope);
  }, [scope, loadStats, refreshSignal]);

  return (
    <div className="space-y-6">
      {/* Transparency Guarantee Hero Banner */}
      <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-6 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="font-serif text-2xl font-medium tracking-tight text-[#F2EFE9] sm:text-3xl">
              Public Anti-Spam Trust Ledger
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#9CA6B4]">
              Project VEIL operates on a verifiable zero-data-sale guarantee. Buyer phone numbers never leave our isolated AES-256-GCM Privacy Vault, and broker ranking cannot be bought through sponsored listings.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#26303D] bg-[#0B0E11] p-1 text-xs">
              {(['all', 'cairo', 'dubai'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setScope(opt)}
                  className={`rounded-md px-3 py-1.5 font-medium capitalize transition-colors ${
                    scope === opt
                      ? 'bg-[#1B242F] text-[#F2EFE9]'
                      : 'text-[#8A95A5] hover:text-[#D5DDE8]'
                  }`}
                >
                  {opt === 'all' ? 'All Markets' : opt}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void loadStats(scope)}
              disabled={loading}
              className="rounded-lg border border-[#26303D] bg-[#0D1116] p-2 text-[#9CA6B4] hover:text-[#F2EFE9]"
              title="Refresh public ledger"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Zero Data Sale Strip */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#1B4A3B] bg-[#0D261F]/55 px-4 py-3 text-xs">
          <div className="flex items-center gap-2.5 text-[#C2F0DC]">
            <Lock className="h-4 w-4 shrink-0 text-[#18A874]" />
            <span>
              <strong>Zero-Data-Sale Guarantee:</strong>{' '}
              {stats?.zeroPiiGuarantee !== false
                ? 'Active — Core Brokerage Database stores zero buyer phone numbers, emails, or legal names.'
                : 'Audit check pending'}
            </span>
          </div>
          <span className="font-mono text-[11px] text-[#6BE1B5]">SPLIT-BRAIN ACTIVE</span>
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-[#5C1F25] bg-[#2B1215] px-4 py-3 text-sm text-[#F7B0B3]">
          {error}
        </div>
      )}

      {/* Live Counter Grid */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
          <div className="flex items-center justify-between text-xs text-[#9CA6B4]">
            <span>Spam Calls Blocked</span>
            <ShieldCheck className="h-4 w-4 text-[#18A874]" />
          </div>
          <div className="mt-3 font-mono text-3xl font-semibold tabular-nums text-[#F2EFE9]">
            {stats ? stats.spamCallsBlocked.toLocaleString('en-US') : '—'}
          </div>
          <p className="mt-2 text-xs text-[#7F8B9B]">
            Prevented through blind brief routing, quiet hours & proxy DIDs.
          </p>
        </div>

        <div className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
          <div className="flex items-center justify-between text-xs text-[#9CA6B4]">
            <span>Bridges Burned</span>
            <Flame className="h-4 w-4 text-[#E5484D]" />
          </div>
          <div className="mt-3 font-mono text-3xl font-semibold tabular-nums text-[#F2EFE9]">
            {stats ? stats.bridgesBurned.toLocaleString('en-US') : '—'}
          </div>
          <p className="mt-2 text-xs text-[#7F8B9B]">
            Proxy routes permanently destroyed in &lt;200ms upon buyer request.
          </p>
        </div>

        <div className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
          <div className="flex items-center justify-between text-xs text-[#9CA6B4]">
            <span>Bait-Flags Caught</span>
            <ShieldAlert className="h-4 w-4 text-[#E5A032]" />
          </div>
          <div className="mt-3 font-mono text-3xl font-semibold tabular-nums text-[#F2EFE9]">
            {stats ? stats.baitFlagsCaught.toLocaleString('en-US') : '—'}
          </div>
          <p className="mt-2 text-xs text-[#7F8B9B]">
            Unrealistic below-market teaser prices caught by the AI Proposal Auditor.
          </p>
        </div>

        <div className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
          <div className="flex items-center justify-between text-xs text-[#9CA6B4]">
            <span>Active Verified Brokers</span>
            <Users className="h-4 w-4 text-[#D4AF6A]" />
          </div>
          <div className="mt-3 font-mono text-3xl font-semibold tabular-nums text-[#F2EFE9]">
            {stats ? stats.activeVerifiedBrokers.toLocaleString('en-US') : '—'}
          </div>
          <p className="mt-2 text-xs text-[#7F8B9B]">
            GOEIC & DLD/RERA license-checked brokers competing strictly on merit.
          </p>
        </div>
      </section>

      {/* Verified Merit Broker Leaderboard */}
      <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-[#F2EFE9]">Verified Merit Broker Leaderboard</h3>
            <p className="mt-1 text-xs text-[#9CA6B4]">
              No sponsored slots or paid ad boosts. Brokers earn access to Silver & Gold verified buyers purely through quote accuracy, SLA speed, and zero poaching violations.
            </p>
          </div>
          <span className="font-mono text-xs text-[#8A95A5]">
            {stats?.leaderboard.length ?? 0} ranked brokers
          </span>
        </div>

        <div className="mt-5 overflow-x-auto rounded-lg border border-[#1E2732]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#1E2732] bg-[#0D1116] text-[#8A95A5]">
              <tr>
                <th className="px-4 py-3 font-medium">Rank</th>
                <th className="px-4 py-3 font-medium">Broker & Agency</th>
                <th className="px-4 py-3 font-medium">License</th>
                <th className="px-4 py-3 font-medium">Tier</th>
                <th className="px-4 py-3 font-medium">Merit Score</th>
                <th className="px-4 py-3 font-medium">Price Accuracy</th>
                <th className="px-4 py-3 font-medium">Avg SLA</th>
                <th className="px-4 py-3 font-medium">Closed Deals</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#18202A] bg-[#0B0E12]">
              {!stats || stats.leaderboard.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#7F8B9B]">
                    {loading ? 'Loading verified leaderboard...' : 'No active brokers found for this scope.'}
                  </td>
                </tr>
              ) : (
                stats.leaderboard.map((broker, idx) => (
                  <tr key={broker.id} className="transition-colors hover:bg-white/[0.02]">
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-sm font-semibold text-[#D4AF6A]">
                      #{String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-[#F2EFE9]">{broker.name}</div>
                      <div className="mt-0.5 text-[11px] text-[#8A95A5]">
                        {broker.agencyName} ({broker.market === 'cairo' ? 'Cairo' : 'Dubai'})
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#7BE3BC]">
                        <BadgeCheck className="h-3.5 w-3.5 text-[#18A874]" />
                        {broker.licenseAuthority} {broker.licenseNumber}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <BrokerTierBadge tier={broker.tier} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[#1C242E]">
                          <div
                            className="h-full rounded-full bg-[#18A874]"
                            style={{ width: `${Math.min(100, Math.max(0, broker.meritScore))}%` }}
                          />
                        </div>
                        <span className="font-mono font-semibold tabular-nums text-[#F2EFE9]">
                          {broker.meritScore}
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono tabular-nums text-[#53D8A8]">
                      {broker.accuracyRate}%
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono tabular-nums text-[#C7D0DC]">
                      {broker.responseSlaMinutes}m
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono tabular-nums text-[#F2EFE9]">
                      {broker.closedDeals}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
