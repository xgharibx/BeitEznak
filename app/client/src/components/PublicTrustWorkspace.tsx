import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { BadgeCheck, RefreshCw } from 'lucide-react';
import { api } from '../api';
import type { Broker, Market, PublicStatsResponse } from '../types';
import { BrokerTierBadge } from './StatusBadges';

interface PublicTrustWorkspaceProps {
  market: Market;
  refreshSignal?: number;
  embedded?: boolean;
}

const EASE_APPLE = [0.22, 1, 0.36, 1] as const;

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.06, delayChildren: 0.04 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.42, ease: EASE_APPLE },
  },
};

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function formatAuthorityLabel(authority: Broker['licenseAuthority']): string {
  if (authority === 'DLD_RERA') return 'DLD RERA';
  if (authority === 'REGA_FAL') return 'REGA FAL';
  return 'GOEIC';
}

function RankMedallion({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span
        aria-label="Rank 1"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#B68938]/15 text-xs font-semibold tabular-nums text-[#8A631D] ring-1 ring-inset ring-[#B68938]/35"
      >
        01
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span
        aria-label="Rank 2"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#141517]/[0.07] text-xs font-semibold tabular-nums text-[#363940] ring-1 ring-inset ring-black/10"
      >
        02
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span
        aria-label="Rank 3"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#A87143]/12 text-xs font-semibold tabular-nums text-[#7C4F28] ring-1 ring-inset ring-[#A87143]/25"
      >
        03
      </span>
    );
  }
  return (
    <span
      aria-label={`Rank ${rank}`}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F4F2ED] text-xs font-medium tabular-nums text-[#686C74]"
    >
      {String(rank).padStart(2, '0')}
    </span>
  );
}

