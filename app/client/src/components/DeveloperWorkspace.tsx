import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  Building2,
  CheckCircle2,
  Lock,
  PhoneOff,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api } from '../api';
import type {
  DeveloperHeatmapResponse,
  DeveloperInventoryItem,
  DeveloperPartnerProfile,
  Market,
} from '../types';
import { formatMoney, formatPaymentMode } from '../utils/format';

interface DeveloperWorkspaceProps {
  partner: DeveloperPartnerProfile;
  market: Market;
  onDataMutated?: () => void;
}

const EASE_IOS = [0.22, 1, 0.36, 1] as const;

const INPUT_CLASS =
  'mt-1.5 w-full rounded-2xl bg-[#F4F2ED] px-3.5 py-2.5 text-sm text-[#141517] ring-1 ring-inset ring-black/[0.06] placeholder:text-[#8B8F97] transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#141517]/20';

export function DeveloperWorkspace({
  partner,
  market,
  onDataMutated,
}: DeveloperWorkspaceProps) {
  const [scope, setScope] = useState<Market | 'all'>(market);
  const [heatmap, setHeatmap] = useState<DeveloperHeatmapResponse | null>(null);
  const [inventory, setInventory] = useState<DeveloperInventoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Publish Verified Primary Release drawer
  const [showPublish, setShowPublish] = useState(false);
  const [pubMarket, setPubMarket] = useState<Market>(partner.market);
  const [pubProject, setPubProject] = useState(
    partner.market === 'cairo'
      ? 'Villette Sky Residences'
      : partner.market === 'riyadh'
        ? 'ROSHN SEDRA Phase 4'
        : 'Dubai Hills Golf Point',
  );
  const [pubDistrict, setPubDistrict] = useState(
    partner.market === 'cairo'
      ? 'New Cairo'
      : partner.market === 'riyadh'
        ? 'Hittin'
        : 'Dubai Hills',
  );
  const [pubUnitType, setPubUnitType] = useState(
    partner.market === 'riyadh' ? '4BR Villa' : '3BR Apartment',
  );
  const [pubAreaSqm, setPubAreaSqm] = useState(
    partner.market === 'cairo' ? 210 : partner.market === 'riyadh' ? 320 : 145,
  );
  const [pubPrice, setPubPrice] = useState(
    partner.market === 'cairo' ? 15500000 : partner.market === 'riyadh' ? 4350000 : 3350000,
  );
  const [pubDownPct, setPubDownPct] = useState(10);
  const [pubYears, setPubYears] = useState(partner.market === 'cairo' ? 8 : 5);
  const [pubDelivery, setPubDelivery] = useState(2028);
  const [pubUnits, setPubUnits] = useState(12);
  const [publishing, setPublishing] = useState(false);

  const loadData = useCallback(async (targetScope: Market | 'all') => {
    setLoading(true);
    setError(null);
    try {
      const [hmRes, invRes] = await Promise.all([
        api.getDeveloperHeatmap(targetScope),
        api.getDeveloperInventory(targetScope),
      ]);
      setHeatmap(hmRes);
      setInventory(invRes.inventory ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load developer intelligence.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(scope);
  }, [scope, loadData]);

  const handlePublishInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pubProject.trim() || !pubDistrict.trim()) return;
    setPublishing(true);
    setError(null);
    try {
      const res = await api.publishDeveloperInventory({
        developerName: partner.name.split('—')[0]?.trim() || partner.name,
        projectName: pubProject.trim(),
        market: pubMarket,
        district: pubDistrict.trim(),
        unitType: pubUnitType.trim(),
        areaSqm: Number(pubAreaSqm),
        officialPrice: Number(pubPrice),
        minDownPaymentPct: Number(pubDownPct),
        maxInstallmentYears: Number(pubYears),
        deliveryYear: Number(pubDelivery),
        unitsAvailable: Number(pubUnits),
      });
      setShowPublish(false);
      setNotice(
        `Verified primary release ${res.item.projectName} (${res.item.id}) published to official pricing oracle.`,
      );
      await loadData(scope);
      onDataMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish official inventory.');
    } finally {
      setPublishing(false);
    }
  };

  const maxPower = Math.max(
    1,
    ...(heatmap?.clusters.map((c) => c.totalBuyingPower) ?? [1]),
  );

  return (
    <div className="space-y-6 pb-8">
      {/* Status Notifications */}
      <AnimatePresence>
        {notice && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            role="status"
            className="flex items-center justify-between gap-3 rounded-2xl bg-[#ECFDF5] px-4 py-3 text-xs font-medium text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/20"
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#0E8A5F]" />
              {notice}
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notification"
              className="rounded-full p-1 hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#991B1B] ring-1 ring-inset ring-[#D92D20]/20"
        >
          {error}
        </div>
      )}

      {/* Partner Header Card */}
      <section className="ios-card rounded-[28px] p-6 sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-[#0E8A5F]/10 px-3 py-1 text-xs font-semibold text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/20">
              <ShieldCheck className="h-3.5 w-3.5" />
              Zero-PII Verified Demand Intelligence • {partner.tier}
            </div>
            <h1 className="mt-3 font-editorial text-3xl font-medium tracking-tight text-[#141517]">
              {partner.name}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#686C74]">
              Aggregated real-time buyer demand heatmaps powered by financially vetted briefs.
              Individual buyer identities, IDs, and phone numbers are cryptographically excluded.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Filter developer demand by city"
              className="inline-flex rounded-full bg-[#141517]/[0.05] p-1 text-xs"
            >
              {(['all', 'cairo', 'dubai', 'riyadh'] as const).map((opt) => {
                const active = scope === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setScope(opt)}
                    className={`relative rounded-full px-3.5 py-1.5 font-semibold transition-colors ${
                      active ? 'text-[#141517]' : 'text-[#686C74] hover:text-[#141517]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="devScopePill"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-full bg-white shadow-ios-sm"
                      />
                    )}
                    <span className="relative z-10 capitalize">
                      {opt === 'all' ? 'All Markets' : opt}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void loadData(scope)}
              disabled={loading}
              aria-label="Refresh developer demand heatmap"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F2ED] text-[#4E525A] ring-1 ring-inset ring-black/[0.06] hover:bg-[#EAE7DF]"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </section>

      {/* 4 Airy B2B Demand Summary Tiles */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Active Demand Clusters',
            value: heatmap ? String(heatmap.summary.clustersCount) : '—',
            caption: 'Micro-districts with live verified buyer briefs',
            bar: 'bg-[#141517]',
          },
          {
            label: 'Structured Buyer Briefs',
            value: heatmap ? String(heatmap.summary.totalActiveBriefs) : '—',
            caption: 'AI-parsed budget, down payment & delivery horizon',
            bar: 'bg-[#0E8A5F]',
          },
          {
            label: 'Silver / Gold Verified',
            value: heatmap ? `${heatmap.summary.verifiedIntentSharePct}%` : '—',
            caption: 'Share backed by refundable hold or blind bank band',
            bar: 'bg-[#B68938]',
          },
          {
            label: 'Zero-Phone Ghost Buyers',
            value: heatmap ? `${heatmap.summary.zeroPhoneAdoptionPct}%` : '—',
            caption: 'High-privacy buyers reached exclusively via BeitEznak',
            bar: 'bg-[#0E8A5F]',
          },
        ].map((kpi) => (
          <article key={kpi.label} className="ios-card rounded-[24px] p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <span className={`h-[3px] w-4 rounded-full ${kpi.bar}`} />
              <span className="text-xs font-medium text-[#686C74]">{kpi.label}</span>
            </div>
            <div className="mt-3 text-3xl font-semibold tracking-tight tabular-nums text-[#141517]">
              {kpi.value}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#686C74]">{kpi.caption}</p>
          </article>
        ))}
      </section>

      {/* Zero-PII Demand Heatmap Matrix */}
      <section className="ios-card overflow-hidden rounded-[28px]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-6 py-5 sm:px-7">
          <div>
            <h2 className="flex items-center gap-2 font-editorial text-2xl font-medium text-[#141517]">
              <BarChart3 className="h-5 w-5 text-[#0E8A5F]" />
              Live District Demand Heatmap
            </h2>
            <p className="mt-1 text-xs text-[#686C74]">
              Real-time unmet purchasing power by district, unit class, and financing structure.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0E8A5F]/10 px-3 py-1 text-xs font-semibold text-[#0B6E4B]">
            <Lock className="h-3.5 w-3.5" />
            Zero Buyer IDs / Zero PII
          </span>
        </div>

        <div className="divide-y divide-black/[0.05] px-6 py-2 sm:px-7">
          {heatmap && heatmap.clusters.length > 0 ? (
            heatmap.clusters.map((cluster, idx) => {
              const barPct = Math.max(
                14,
                Math.round((cluster.totalBuyingPower / maxPower) * 100),
              );
              return (
                <motion.div
                  key={`${cluster.market}-${cluster.district}-${cluster.unitType}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.32, delay: idx * 0.04, ease: EASE_IOS }}
                  className="py-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#F4F2ED] px-2.5 py-0.5 text-[11px] font-semibold uppercase text-[#4E525A]">
                          {cluster.market}
                        </span>
                        <h3 className="text-base font-semibold text-[#141517]">
                          {cluster.district} · {cluster.unitType}
                        </h3>
                        {cluster.zeroPhoneSharePct > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#0E8A5F]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0B6E4B]">
                            <PhoneOff className="h-3 w-3" />
                            {cluster.zeroPhoneSharePct}% Zero-Phone
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#686C74]">
                        <span className="tabular-nums">
                          Target Band: {formatMoney(cluster.avgBudgetMin, cluster.currency)} –{' '}
                          {formatMoney(cluster.avgBudgetMax, cluster.currency)}
                        </span>
                        <span>Preferred: {formatPaymentMode(cluster.dominantPaymentMode)}</span>
                        <span className="tabular-nums">
                          Avg Horizon: {cluster.avgTimelineDays} days
                        </span>
                        <span className="tabular-nums">
                          AI Clarity: {cluster.avgClarityScore}/100
                        </span>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-xs font-medium text-[#686C74]">
                        Aggregate Verified Demand
                      </div>
                      <div className="mt-0.5 text-xl font-semibold tabular-nums text-[#141517]">
                        {formatMoney(cluster.totalBuyingPower, cluster.currency)}
                      </div>
                      <div className="mt-1 flex items-center justify-end gap-1.5 text-[11px] font-semibold">
                        {cluster.goldCount > 0 && (
                          <span className="rounded-full bg-[#B68938]/15 px-2 py-0.5 text-[#8A631D]">
                            {cluster.goldCount} Gold
                          </span>
                        )}
                        {cluster.silverCount > 0 && (
                          <span className="rounded-full bg-[#0E8A5F]/12 px-2 py-0.5 text-[#0B6E4B]">
                            {cluster.silverCount} Silver
                          </span>
                        )}
                        {cluster.explorerCount > 0 && (
                          <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[#4E525A]">
                            {cluster.explorerCount} Explorer
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Calm Heatmap Bar */}
                  <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-[#F4F2ED]">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${barPct}%` }}
                      transition={{ duration: 0.65, ease: EASE_IOS }}
                      className="h-full rounded-full bg-gradient-to-r from-[#0E8A5F] to-[#B68938]"
                    />
                  </div>
                </motion.div>
              );
            })
          ) : (
            <div className="py-10 text-center text-sm text-[#686C74]">
              No active demand briefs recorded in this city yet.
            </div>
          )}
        </div>
      </section>

      {/* Verified Primary Developer Inventory Oracle */}
      <section className="ios-card overflow-hidden rounded-[28px]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-6 py-5 sm:px-7">
          <div>
            <h2 className="flex items-center gap-2 font-editorial text-2xl font-medium text-[#141517]">
              <Building2 className="h-5 w-5 text-[#B68938]" />
              Official Primary Inventory Oracle
            </h2>
            <p className="mt-1 text-xs text-[#686C74]">
              Verified developer price lists powering BeitEznak&apos;s AI Bait-Price Auditor.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPublish((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#141517] px-4 py-2 text-xs font-semibold text-white shadow-ios-sm transition-colors hover:bg-[#23252A]"
          >
            {showPublish ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{showPublish ? 'Close' : 'Publish Verified Release'}</span>
          </button>
        </div>

        <AnimatePresence initial={false}>
          {showPublish && (
            <motion.form
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.28, ease: EASE_IOS }}
              onSubmit={handlePublishInventory}
              className="overflow-hidden border-b border-black/[0.06] bg-[#FAF9F6]"
            >
              <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-xs font-medium text-[#4E525A]">Market</label>
                  <select
                    value={pubMarket}
                    onChange={(e) => setPubMarket(e.target.value as Market)}
                    className={INPUT_CLASS}
                  >
                    <option value="cairo">Cairo (EGP)</option>
                    <option value="dubai">Dubai (AED)</option>
                    <option value="riyadh">Riyadh (SAR)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4E525A]">Project Name</label>
                  <input
                    required
                    value={pubProject}
                    onChange={(e) => setPubProject(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4E525A]">District</label>
                  <input
                    required
                    value={pubDistrict}
                    onChange={(e) => setPubDistrict(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4E525A]">Unit Type</label>
                  <input
                    required
                    value={pubUnitType}
                    onChange={(e) => setPubUnitType(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4E525A]">Area (sqm)</label>
                  <input
                    type="number"
                    min={40}
                    required
                    value={pubAreaSqm}
                    onChange={(e) => setPubAreaSqm(Number(e.target.value))}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4E525A]">
                    Official Price ({pubMarket === 'dubai' ? 'AED' : 'EGP'})
                  </label>
                  <input
                    type="number"
                    min={100000}
                    required
                    value={pubPrice}
                    onChange={(e) => setPubPrice(Number(e.target.value))}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4E525A]">
                    Min Down Payment % / Max Years
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={pubDownPct}
                      onChange={(e) => setPubDownPct(Number(e.target.value))}
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={pubYears}
                      onChange={(e) => setPubYears(Number(e.target.value))}
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4E525A]">
                    Delivery Year / Units
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={2025}
                      max={2040}
                      value={pubDelivery}
                      onChange={(e) => setPubDelivery(Number(e.target.value))}
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                    <input
                      type="number"
                      min={1}
                      value={pubUnits}
                      onChange={(e) => setPubUnits(Number(e.target.value))}
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                </div>
              </div>
              <div className="flex justify-end px-6 pb-5">
                <button
                  type="submit"
                  disabled={publishing}
                  className="rounded-full bg-[#0E8A5F] px-5 py-2.5 text-xs font-semibold text-white shadow-ios-sm hover:bg-[#0B734F] disabled:opacity-50"
                >
                  {publishing ? 'Publishing…' : 'Publish to Official Pricing Oracle'}
                </button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-2 lg:grid-cols-3 sm:p-7">
          {inventory.map((item) => (
            <article
              key={item.id}
              className="rounded-[22px] bg-[#FAF9F6] p-5 ring-1 ring-inset ring-black/[0.06]"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                <span className="text-[#0B6E4B]">{item.developerName}</span>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-[#4E525A] ring-1 ring-black/[0.06] tabular-nums">
                  {item.unitsAvailable} units
                </span>
              </div>
              <h3 className="mt-2 font-editorial text-lg font-medium text-[#141517]">
                {item.projectName}
              </h3>
              <p className="text-xs text-[#686C74]">
                {item.district} · {item.unitType} · {item.areaSqm} sqm
              </p>
              <div className="mt-4 flex items-baseline justify-between border-t border-black/[0.05] pt-3">
                <span className="text-base font-semibold tabular-nums text-[#141517]">
                  {formatMoney(item.officialPrice, item.currency)}
                </span>
                <span className="text-[11px] text-[#686C74] tabular-nums">
                  {item.minDownPaymentPct}% down · {item.maxInstallmentYears}y · {item.deliveryYear}
                </span>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