export function PublicTrustWorkspace({
  market,
  refreshSignal = 0,
  embedded = false,
}: PublicTrustWorkspaceProps) {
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
      setError(err instanceof Error ? err.message : 'Unable to load public transparency ledger.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStats(scope);
  }, [scope, loadStats, refreshSignal]);

  const kpis = [
    {
      key: 'spam',
      label: 'Spam Calls Blocked',
      value: stats ? stats.spamCallsBlocked.toLocaleString('en-US') : '—',
      caption: 'Stopped via blind brief routing, quiet hours, and disposable local proxy lines.',
      barColor: 'bg-[#0E8A5F]',
    },
    {
      key: 'burned',
      label: 'Bridges Severed',
      value: stats ? stats.bridgesBurned.toLocaleString('en-US') : '—',
      caption: 'Masked switchboard routes permanently destroyed in under 200ms on buyer request.',
      barColor: 'bg-[#D92D20]',
    },
    {
      key: 'bait',
      label: 'Bait Prices Caught',
      value: stats ? stats.baitFlagsCaught.toLocaleString('en-US') : '—',
      caption: 'Unrealistic teaser quotes flagged automatically by the AI Proposal Auditor.',
      barColor: 'bg-[#B68938]',
    },
    {
      key: 'advisors',
      label: 'Verified Licensed Advisors',
      value: stats ? stats.activeVerifiedBrokers.toLocaleString('en-US') : '—',
      caption: 'GOEIC, DLD RERA, and REGA FAL credentialed advisors competing strictly on verified merit.',
      barColor: 'bg-[#141517]',
    },
  ];

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-6 sm:space-y-8"
    >
      {/* Full-Bleed Architectural Privacy Hero (or compact header bar when embedded in LandingView) */}
      {embedded ? (
        <motion.div
          variants={itemVariants}
          className="flex flex-wrap items-end justify-between gap-4 pt-2"
        >
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#0E8A5F]/10 px-3 py-1 text-xs font-semibold text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/20">
              <span
                className={`h-2 w-2 rounded-full ${
                  stats?.zeroPiiGuarantee !== false ? 'bg-[#0E8A5F]' : 'bg-[#B68938]'
                }`}
              />
              Live Public Trust Ledger
            </div>
            <h2 className="mt-3 font-editorial text-2xl font-medium leading-tight tracking-tight text-[#141517] sm:text-3xl">
              Privacy you don&apos;t have to take on faith.
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#686C74]">
              Real-time anti-spam telemetry and licensed advisor merit rankings across Cairo, Dubai, and Riyadh.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Filter public trust ledger by market"
              className="inline-flex rounded-full bg-[#141517]/[0.06] p-1 text-xs"
            >
              {(['all', 'cairo', 'dubai', 'riyadh'] as const).map((opt) => {
                const active = scope === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setScope(opt)}
                    className={`relative rounded-full px-3.5 py-1.5 font-semibold transition-colors ${
                      active ? 'text-[#141517]' : 'text-[#5C6068] hover:text-[#141517]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="trustScopePillEmbedded"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-full bg-white shadow-ios-sm"
                      />
                    )}
                    <span className="relative z-10">
                      {opt === 'all'
                        ? 'All Markets'
                        : opt === 'cairo'
                          ? 'Cairo'
                          : opt === 'riyadh'
                            ? 'Riyadh'
                            : 'Dubai'}
                    </span>
                  </button>
                );
              })}
            </div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => void loadStats(scope)}
              disabled={loading}
              title="Refresh live transparency ledger"
              aria-label="Refresh live transparency ledger"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#141517] shadow-ios-sm ring-1 ring-black/[0.06] transition-opacity hover:opacity-85 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </motion.button>
          </div>
        </motion.div>
      ) : (
        <motion.section
          variants={itemVariants}
          className="relative flex min-h-[380px] flex-col justify-between overflow-hidden rounded-[28px] shadow-ios-lg ring-1 ring-black/[0.06] sm:min-h-[430px]"
        >
          <img
            src="/images/sanctuary-hero.jpg"
            alt="Sunlit architectural courtyard representing BeitEznak client privacy"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#141517]/55 via-[#141517]/15 to-[#141517]/20"
          />

          {/* Quiet Top Status Strip */}
          <div className="relative z-10 flex items-center justify-between gap-3 p-5 sm:p-7">
            <div className="ios-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#141517]">
              <span
                className={`h-2 w-2 rounded-full ${
                  stats?.zeroPiiGuarantee !== false ? 'bg-[#0E8A5F]' : 'bg-[#B68938]'
                }`}
              />
              {stats?.zeroPiiGuarantee !== false
                ? 'Zero-Data-Sale Guarantee Verified'
                : 'Verification Check Pending'}
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => void loadStats(scope)}
              disabled={loading}
              title="Refresh live transparency ledger"
              aria-label="Refresh live transparency ledger"
              className="ios-glass inline-flex h-9 w-9 items-center justify-center rounded-full text-[#141517] transition-opacity hover:opacity-85 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </motion.button>
          </div>

          {/* Translucent Alabaster-Glass Editorial Bottom Overlay */}
          <div className="relative z-10 m-4 rounded-[22px] p-5 ios-glass sm:m-6 sm:p-7">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl">
                <h1 className="font-editorial text-3xl font-medium leading-[1.12] tracking-tight text-[#141517] sm:text-[42px]">
                  Privacy you don&apos;t have to take on faith.
                </h1>
                <p className="mt-2.5 text-sm leading-relaxed text-[#4E525A]">
                  Your phone number never leaves BeitEznak&apos;s isolated AES-256-GCM Privacy Vault.
                  Licensed advisors earn access to verified buyers strictly through honest pricing,
                  fast response times, and spotless compliance.
                </p>
              </div>

              {/* iOS Segmented Scope Switcher */}
              <div
                role="group"
                aria-label="Filter public trust ledger by market"
                className="inline-flex shrink-0 self-start rounded-full bg-[#141517]/[0.06] p-1 text-xs lg:self-end"
              >
                {(['all', 'cairo', 'dubai', 'riyadh'] as const).map((opt) => {
                  const active = scope === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setScope(opt)}
                      className={`relative rounded-full px-3.5 py-1.5 font-semibold transition-colors ${
                        active ? 'text-[#141517]' : 'text-[#5C6068] hover:text-[#141517]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="trustScopePill"
                          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                          className="absolute inset-0 rounded-full bg-white shadow-ios-sm"
                        />
                      )}
                      <span className="relative z-10">
                        {opt === 'all'
                          ? 'All Markets'
                          : opt === 'cairo'
                            ? 'Cairo'
                            : opt === 'riyadh'
                              ? 'Riyadh'
                              : 'Dubai'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </motion.section>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] ring-1 ring-inset ring-[#D92D20]/20"
        >
          {error}
        </div>
      )}

      {/* 4 Airy Calm Editorial KPI Stat Tiles */}
      <motion.section
        variants={containerVariants}
        aria-label="Live anti-spam protection counters"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {kpis.map((kpi) => (
          <motion.article
            key={kpi.key}
            variants={itemVariants}
            className="ios-card flex flex-col justify-between rounded-[24px] p-6 sm:p-7"
          >
            <div>
              <div className="flex items-center gap-2.5">
                <span className={`h-[3px] w-5 rounded-full ${kpi.barColor}`} aria-hidden="true" />
                <h2 className="text-[13px] font-medium text-[#686C74]">{kpi.label}</h2>
              </div>
              <div className="mt-4 text-4xl font-semibold tracking-tight tabular-nums text-[#141517] sm:text-[42px]">
                {kpi.value}
              </div>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-[#686C74]">{kpi.caption}</p>
          </motion.article>
        ))}
      </motion.section>

      {/* Editorial Verified Advisor Leaderboard */}
      <motion.section variants={itemVariants} className="ios-card overflow-hidden rounded-[28px]">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-black/[0.06] px-6 py-6 sm:px-8">
          <div className="max-w-2xl">
            <h2 className="font-editorial text-2xl font-medium tracking-tight text-[#141517] sm:text-[28px]">
              Verified Advisor Leaderboard
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#686C74]">
              No sponsored slots or paid ad boosts. Advisors are ranked transparently on quote
              accuracy, response speed, and zero contact-poaching strikes.
            </p>
          </div>

          <span className="inline-flex items-center rounded-full bg-[#F4F2ED] px-3.5 py-1.5 text-xs font-semibold tabular-nums text-[#4E525A] ring-1 ring-inset ring-black/[0.05]">
            {stats?.leaderboard.length ?? 0} ranked advisors
          </span>
        </div>

        {/* Desktop Column Labels */}
        <div className="hidden grid-cols-12 items-center gap-4 border-b border-black/[0.05] bg-[#FAF9F6] px-8 py-3 text-xs font-medium text-[#686C74] md:grid">
          <div className="col-span-4">Advisor &amp; Agency</div>
          <div className="col-span-2">Regulatory License</div>
          <div className="col-span-2">Tier</div>
          <div className="col-span-2">Merit Score</div>
          <div className="col-span-1 text-right">SLA</div>
          <div className="col-span-1 text-right">Accuracy</div>
        </div>

        {!stats || stats.leaderboard.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-[#686C74]">
            {loading
              ? 'Loading verified advisor rankings...'
              : 'No active verified advisors found for this market scope.'}
          </div>
        ) : (
          <div className="divide-y divide-black/[0.05]">
            {stats.leaderboard.map((broker, idx) => {
              const rank = idx + 1;
              const meritPct = Math.min(100, Math.max(0, broker.meritScore));
              return (
                <motion.div
                  key={broker.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.32, delay: idx * 0.04, ease: EASE_APPLE }}
                  className="grid grid-cols-1 gap-4 px-6 py-5 transition-colors hover:bg-[#FAF9F6]/80 sm:px-8 md:grid-cols-12 md:items-center"
                >
                  {/* Rank + Advisor Identity */}
                  <div className="flex items-center gap-3.5 md:col-span-4">
                    <RankMedallion rank={rank} />
                    <div
                      aria-hidden="true"
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                        broker.tier === 'elite'
                          ? 'bg-[#141517] text-[#F6E3B4]'
                          : 'bg-[#F4F2ED] text-[#141517] ring-1 ring-inset ring-black/[0.06]'
                      }`}
                    >
                      {getInitials(broker.name)}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-[#141517]">
                        {broker.name}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-[#686C74]">
                        {broker.agencyName} (
                        {broker.market === 'cairo'
                          ? 'Cairo'
                          : broker.market === 'riyadh'
                            ? 'Riyadh'
                            : 'Dubai'}
                        )
                      </div>
                    </div>
                  </div>

                  {/* License Badge */}
                  <div className="flex items-center md:col-span-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0E8A5F]/10 px-2.5 py-1 text-xs font-medium tabular-nums text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/20">
                      <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-[#0E8A5F]" />
                      <span className="truncate">
                        {formatAuthorityLabel(broker.licenseAuthority)} {broker.licenseNumber}
                      </span>
                    </span>
                  </div>

                  {/* Tier */}
                  <div className="flex items-center gap-2 md:col-span-2">
                    <BrokerTierBadge tier={broker.tier} />
                  </div>

                  {/* Merit Score Progress Bar */}
                  <div className="md:col-span-2">
                    <div className="flex items-center justify-between gap-2 md:justify-start">
                      <span className="text-xs text-[#686C74] md:hidden">Merit Score</span>
                      <div className="flex flex-1 items-center gap-2.5">
                        <div className="h-2 w-full max-w-[110px] overflow-hidden rounded-full bg-[#ECE9E1]">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${meritPct}%` }}
                            transition={{ duration: 0.65, delay: 0.1 + idx * 0.04, ease: EASE_APPLE }}
                            className={`h-full rounded-full ${
                              broker.tier === 'elite' ? 'bg-[#B68938]' : 'bg-[#0E8A5F]'
                            }`}
                          />
                        </div>
                        <span className="text-sm font-semibold tabular-nums text-[#141517]">
                          {broker.meritScore}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* SLA & Accuracy */}
                  <div className="flex items-center justify-between gap-4 text-xs md:col-span-2 md:grid md:grid-cols-2 md:gap-4">
                    <div className="flex items-center gap-2 md:block md:text-right">
                      <span className="text-[#686C74] md:hidden">Response SLA</span>
                      <span className="text-sm font-medium tabular-nums text-[#141517]">
                        {broker.responseSlaMinutes}m
                      </span>
                    </div>
                    <div className="flex items-center gap-2 md:block md:text-right">
                      <span className="text-[#686C74] md:hidden">Accuracy</span>
                      <span className="text-sm font-semibold tabular-nums text-[#0E8A5F]">
                        {broker.accuracyRate}%
                      </span>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </motion.section>
    </motion.div>
  );
}
