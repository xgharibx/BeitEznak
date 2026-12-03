import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  BadgeCheck,
  Briefcase,
  Building2,
  CheckCircle2,
  CreditCard,
  FilePlus2,
  MessageSquare,
  PhoneCall,
  PhoneOff,
  QrCode,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Star,
  Wallet,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type {
  AgencyComplianceSummary,
  Broker,
  BrokerBillingResponse,
  BrokerPlanKey,
  DemandBrief,
  DeveloperInventoryItem,
  DoubleBlindReview,
  LicenseAuthority,
  Market,
  MaskedCallResponse,
  MaskedSession,
  Proposal,
  Viewing,
} from '../types';
import {
  formatExactMoney,
  formatMoney,
  formatPaymentMode,
  formatTimestamp,
  getCurrencyForMarket,
} from '../utils/format';
import {
  BaitFlagBadge,
  BrokerTierBadge,
  IntentTierBadge,
  SessionStatusBadge,
} from './StatusBadges';
import { MaskedCallSheet, type CallSheetState } from './ios/MaskedCallSheet';

interface BrokerWorkspaceProps {
  authenticatedBrokerId: string;
  market: Market;
  onDataMutated?: () => void;
}

type BrokerTab = 'feed' | 'channels' | 'billing';

const EASE_APPLE = [0.22, 1, 0.36, 1] as const;

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function formatAuthorityLabel(authority: LicenseAuthority): string {
  if (authority === 'DLD_RERA') return 'DLD RERA';
  if (authority === 'REGA_FAL') return 'REGA FAL';
  return 'GOEIC';
}

function MeritScoreRing({ score, tier }: { score: number; tier: Broker['tier'] }) {
  const clamped = Math.min(100, Math.max(0, score));
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const strokeColor = tier === 'elite' ? '#B68938' : '#0E8A5F';

  return (
    <div className="flex items-center gap-2.5" title={`Merit Score ${clamped} out of 100`}>
      <div className="relative flex h-11 w-11 items-center justify-center">
        <svg className="h-11 w-11 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
          <circle
            cx="22"
            cy="22"
            r={radius}
            fill="none"
            stroke="#EAE6DD"
            strokeWidth="3.2"
          />
          <motion.circle
            cx="22"
            cy="22"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.7, ease: EASE_APPLE }}
          />
        </svg>
        <span className="absolute text-xs font-semibold tabular-nums text-[#141517]">
          {clamped}
        </span>
      </div>
      <div className="hidden leading-tight sm:block">
        <div className="text-[11px] font-medium text-[#686C74]">Merit</div>
        <div className="text-xs font-semibold tabular-nums text-[#141517]">{clamped}/100</div>
      </div>
    </div>
  );
}

const INPUT_CLASS =
  'mt-1.5 w-full rounded-2xl bg-[#F4F2ED] px-3.5 py-2.5 text-sm text-[#141517] ring-1 ring-inset ring-black/[0.06] placeholder:text-[#8B8F97] transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#141517]/20';

export function BrokerWorkspace({
  authenticatedBrokerId,
  market,
  onDataMutated,
}: BrokerWorkspaceProps) {
  const selectedBrokerId = authenticatedBrokerId;

  // Feed data
  const [activeBroker, setActiveBroker] = useState<Broker | null>(null);
  const [briefs, setBriefs] = useState<DemandBrief[]>([]);
  const [sessions, setSessions] = useState<MaskedSession[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(false);

  const [tab, setTab] = useState<BrokerTab>('feed');

  // Submit Blind Proposal form
  const offerPanelRef = useRef<HTMLElement | null>(null);
  const [targetBriefId, setTargetBriefId] = useState<string>('');
  const [propProject, setPropProject] = useState(
    market === 'cairo' ? 'Mountain View iCity' : 'Park Heights — Dubai Hills',
  );
  const [propDistrict, setPropDistrict] = useState(
    market === 'cairo' ? 'New Cairo' : 'Dubai Hills',
  );
  const [propUnitType, setPropUnitType] = useState('3BR Apartment');
  const [propAreaSqm, setPropAreaSqm] = useState(175);
  const [propTotalPrice, setPropTotalPrice] = useState(market === 'cairo' ? 13200000 : 2950000);
  const [propDownPayment, setPropDownPayment] = useState(market === 'cairo' ? 2000000 : 600000);
  const [propYears, setPropYears] = useState(8);
  const [propMaintenancePct, setPropMaintenancePct] = useState(8);
  const [propDeliveryYear, setPropDeliveryYear] = useState(2028);
  const [propNotes, setPropNotes] = useState(
    'Corner garden-facing stack directly from developer inventory with verified payment schedule.',
  );
  const [submittingProp, setSubmittingProp] = useState(false);
  const [lastSubmittedProposal, setLastSubmittedProposal] = useState<Proposal | null>(null);
  const [lastSubmissionRedacted, setLastSubmissionRedacted] = useState(false);

  // Active broker channel detail
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<MaskedSession | null>(null);
  const [sessionViewing, setSessionViewing] = useState<Viewing | null>(null);
  const [sessionReview, setSessionReview] = useState<DoubleBlindReview | null>(null);
  const [loadingSession, setLoadingSession] = useState(false);

  // Broker chat & Masked Call Sheet
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [redialing, setRedialing] = useState(false);
  const [callSheet, setCallSheet] = useState<CallSheetState | null>(null);
  const [callReceipt, setCallReceipt] = useState<
    | { kind: 'connected'; data: MaskedCallResponse }
    | { kind: 'rejected'; status: number; code?: string; error: string }
    | null
  >(null);
  const [checkingInBroker, setCheckingInBroker] = useState(false);

  // Broker Double-Blind Review
  const [reviewScore, setReviewScore] = useState(5);
  const [reviewClearReq, setReviewClearReq] = useState(true);
  const [reviewRespectful, setReviewRespectful] = useState(true);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const [banner, setBanner] = useState<{ tone: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // Phase 2: Broker Compliance SaaS Billing & 48h Commission Advance Wallet
  const [billing, setBilling] = useState<BrokerBillingResponse | null>(null);
  const [loadingBilling, setLoadingBilling] = useState(false);
  const [updatingPlanKey, setUpdatingPlanKey] = useState<BrokerPlanKey | null>(null);
  const [advancingCertId, setAdvancingCertId] = useState<string | null>(null);

  // Phase 3: Verified Developer Oracle Pull & Agency Compliance Radar
  const [oracleInventory, setOracleInventory] = useState<DeveloperInventoryItem[]>([]);
  const [agencyRadar, setAgencyRadar] = useState<AgencyComplianceSummary | null>(null);

  const activeMarket: Market = activeBroker?.market ?? market;
  const currency = getCurrencyForMarket(activeMarket);

  useEffect(() => {
    setPropProject(
      activeMarket === 'cairo'
        ? 'Mountain View iCity'
        : activeMarket === 'riyadh'
          ? 'ROSHN SEDRA Phase 3'
          : 'Park Heights — Dubai Hills',
    );
    setPropDistrict(
      activeMarket === 'cairo'
        ? 'New Cairo'
        : activeMarket === 'riyadh'
          ? 'Hittin'
          : 'Dubai Hills',
    );
    setPropUnitType(activeMarket === 'riyadh' ? '4BR Villa' : '3BR Apartment');
    setPropAreaSqm(activeMarket === 'riyadh' ? 320 : 175);
    setPropTotalPrice(
      activeMarket === 'cairo' ? 13200000 : activeMarket === 'riyadh' ? 4200000 : 2950000,
    );
    setPropDownPayment(
      activeMarket === 'cairo' ? 2000000 : activeMarket === 'riyadh' ? 840000 : 600000,
    );
    setLastSubmittedProposal(null);
    setLastSubmissionRedacted(false);
    setSelectedSessionId(null);
    setActiveSession(null);
    setCallSheet(null);
    setCallReceipt(null);
  }, [activeMarket, authenticatedBrokerId]);

  const loadBrokerFeed = useCallback(async (brokerId: string) => {
    if (!brokerId) return;
    setLoadingFeed(true);
    try {
      const [res, oracleRes, radarRes] = await Promise.all([
        api.getBrokerFeed(brokerId),
        api.getBrokerOracleInventory(brokerId).catch(() => null),
        api.getBrokerAgencyRadar(brokerId).catch(() => null),
      ]);
      setBriefs(res.briefs ?? []);
      setSessions(res.sessions ?? []);
      setProposals(res.proposals ?? []);
      if (res.broker) setActiveBroker(res.broker);
      if (oracleRes) setOracleInventory(oracleRes.inventory ?? []);
      if (radarRes) setAgencyRadar(radarRes.agencyRadar ?? null);

      setTargetBriefId((prev) => {
        if (prev && res.briefs.some((b) => b.id === prev)) return prev;
        return res.briefs[0]?.id ?? '';
      });
      setSelectedSessionId((prev) => {
        if (prev && res.sessions.some((s) => s.id === prev)) return prev;
        return res.sessions[0]?.id ?? null;
      });
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to load advisor demand feed.',
      });
    } finally {
      setLoadingFeed(false);
    }
  }, []);

  useEffect(() => {
    if (selectedBrokerId) {
      void loadBrokerFeed(selectedBrokerId);
    }
  }, [selectedBrokerId, loadBrokerFeed]);

  const loadBrokerBilling = useCallback(async (brokerId: string) => {
    if (!brokerId) return;
    setLoadingBilling(true);
    try {
      const res = await api.getBrokerBilling(brokerId);
      setBilling(res);
    } catch {
      // Optional lazy fetch
    } finally {
      setLoadingBilling(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'billing' && selectedBrokerId) {
      void loadBrokerBilling(selectedBrokerId);
    }
  }, [tab, selectedBrokerId, loadBrokerBilling]);

  const handleSelectPlan = async (planKey: BrokerPlanKey) => {
    if (!selectedBrokerId) return;
    setUpdatingPlanKey(planKey);
    try {
      const res = await api.updateBrokerPlan(selectedBrokerId, { planKey });
      await loadBrokerBilling(selectedBrokerId);
      setBanner({
        tone: 'ok',
        text: `Active compliance seat updated to ${res.subscription.planLabel} (${res.subscription.maskedMinutesIncluded} masked DID minutes/mo).`,
      });
      onDataMutated?.();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to switch seat subscription.',
      });
    } finally {
      setUpdatingPlanKey(null);
    }
  };

  const handleRequestAdvance = async (certId: string) => {
    if (!selectedBrokerId) return;
    setAdvancingCertId(certId);
    try {
      const res = await api.requestCommissionAdvance(selectedBrokerId, certId);
      await loadBrokerBilling(selectedBrokerId);
      setBanner({
        tone: 'ok',
        text: `48-Hour Commission Advance approved (${formatMoney(res.advance.netDisbursementAmount, res.advance.currency)} net payout for ${certId}).`,
      });
      onDataMutated?.();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to request 48-hour advance.',
      });
    } finally {
      setAdvancingCertId(null);
    }
  };

  const loadSessionDetail = useCallback(async (sessionId: string) => {
    setLoadingSession(true);
    try {
      const detail = await api.getSessionDetail(sessionId);
      setActiveSession(detail.session);
      setSessionViewing(detail.viewing ?? null);
      setSessionReview(detail.review ?? null);
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to load private line details.',
      });
    } finally {
      setLoadingSession(false);
    }
  }, []);

  useEffect(() => {
    if (selectedSessionId) {
      setCallReceipt(null);
      void loadSessionDetail(selectedSessionId);
    } else {
      setActiveSession(null);
      setSessionViewing(null);
      setSessionReview(null);
    }
  }, [selectedSessionId, loadSessionDetail]);

  const selectedBrief = useMemo(
    () => briefs.find((b) => b.id === targetBriefId) ?? null,
    [briefs, targetBriefId],
  );

  useEffect(() => {
    if (!selectedBrief) return;
    setPropDistrict(selectedBrief.district);
    setPropUnitType(selectedBrief.unitType);
  }, [selectedBrief]);

  const applyOracleUnit = (unit: DeveloperInventoryItem) => {
    setPropProject(`${unit.developerName} — ${unit.projectName}`);
    setPropDistrict(unit.district);
    setPropUnitType(unit.unitType);
    setPropAreaSqm(unit.areaSqm);
    setPropTotalPrice(unit.officialPrice);
    setPropDownPayment(Math.round(unit.officialPrice * (unit.minDownPaymentPct / 100)));
    setPropYears(unit.maxInstallmentYears);
    setPropMaintenancePct(activeMarket === 'cairo' ? 8 : 2);
    setPropDeliveryYear(unit.deliveryYear);
    setPropNotes(
      `Verified Primary Developer Oracle unit (${unit.id}) — official ${unit.developerName} inventory price sheet guaranteed zero bait-and-switch.`,
    );
    setBanner({
      tone: 'ok',
      text: `Pulled official ${unit.developerName} unit (${unit.projectName} · ${formatMoney(unit.officialPrice, unit.currency)}) from Developer Inventory Oracle.`,
    });
  };

  const applyRealisticPreset = () => {
    if (activeMarket === 'cairo') {
      setPropProject('Mountain View iCity');
      setPropDistrict(selectedBrief?.district ?? 'New Cairo');
      setPropUnitType(selectedBrief?.unitType ?? '3BR Apartment');
      setPropAreaSqm(175);
      setPropTotalPrice(13200000);
      setPropDownPayment(2000000);
      setPropYears(8);
      setPropMaintenancePct(8);
      setPropDeliveryYear(2028);
      setPropNotes(
        'Verified developer stack facing central park. Exact price sheet ready for scheduled viewing.',
      );
    } else if (activeMarket === 'riyadh') {
      setPropProject('ROSHN SEDRA Phase 3');
      setPropDistrict(selectedBrief?.district ?? 'Hittin');
      setPropUnitType(selectedBrief?.unitType ?? '4BR Villa');
      setPropAreaSqm(320);
      setPropTotalPrice(4200000);
      setPropDownPayment(840000);
      setPropYears(15);
      setPropMaintenancePct(2);
      setPropDeliveryYear(2027);
      setPropNotes(
        'REGA FAL verified primary allocation — Salmani architectural elevation, Sharia mortgage eligible.',
      );
    } else {
      setPropProject('Park Heights — Dubai Hills');
      setPropDistrict(selectedBrief?.district ?? 'Dubai Hills Estate');
      setPropUnitType(selectedBrief?.unitType ?? '2BR Apartment');
      setPropAreaSqm(118);
      setPropTotalPrice(2950000);
      setPropDownPayment(600000);
      setPropYears(5);
      setPropMaintenancePct(2);
      setPropDeliveryYear(2027);
      setPropNotes(
        'High-floor vacant unit, DLD-verified title deed ready for mortgage or cash transfer.',
      );
    }
  };

  const applyBaitPricePreset = () => {
    if (activeMarket === 'cairo') {
      setPropProject('Flash Promo Towers (Unverified)');
      setPropDistrict(selectedBrief?.district ?? 'New Cairo');
      setPropUnitType(selectedBrief?.unitType ?? '3BR Apartment');
      setPropAreaSqm(200);
      setPropTotalPrice(6800000);
      setPropDownPayment(700000);
      setPropYears(10);
      setPropMaintenancePct(14);
      setPropDeliveryYear(2030);
      setPropNotes('Urgent distress deal! Limited offer today only, call fast.');
    } else if (activeMarket === 'riyadh') {
      setPropProject('Flash Villa Promo (Unverified)');
      setPropDistrict(selectedBrief?.district ?? 'Hittin');
      setPropUnitType(selectedBrief?.unitType ?? '4BR Villa');
      setPropAreaSqm(320);
      setPropTotalPrice(1850000);
      setPropDownPayment(200000);
      setPropYears(10);
      setPropMaintenancePct(5);
      setPropDeliveryYear(2029);
      setPropNotes('Distress villa 50% below Riyadh district median — call immediately!');
    } else {
      setPropProject('Super Discount Suites');
      setPropDistrict(selectedBrief?.district ?? 'Dubai Hills Estate');
      setPropUnitType(selectedBrief?.unitType ?? '2BR Apartment');
      setPropAreaSqm(135);
      setPropTotalPrice(1350000);
      setPropDownPayment(250000);
      setPropYears(7);
      setPropMaintenancePct(6);
      setPropDeliveryYear(2029);
      setPropNotes('Exclusive distressed unit 45% below market, reserve immediately!');
    }
  };

  const handleSelectBriefForOffer = (briefId: string) => {
    setTargetBriefId(briefId);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      offerPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSubmitProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBrokerId || !targetBriefId) return;
    setSubmittingProp(true);
    setLastSubmittedProposal(null);
    setLastSubmissionRedacted(false);
    try {
      const res = await api.submitProposal({
        briefId: targetBriefId,
        brokerId: selectedBrokerId,
        projectName: propProject.trim(),
        district: propDistrict.trim(),
        unitType: propUnitType.trim(),
        areaSqm: Number(propAreaSqm),
        totalPrice: Number(propTotalPrice),
        downPayment: Number(propDownPayment),
        installmentYears: Number(propYears),
        maintenanceFeePct: Number(propMaintenancePct),
        deliveryYear: Number(propDeliveryYear),
        notes: propNotes.trim(),
      });
      setLastSubmittedProposal(res.proposal);
      setLastSubmissionRedacted(Boolean(res.notesRedacted));
      await loadBrokerFeed(selectedBrokerId);
      const strikeSuffix = res.notesRedacted
        ? ' Anti-Leakage Guard also redacted off-platform contact details in notes (-8 Merit strike).'
        : '';
      setBanner({
        tone: res.proposal.aiAudit.baitPriceFlag || res.notesRedacted ? 'warn' : 'ok',
        text: res.proposal.aiAudit.baitPriceFlag
          ? `Offer delivered with Bait-Price Alert (${formatExactMoney(res.proposal.aiAudit.pricePerSqm, currency)}/sqm vs median ${formatExactMoney(res.proposal.aiAudit.marketMedianPerSqm, currency)}/sqm).${strikeSuffix}`
          : res.notesRedacted
            ? `Offer delivered blindly to ${selectedBrief?.blindBuyerId ?? 'buyer'}, but Anti-Leakage Guard redacted contact details in notes (-8 Merit strike).`
            : `Offer passed AI Audit and was delivered blindly to ${selectedBrief?.blindBuyerId ?? 'buyer'}.`,
      });
      onDataMutated?.();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Offer submission failed.',
      });
    } finally {
      setSubmittingProp(false);
    }
  };

  const handleSendBrokerMessage = async (overrideBody?: string) => {
    const content = (overrideBody ?? chatText).trim();
    if (!activeSession || !content) return;
    setSendingChat(true);
    try {
      const res = await api.sendSessionMessage(activeSession.id, {
        senderRole: 'broker',
        body: content,
      });
      setActiveSession(res.session);
      if (!overrideBody) setChatText('');
      if (res.complianceStrike || res.message.redacted) {
        await loadBrokerFeed(selectedBrokerId);
        setBanner({
          tone: 'warn',
          text: `Anti-Leakage Guard triggered: direct contact redacted (${res.message.redactionReason ?? 'off-platform contact attempt'}). Compliance strike logged and Merit Score penalized.`,
        });
      }
      onDataMutated?.();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to send message.',
      });
    } finally {
      setSendingChat(false);
    }
  };

  const handleBrokerRedial = async () => {
    if (!activeSession) return;
    setRedialing(true);
    setCallReceipt(null);
    try {
      const res = await api.placeMaskedCall(activeSession.id, { callerRole: 'broker' });
      setCallReceipt({ kind: 'connected', data: res });
      setCallSheet({
        open: true,
        connected: true,
        title: activeSession.blindBuyerId,
        subtitle: `Shielded Buyer Line (${activeSession.id})`,
        proxyDid: res.proxyDid,
        whisper: res.whisper,
        latencyMs: res.latencyMs,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        const isBurned = err.status === 410 || err.code === 'BRIDGE_BURNED';
        setCallReceipt({
          kind: 'rejected',
          status: err.status,
          code: err.code ?? (isBurned ? 'BRIDGE_BURNED' : undefined),
          error: err.message,
        });
        setCallSheet({
          open: true,
          connected: false,
          title: activeSession.blindBuyerId,
          subtitle: isBurned
            ? 'HTTP 410 Session Expired — Bridge Severed'
            : `Carrier Blocked (HTTP ${err.status})`,
          proxyDid: activeSession.proxyDid,
          errorCode: err.code ?? (isBurned ? 'BRIDGE_BURNED' : 'CALL_BLOCKED'),
          errorMessage: err.message,
        });
      } else {
        const msg = err instanceof Error ? err.message : 'Unable to reach masked switchboard.';
        setCallReceipt({ kind: 'rejected', status: 500, error: msg });
        setCallSheet({
          open: true,
          connected: false,
          title: activeSession.blindBuyerId,
          subtitle: 'Masked Call Failed',
          proxyDid: activeSession.proxyDid,
          errorMessage: msg,
        });
      }
    } finally {
      setRedialing(false);
    }
  };

  const handleBrokerCheckin = async () => {
    if (!sessionViewing) return;
    setCheckingInBroker(true);
    try {
      const res = await api.checkinViewing(sessionViewing.id, {
        role: 'broker',
        qrToken: sessionViewing.qrToken,
      });
      setSessionViewing(res.viewing);
      if (res.broker) setActiveBroker(res.broker);
      await loadBrokerFeed(selectedBrokerId);
      setBanner({
        tone: 'ok',
        text: res.holdReleased
          ? `Advisor arrival verified for ${res.viewing.projectName}. Viewing completed and buyer Silver hold released.`
          : `Advisor arrival verified for ${res.viewing.projectName}.`,
      });
      onDataMutated?.();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Advisor QR check-in failed.',
      });
    } finally {
      setCheckingInBroker(false);
    }
  };

  const handleSubmitBrokerReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    setSubmittingReview(true);
    try {
      const res = await api.submitReview(activeSession.id, {
        role: 'broker',
        score: reviewScore,
        flags: {
          clearRequirements: reviewClearReq,
          respectful: reviewRespectful,
        },
        comment:
          reviewComment.trim() ||
          'Well-prepared buyer with realistic budget band and punctual viewing.',
      });
      setSessionReview(res.review);
      setReviewComment('');
      setBanner({
        tone: 'ok',
        text: res.review.revealed
          ? 'Both parties submitted — Double-Blind Review mutually revealed.'
          : 'Advisor review sealed privately until the buyer submits their rating.',
      });
      onDataMutated?.();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to submit advisor review.',
      });
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Floating Status Banner */}
      <AnimatePresence>
        {banner && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: EASE_APPLE }}
            role="status"
            className={`flex items-start justify-between gap-3 rounded-2xl px-4 py-3.5 text-sm shadow-ios-sm ring-1 ring-inset ${
              banner.tone === 'ok'
                ? 'bg-[#ECFDF5] text-[#0B6E4B] ring-[#0E8A5F]/20'
                : banner.tone === 'warn'
                  ? 'bg-[#FFFBEB] text-[#8A631D] ring-[#B68938]/25'
                  : 'bg-[#FEF2F2] text-[#991B1B] ring-[#D92D20]/20'
            }`}
          >
            <span className="leading-relaxed">{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded-full p-1 text-current/70 transition-colors hover:bg-black/[0.06] hover:text-current"
            >
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Authenticated Advisor Identity Card (Strictly Single-Advisor Isolated) */}
      <section className="ios-card overflow-hidden rounded-[26px]">
        <div className="p-5 sm:p-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            {/* Left: Authenticated Advisor Avatar + Verified License */}
            <div className="flex flex-wrap items-center gap-3.5">
              <div
                aria-hidden="true"
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-semibold shadow-ios-sm ${
                  activeBroker?.tier === 'elite'
                    ? 'bg-[#141517] text-[#F6E3B4]'
                    : 'bg-[#F4F2ED] text-[#141517] ring-1 ring-inset ring-black/[0.08]'
                }`}
              >
                {activeBroker ? getInitials(activeBroker.name) : 'AD'}
              </div>

              <div className="min-w-0 flex-1 sm:flex-none">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-editorial text-xl font-medium tracking-tight text-[#141517]">
                    {activeBroker ? activeBroker.name : selectedBrokerId}
                  </h1>

                  {activeBroker && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#0E8A5F]/10 px-2.5 py-1 text-xs font-medium tabular-nums text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/20">
                      <BadgeCheck className="h-3.5 w-3.5 text-[#0E8A5F]" />
                      {formatAuthorityLabel(activeBroker.licenseAuthority)}{' '}
                      {activeBroker.licenseNumber}
                    </span>
                  )}
                </div>

                {activeBroker && (
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#686C74]">
                    <span className="font-medium text-[#4E525A]">{activeBroker.agencyName}</span>
                    <span className="tabular-nums">Accuracy {activeBroker.accuracyRate}%</span>
                    <span className="tabular-nums">SLA {activeBroker.responseSlaMinutes}m</span>
                    <span className="capitalize">{activeBroker.market} Market</span>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Merit Ring, Tier Badge, Compliance Strikes & Refresh */}
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              {activeBroker && (
                <>
                  <MeritScoreRing score={activeBroker.meritScore} tier={activeBroker.tier} />
                  <BrokerTierBadge tier={activeBroker.tier} />
                  <div
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold tabular-nums ring-1 ring-inset ${
                      activeBroker.complianceStrikes > 0
                        ? 'bg-[#FEF2F2] text-[#B42318] ring-[#D92D20]/25'
                        : 'bg-[#0E8A5F]/10 text-[#0B6E4B] ring-[#0E8A5F]/20'
                    }`}
                  >
                    <span>Strikes</span>
                    <span>{activeBroker.complianceStrikes} / 5</span>
                  </div>
                </>
              )}

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => void loadBrokerFeed(selectedBrokerId)}
                disabled={loadingFeed}
                title="Refresh advisor studio"
                aria-label="Refresh advisor studio"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F2ED] text-[#4E525A] ring-1 ring-inset ring-black/[0.06] transition-colors hover:bg-[#EAE7DF] hover:text-[#141517] disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${loadingFeed ? 'animate-spin' : ''}`} />
              </motion.button>
            </div>
          </div>

          {/* Assigned Districts Strip */}
          {activeBroker && activeBroker.districts.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-black/[0.05] pt-3.5">
              <span className="mr-1 text-xs font-medium text-[#686C74]">Coverage:</span>
              {activeBroker.districts.map((district) => (
                <span
                  key={district}
                  className="rounded-full bg-[#F4F2ED] px-2.5 py-0.5 text-xs font-medium text-[#4E525A]"
                >
                  {district}
                </span>
              ))}
            </div>
          )}

          {/* Phase 3: Agency Compliance & Fine-Risk Radar */}
          {agencyRadar && (
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[#FAF9F6] px-4 py-2.5 text-xs ring-1 ring-inset ring-black/[0.06]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#141517]">
                  <Building2 className="h-3.5 w-3.5 text-[#0E8A5F]" />
                  {agencyRadar.agencyName} Radar
                </span>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#4E525A] ring-1 ring-black/[0.06]">
                  {agencyRadar.regulatorName}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                    agencyRadar.fineRiskGrade === 'LOW'
                      ? 'bg-[#0E8A5F]/10 text-[#0B6E4B] ring-[#0E8A5F]/20'
                      : agencyRadar.fineRiskGrade === 'ELEVATED'
                        ? 'bg-[#B68938]/12 text-[#8A631D] ring-[#B68938]/25'
                        : 'bg-[#FEF2F2] text-[#B42318] ring-[#D92D20]/25'
                  }`}
                >
                  Fine-Risk: {agencyRadar.fineRiskGrade}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums text-[#686C74]">
                <span>{agencyRadar.activeAdvisorsCount} Licensed Advisors</span>
                <span>Avg Accuracy {agencyRadar.avgAccuracyRate}%</span>
                <span>Avg SLA {agencyRadar.avgResponseSlaMinutes}m</span>
                <span>Agency Strikes: {agencyRadar.totalAgencyStrikes}</span>
              </div>
            </div>
          )}

          {/* Suspended Warning */}
          {activeBroker?.suspended && (
            <div className="mt-4 flex items-center gap-2.5 rounded-2xl bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#991B1B] ring-1 ring-inset ring-[#D92D20]/25">
              <ShieldOff className="h-4 w-4 shrink-0 text-[#D92D20]" />
              <span>
                Advisor Account Suspended by Operations — demand brief access and offer submission
                are temporarily restricted.
              </span>
            </div>
          )}
        </div>
      </section>

      {/* iOS Segmented View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="Advisor studio sections"
          className="inline-flex rounded-full bg-[#141517]/[0.055] p-1.5"
        >
          {(
            [
              {
                key: 'feed' as const,
                label: 'Verified Demand Feed',
                count: briefs.length,
                icon: Briefcase,
              },
              {
                key: 'channels' as const,
                label: 'Active Private Lines',
                count: sessions.length,
                icon: MessageSquare,
              },
              {
                key: 'billing' as const,
                label: 'Billing & Payouts',
                count: billing?.certificates.length ?? activeBroker?.closedDeals ?? 0,
                icon: Wallet,
              },
            ]
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`relative inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-colors sm:px-5 sm:text-sm ${
                  active ? 'text-[#141517]' : 'text-[#5C6068] hover:text-[#141517]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="brokerViewPill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full bg-white shadow-ios-sm"
                  />
                )}
                <Icon
                  className={`relative z-10 h-4 w-4 ${active ? 'text-[#0E8A5F]' : ''}`}
                />
                <span className="relative z-10">{item.label}</span>
                <span
                  className={`relative z-10 rounded-full px-2 py-0.5 text-[11px] tabular-nums ${
                    active
                      ? 'bg-[#141517]/[0.06] text-[#141517]'
                      : 'bg-black/[0.05] text-[#686C74]'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0E8A5F]/10 px-3.5 py-1.5 text-xs font-semibold text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/20">
          <ShieldCheck className="h-3.5 w-3.5 text-[#0E8A5F]" />
          Zero Buyer PII Exposed
        </div>
      </div>

      {/* Main Stage */}
      <AnimatePresence mode="wait">
        {tab === 'feed' ? (
          <motion.div
            key="broker-tab-feed"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25, ease: EASE_APPLE }}
            className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
          >
            {/* LEFT: Spacious Editorial Brief Cards + Submitted Proposals */}
            <div className="space-y-6 lg:col-span-7">
              <div className="space-y-4">
                {loadingFeed ? (
                  <div className="ios-card rounded-[26px] p-12 text-center text-sm text-[#686C74]">
                    Loading verified anonymous briefs...
                  </div>
                ) : briefs.length === 0 ? (
                  <div className="ios-card rounded-[26px] p-12 text-center">
                    <p className="font-editorial text-xl font-medium text-[#141517]">
                      No matching briefs in{' '}
                      {activeMarket === 'cairo'
                        ? 'Cairo'
                        : activeMarket === 'riyadh'
                          ? 'Riyadh'
                          : 'Dubai'}{' '}
                      yet
                    </p>
                    <p className="mt-1.5 text-sm text-[#686C74]">
                      Publish a buyer requirement from the Buyer workspace to see it stream here
                      with zero personal details.
                    </p>
                  </div>
                ) : (
                  briefs.map((brief, idx) => {
                    const isTarget = brief.id === targetBriefId;
                    return (
                      <motion.article
                        key={brief.id}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.34, delay: idx * 0.04, ease: EASE_APPLE }}
                        onClick={() => setTargetBriefId(brief.id)}
                        className={`ios-card cursor-pointer rounded-[26px] p-5 transition-all sm:p-6 ${
                          isTarget
                            ? 'ring-2 ring-[#141517] shadow-ios-md'
                            : 'hover:shadow-ios-md'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-[#141517] px-3 py-1 text-xs font-semibold tabular-nums text-white">
                              {brief.blindBuyerId}
                            </span>
                            <IntentTierBadge tier={brief.intentTier} />
                            <span className="rounded-full bg-[#F4F2ED] px-2.5 py-1 text-xs font-medium tabular-nums text-[#4E525A]">
                              Clarity {brief.clarityScore}/100
                            </span>
                            <span className="rounded-full bg-[#F4F2ED] px-2.5 py-1 text-xs font-medium tabular-nums text-[#4E525A]">
                              Trust {brief.buyerTrustScore}
                            </span>
                            {brief.transactionType && brief.transactionType !== 'buy' && (
                              <span className="rounded-full bg-[#B68938]/12 px-2.5 py-1 text-xs font-semibold capitalize text-[#8A631D] ring-1 ring-inset ring-[#B68938]/25">
                                {brief.transactionType === 'rent' ? 'Luxury Rent' : 'Commercial'}
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-medium tabular-nums text-[#686C74]">
                            {brief.id}
                          </span>
                        </div>

                        <h3 className="font-editorial mt-4 text-2xl font-medium tracking-tight text-[#141517]">
                          {brief.unitType} in {brief.district}
                        </h3>

                        <div className="ios-inset mt-4 grid grid-cols-1 gap-3 rounded-2xl p-4 sm:grid-cols-3">
                          <div>
                            <div className="text-[11px] font-medium text-[#686C74]">
                              Budget Range
                            </div>
                            <div className="mt-1 text-sm font-semibold tabular-nums text-[#141517]">
                              {formatMoney(brief.budgetMin, brief.currency)} –{' '}
                              {formatMoney(brief.budgetMax, brief.currency)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] font-medium text-[#686C74]">
                              Down Payment
                            </div>
                            <div className="mt-1 text-sm font-semibold tabular-nums text-[#141517]">
                              {formatMoney(brief.downPayment, brief.currency)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] font-medium text-[#686C74]">
                              Terms &amp; Timeline
                            </div>
                            <div className="mt-1 text-sm font-medium text-[#141517]">
                              {formatPaymentMode(brief.paymentMode)} ({brief.timelineDays}d)
                            </div>
                          </div>
                        </div>

                        {brief.financialBadge && (
                          <div className="mt-3.5 inline-flex items-center gap-1.5 rounded-full bg-[#B68938]/12 px-3 py-1 text-xs font-semibold text-[#8A631D] ring-1 ring-inset ring-[#B68938]/25">
                            {brief.financialBadge}
                          </div>
                        )}

                        {brief.notes && (
                          <p
                            dir="auto"
                            className="mt-3 text-sm leading-relaxed text-[#52565E]"
                          >
                            &ldquo;{brief.notes}&rdquo;
                          </p>
                        )}

                        <div className="mt-4 flex items-center justify-between gap-3 border-t border-black/[0.05] pt-3.5">
                          <span className="text-xs text-[#686C74]">
                            Phone &amp; identity sealed in Vault
                          </span>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.97 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectBriefForOffer(brief.id);
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                              isTarget
                                ? 'bg-[#0E8A5F] text-white shadow-ios-sm'
                                : 'bg-[#141517]/[0.06] text-[#141517] hover:bg-[#141517] hover:text-white'
                            }`}
                          >
                            <FilePlus2 className="h-3.5 w-3.5" />
                            {isTarget ? 'Selected for Offer' : 'Send Offer'}
                          </motion.button>
                        </div>
                      </motion.article>
                    );
                  })
                )}
              </div>

              {/* Recent Offers Sent */}
              {proposals.length > 0 && (
                <section className="ios-card rounded-[26px] p-5 sm:p-6">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-editorial text-xl font-medium text-[#141517]">
                      Your Recent Offers
                    </h3>
                    <span className="rounded-full bg-[#F4F2ED] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#4E525A]">
                      {proposals.length}
                    </span>
                  </div>

                  <div className="mt-4 divide-y divide-black/[0.05]">
                    {proposals.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-0"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#141517]">
                            {p.projectName}
                          </div>
                          <div className="mt-0.5 text-xs text-[#686C74]">
                            {p.unitType} ({p.areaSqm} sqm) — Brief{' '}
                            <span className="tabular-nums">{p.briefId}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-sm font-semibold tabular-nums text-[#141517]">
                            {formatMoney(p.totalPrice, currency)}
                          </span>
                          {p.aiAudit.baitPriceFlag ? (
                            <BaitFlagBadge />
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#0E8A5F]/10 px-2.5 py-1 text-xs font-semibold text-[#0B6E4B]">
                              <CheckCircle2 className="h-3 w-3" />
                              Audit Clean
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>

            {/* RIGHT: Sticky "Send Offer" Studio Panel */}
            <section
              ref={offerPanelRef}
              className="ios-card rounded-[28px] p-5 sm:p-6 lg:sticky lg:top-24 lg:col-span-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-editorial text-2xl font-medium tracking-tight text-[#141517]">
                    Send Offer
                  </h2>
                  <p className="mt-1 text-xs text-[#686C74]">
                    {selectedBrief ? (
                      <>
                        Delivering blindly to{' '}
                        <span className="font-semibold tabular-nums text-[#141517]">
                          {selectedBrief.blindBuyerId}
                        </span>{' '}
                        ({selectedBrief.id})
                      </>
                    ) : (
                      'Select a verified brief from the feed to compose an offer.'
                    )}
                  </p>
                </div>
              </div>

              {/* One-Tap Demo Presets */}
              <div className="mt-4 flex flex-wrap gap-2">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={applyRealisticPreset}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0E8A5F]/10 px-3.5 py-1.5 text-xs font-semibold text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/20 transition-colors hover:bg-[#0E8A5F]/15"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Fill Realistic Quote
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={applyBaitPricePreset}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#D92D20]/10 px-3.5 py-1.5 text-xs font-semibold text-[#B42318] ring-1 ring-inset ring-[#D92D20]/20 transition-colors hover:bg-[#D92D20]/15"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Test Bait Price
                </motion.button>
              </div>

              {/* Phase 3: 1-Click Verified Developer Inventory Oracle Pull */}
              {oracleInventory.length > 0 && (
                <div className="mt-4 rounded-2xl bg-[#FAF9F6] p-3.5 ring-1 ring-inset ring-black/[0.06]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#141517]">
                      <Sparkles className="h-3.5 w-3.5 text-[#B68938]" />
                      1-Click Pull Verified Developer Oracle Unit
                    </span>
                    <span className="text-[10px] font-medium text-[#0B6E4B]">
                      Zero Bait Risk
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {oracleInventory.slice(0, 6).map((unit) => (
                      <button
                        key={unit.id}
                        type="button"
                        onClick={() => applyOracleUnit(unit)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-medium text-[#141517] shadow-ios-sm ring-1 ring-black/[0.07] transition-all hover:bg-[#141517] hover:text-white"
                      >
                        <Building2 className="h-3 w-3 text-[#B68938]" />
                        <span>{unit.projectName}</span>
                        <span className="tabular-nums opacity-75">
                          · {formatMoney(unit.officialPrice, unit.currency)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmitProposal} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="prop-project"
                    className="block text-xs font-medium text-[#4E525A]"
                  >
                    Project Name
                  </label>
                  <input
                    id="prop-project"
                    required
                    value={propProject}
                    onChange={(e) => setPropProject(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="prop-district"
                      className="block text-xs font-medium text-[#4E525A]"
                    >
                      District
                    </label>
                    <input
                      id="prop-district"
                      required
                      value={propDistrict}
                      onChange={(e) => setPropDistrict(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prop-unit"
                      className="block text-xs font-medium text-[#4E525A]"
                    >
                      Unit Type
                    </label>
                    <input
                      id="prop-unit"
                      required
                      value={propUnitType}
                      onChange={(e) => setPropUnitType(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="prop-total"
                      className="block text-xs font-medium text-[#4E525A]"
                    >
                      Total Price ({currency})
                    </label>
                    <input
                      id="prop-total"
                      type="number"
                      required
                      value={propTotalPrice}
                      onChange={(e) => setPropTotalPrice(Number(e.target.value))}
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prop-dp"
                      className="block text-xs font-medium text-[#4E525A]"
                    >
                      Down Payment ({currency})
                    </label>
                    <input
                      id="prop-dp"
                      type="number"
                      required
                      value={propDownPayment}
                      onChange={(e) => setPropDownPayment(Number(e.target.value))}
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <label
                      htmlFor="prop-area"
                      className="block text-xs font-medium text-[#4E525A]"
                    >
                      Area (sqm)
                    </label>
                    <input
                      id="prop-area"
                      type="number"
                      min={30}
                      required
                      value={propAreaSqm}
                      onChange={(e) => setPropAreaSqm(Number(e.target.value))}
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prop-years"
                      className="block text-xs font-medium text-[#4E525A]"
                    >
                      Years
                    </label>
                    <input
                      id="prop-years"
                      type="number"
                      min={0}
                      max={25}
                      required
                      value={propYears}
                      onChange={(e) => setPropYears(Number(e.target.value))}
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prop-maint"
                      className="block text-xs font-medium text-[#4E525A]"
                    >
                      Maint (%)
                    </label>
                    <input
                      id="prop-maint"
                      type="number"
                      step="0.5"
                      min={0}
                      max={25}
                      required
                      value={propMaintenancePct}
                      onChange={(e) => setPropMaintenancePct(Number(e.target.value))}
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prop-delivery"
                      className="block text-xs font-medium text-[#4E525A]"
                    >
                      Delivery
                    </label>
                    <input
                      id="prop-delivery"
                      type="number"
                      min={2025}
                      max={2035}
                      required
                      value={propDeliveryYear}
                      onChange={(e) => setPropDeliveryYear(Number(e.target.value))}
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="prop-notes"
                    className="block text-xs font-medium text-[#4E525A]"
                  >
                    Advisor Notes
                  </label>
                  <textarea
                    id="prop-notes"
                    rows={2}
                    dir="auto"
                    value={propNotes}
                    onChange={(e) => setPropNotes(e.target.value)}
                    className={INPUT_CLASS}
                  />
                  <p className="mt-1 text-[11px] text-[#686C74]">
                    Scanned automatically by Anti-Leakage Guard — direct phone numbers are stripped.
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="text-xs text-[#686C74]">
                    Est.{' '}
                    <span className="font-semibold tabular-nums text-[#141517]">
                      {formatExactMoney(propAreaSqm > 0 ? propTotalPrice / propAreaSqm : 0, currency)}
                      /sqm
                    </span>
                  </div>
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.98 }}
                    disabled={submittingProp || !targetBriefId || activeBroker?.suspended}
                    className="inline-flex items-center gap-2 rounded-full bg-[#141517] px-5 py-2.5 text-sm font-semibold text-white shadow-ios-sm transition-colors hover:bg-[#24262B] disabled:opacity-45"
                  >
                    <FilePlus2 className="h-4 w-4" />
                    {submittingProp ? 'Auditing Quote...' : 'Submit Audited Offer'}
                  </motion.button>
                </div>
              </form>

              {/* Live AI Proposal Auditor Feedback */}
              <AnimatePresence>
                {lastSubmittedProposal && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.3, ease: EASE_APPLE }}
                    className={`mt-5 rounded-[22px] p-4 ring-1 ring-inset ${
                      lastSubmittedProposal.aiAudit.baitPriceFlag
                        ? 'bg-[#FEF2F2] ring-[#D92D20]/25'
                        : 'bg-[#ECFDF5] ring-[#0E8A5F]/20'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#141517]">
                        AI Proposal Auditor Verdict
                      </span>
                      {lastSubmittedProposal.aiAudit.baitPriceFlag ? (
                        <BaitFlagBadge />
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#0E8A5F]/15 px-2.5 py-1 text-xs font-semibold text-[#0B6E4B]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Passed Audit
                        </span>
                      )}
                    </div>

                    <p className="mt-2 text-xs leading-relaxed text-[#3E424A]">
                      {lastSubmittedProposal.aiAudit.summary}
                    </p>

                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <div className="rounded-xl bg-white/85 px-2.5 py-2 ring-1 ring-black/[0.05]">
                        <div className="text-[10px] font-medium text-[#686C74]">Price / sqm</div>
                        <div className="mt-0.5 text-xs font-semibold tabular-nums text-[#141517]">
                          {formatExactMoney(lastSubmittedProposal.aiAudit.pricePerSqm, currency)}
                        </div>
                      </div>
                      <div className="rounded-xl bg-white/85 px-2.5 py-2 ring-1 ring-black/[0.05]">
                        <div className="text-[10px] font-medium text-[#686C74]">District Median</div>
                        <div className="mt-0.5 text-xs font-semibold tabular-nums text-[#141517]">
                          {formatExactMoney(
                            lastSubmittedProposal.aiAudit.marketMedianPerSqm,
                            currency,
                          )}
                        </div>
                      </div>
                      <div className="rounded-xl bg-white/85 px-2.5 py-2 ring-1 ring-black/[0.05]">
                        <div className="text-[10px] font-medium text-[#686C74]">
                          Effective Outlay
                        </div>
                        <div className="mt-0.5 text-xs font-semibold tabular-nums text-[#8A631D]">
                          {formatMoney(
                            lastSubmittedProposal.aiAudit.effectiveTotalOutlay,
                            currency,
                          )}
                        </div>
                      </div>
                    </div>

                    {lastSubmissionRedacted && (
                      <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-[#FFFBEB] px-3 py-2 text-xs font-medium text-[#8A631D] ring-1 ring-inset ring-[#B68938]/25">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#B68938]" />
                        Contact info in notes was redacted (-8 Merit strike logged).
                      </div>
                    )}

                    {lastSubmittedProposal.aiAudit.warnings.length > 0 && (
                      <ul className="mt-3 space-y-1 text-xs text-[#991B1B]">
                        {lastSubmittedProposal.aiAudit.warnings.map((w, i) => (
                          <li key={i} className="leading-relaxed">
                            • {w}
                          </li>
                        ))}
                      </ul>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          </motion.div>
        ) : (
          <motion.div
            key="broker-tab-channels"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25, ease: EASE_APPLE }}
            className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
          >
            {/* LEFT 4 COLS: Private Lines List */}
            <aside className="ios-card rounded-[26px] p-4 sm:p-5 lg:col-span-4">
              <div className="flex items-center justify-between gap-2 px-1">
                <h2 className="font-editorial text-xl font-medium text-[#141517]">
                  Private Lines
                </h2>
                <span className="rounded-full bg-[#F4F2ED] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#4E525A]">
                  {sessions.length}
                </span>
              </div>

              <div className="mt-3.5 space-y-2.5">
                {sessions.length === 0 ? (
                  <div className="ios-inset rounded-2xl p-5 text-center text-xs leading-relaxed text-[#686C74]">
                    No active buyer lines yet. Send an offer from the Verified Demand Feed, then
                    open a shielded channel from the Buyer view.
                  </div>
                ) : (
                  sessions.map((sess) => {
                    const isSel = sess.id === selectedSessionId;
                    return (
                      <motion.button
                        key={sess.id}
                        type="button"
                        whileTap={{ scale: 0.99 }}
                        onClick={() => setSelectedSessionId(sess.id)}
                        className={`w-full rounded-[20px] p-3.5 text-left transition-all ${
                          isSel
                            ? 'bg-[#141517] text-white shadow-ios-md'
                            : 'bg-[#F4F2ED] text-[#141517] ring-1 ring-inset ring-black/[0.05] hover:bg-[#ECE9E1]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold tabular-nums">
                            {sess.blindBuyerId}
                          </span>
                          <SessionStatusBadge status={sess.status} />
                        </div>
                        <div
                          className={`mt-2 flex items-center justify-between text-xs tabular-nums ${
                            isSel ? 'text-white/70' : 'text-[#686C74]'
                          }`}
                        >
                          <span>{sess.proxyDid}</span>
                          <span>{sess.id}</span>
                        </div>
                      </motion.button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* RIGHT 8 COLS: iMessage-Style Shielded Channel Studio */}
            <div className="space-y-5 lg:col-span-8">
              {!activeSession ? (
                <div className="ios-card rounded-[28px] p-12 text-center">
                  <p className="font-editorial text-xl font-medium text-[#141517]">
                    Select a private line
                  </p>
                  <p className="mt-1.5 text-sm text-[#686C74]">
                    Choose a shielded buyer line on the left to test Arabic WhatsApp anti-leakage
                    scrubbing, live masked calls, burned-bridge redials, QR viewing check-in, and
                    double-blind reviews.
                  </p>
                </div>
              ) : (
                <>
                  {/* Channel Header & Masked Call / Redial Tester */}
                  <section
                    className={`ios-card rounded-[26px] p-5 ${
                      activeSession.status === 'burned' ? 'ring-1 ring-[#D92D20]/30' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h2 className="font-editorial text-2xl font-medium tabular-nums text-[#141517]">
                            {activeSession.blindBuyerId}
                          </h2>
                          <SessionStatusBadge status={activeSession.status} />
                        </div>
                        <p className="mt-1 text-xs text-[#686C74]">
                          Local Switchboard Line:{' '}
                          <span className="font-semibold tabular-nums text-[#141517]">
                            {activeSession.proxyDid}
                          </span>{' '}
                          <span className="tabular-nums text-[#8B8F97]">({activeSession.id})</span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          onClick={() => void loadSessionDetail(activeSession.id)}
                          disabled={loadingSession}
                          title="Refresh private line"
                          aria-label="Refresh private line"
                          className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#F4F2ED] text-[#4E525A] ring-1 ring-inset ring-black/[0.06] transition-colors hover:bg-[#EAE7DF] hover:text-[#141517]"
                        >
                          <RefreshCw
                            className={`h-4 w-4 ${loadingSession ? 'animate-spin' : ''}`}
                          />
                        </motion.button>

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() => void handleBrokerRedial()}
                          disabled={redialing}
                          className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold shadow-ios-sm transition-colors disabled:opacity-50 ${
                            activeSession.status === 'burned'
                              ? 'bg-[#D92D20] text-white hover:bg-[#B42318]'
                              : 'bg-[#0E8A5F] text-white hover:bg-[#0B734E]'
                          }`}
                        >
                          <PhoneCall className="h-3.5 w-3.5" />
                          {redialing
                            ? 'Dialing Switchboard...'
                            : activeSession.status === 'burned'
                              ? 'Test Redial Burned Line'
                              : 'Call via Masked Line'}
                        </motion.button>
                      </div>
                    </div>

                    {/* Inline Carrier Call Receipt (persists after dismissing sheet) */}
                    <AnimatePresence>
                      {callReceipt && (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          className={`mt-4 flex items-start justify-between gap-3 rounded-2xl px-4 py-3 text-xs ring-1 ring-inset ${
                            callReceipt.kind === 'connected'
                              ? 'bg-[#ECFDF5] text-[#0B6E4B] ring-[#0E8A5F]/20'
                              : 'bg-[#FEF2F2] text-[#991B1B] ring-[#D92D20]/25'
                          }`}
                        >
                          {callReceipt.kind === 'connected' ? (
                            <div>
                              <div className="font-semibold">
                                Last Relay Connected via {callReceipt.data.proxyDid} (
                                {callReceipt.data.latencyMs}ms)
                              </div>
                              <p className="mt-0.5 text-[#0B6E4B]/85">
                                Whisper: &ldquo;{callReceipt.data.whisper}&rdquo;
                              </p>
                            </div>
                          ) : (
                            <div className="flex items-start gap-2">
                              <PhoneOff className="mt-0.5 h-4 w-4 shrink-0 text-[#D92D20]" />
                              <div>
                                <div className="font-semibold">
                                  Carrier Rejected — HTTP {callReceipt.status}{' '}
                                  {callReceipt.code ? `(${callReceipt.code})` : ''}
                                </div>
                                <p className="mt-0.5">{callReceipt.error}</p>
                              </div>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => setCallReceipt(null)}
                            aria-label="Dismiss call receipt"
                            className="rounded-full p-0.5 text-current/60 hover:text-current"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </section>

                  {/* iMessage-Style Shielded Chat + Arabic WhatsApp Leak Tester */}
                  <section className="ios-card rounded-[26px] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-[#141517]">
                          Shielded Conversation
                        </h3>
                        <p className="mt-0.5 text-xs text-[#686C74]">
                          Every message passes through real-time Arabic &amp; English anti-leakage
                          filtering.
                        </p>
                      </div>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        disabled={activeSession.status === 'burned' || sendingChat}
                        onClick={() =>
                          void handleSendBrokerMessage(
                            'كلمني واتساب على ٠١٠١٢٣٤٥٦٧٨ أبعتلك اللوكيشن',
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#B68938]/14 px-3.5 py-1.5 text-xs font-semibold text-[#8A631D] ring-1 ring-inset ring-[#B68938]/30 transition-colors hover:bg-[#B68938]/20 disabled:opacity-45"
                      >
                        <ShieldAlert className="h-3.5 w-3.5 text-[#B68938]" />
                        <span>Demo Arabic WhatsApp Leak</span>
                        <span dir="rtl" className="font-arabic font-semibold">
                          (٠١٠١٢٣٤٥٦٧٨)
                        </span>
                      </motion.button>
                    </div>

                    {/* iMessage Transcript Surface */}
                    <div className="mt-4 max-h-[340px] space-y-3 overflow-y-auto rounded-[22px] bg-[#F6F4EF] p-4 ring-1 ring-inset ring-black/[0.05]">
                      {activeSession.messages.length === 0 ? (
                        <p className="py-10 text-center text-xs text-[#686C74]">
                          No messages in this private line yet. Start the conversation below.
                        </p>
                      ) : (
                        activeSession.messages.map((msg) => {
                          const isBroker = msg.senderRole === 'broker';
                          const isSystem = msg.senderRole === 'system';

                          if (isSystem) {
                            return (
                              <div key={msg.id} className="flex justify-center">
                                <span className="rounded-full bg-white/80 px-3.5 py-1.5 text-center text-[11px] font-medium text-[#5C6068] shadow-ios-sm">
                                  {msg.body}
                                </span>
                              </div>
                            );
                          }

                          return (
                            <motion.div
                              key={msg.id}
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.22, ease: EASE_APPLE }}
                              className={`flex flex-col ${isBroker ? 'items-end' : 'items-start'}`}
                            >
                              <div
                                className={`max-w-[85%] px-4 py-2.5 text-sm ${
                                  msg.redacted
                                    ? 'rounded-[20px] rounded-br-[6px] bg-[#FEF2F2] text-[#991B1B] ring-1 ring-inset ring-[#D92D20]/25'
                                    : isBroker
                                      ? 'rounded-[20px] rounded-br-[6px] bg-[#141517] text-[#F9F8F5] shadow-ios-sm'
                                      : 'rounded-[20px] rounded-bl-[6px] bg-white text-[#141517] shadow-ios-sm'
                                }`}
                              >
                                <p dir="auto" className="leading-relaxed">
                                  {msg.body}
                                </p>

                                {msg.redacted && (
                                  <div className="mt-2 flex items-center gap-1.5 border-t border-[#D92D20]/15 pt-2 text-[11px] font-semibold text-[#B42318]">
                                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#D92D20]" />
                                    <span>
                                      Redacted &amp; Merit Strike Logged:{' '}
                                      {msg.redactionReason ?? 'Off-platform contact blocked'}
                                    </span>
                                  </div>
                                )}
                              </div>
                              <div className="mt-1 flex items-center gap-2 px-1.5 text-[10px] tabular-nums text-[#8B8F97]">
                                <span>{msg.senderLabel}</span>
                                <span>{formatTimestamp(msg.createdAt)}</span>
                              </div>
                            </motion.div>
                          );
                        })
                      )}
                    </div>

                    {/* iMessage Composer Pill */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSendBrokerMessage();
                      }}
                      className="mt-3.5 flex items-center gap-2 rounded-full bg-[#F4F2ED] p-1.5 pl-4 ring-1 ring-inset ring-black/[0.06] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#141517]/20"
                    >
                      <input
                        type="text"
                        dir="auto"
                        disabled={activeSession.status === 'burned' || sendingChat}
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        placeholder={
                          activeSession.status === 'burned'
                            ? 'Bridge severed by buyer — messaging disabled'
                            : 'Message anonymous buyer via shielded relay...'
                        }
                        className="flex-1 bg-transparent text-sm text-[#141517] placeholder:text-[#8B8F97] focus:outline-none disabled:opacity-50"
                      />
                      <motion.button
                        type="submit"
                        whileTap={{ scale: 0.92 }}
                        disabled={
                          activeSession.status === 'burned' || sendingChat || !chatText.trim()
                        }
                        aria-label="Send message"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0E8A5F] text-white shadow-ios-sm transition-opacity hover:opacity-95 disabled:opacity-40"
                      >
                        <Send className="h-4 w-4" />
                      </motion.button>
                    </form>
                  </section>

                  {/* Bottom Utility Grid: QR Viewing Check-in & Double-Blind Review */}
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    {/* Broker QR Viewing Check-In */}
                    <section className="ios-card rounded-[24px] p-5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-semibold text-[#141517]">
                          QR Viewing Check-In
                        </h3>
                        <QrCode className="h-4 w-4 text-[#0E8A5F]" />
                      </div>

                      {!sessionViewing ? (
                        <p className="mt-3 text-xs leading-relaxed text-[#686C74]">
                          No viewing pass scheduled for this private line yet. Once the buyer
                          issues a QR pass, verify arrival on-site here.
                        </p>
                      ) : (
                        <div className="mt-3.5 space-y-3.5">
                          <div className="ios-inset rounded-2xl p-4">
                            <div className="text-sm font-semibold text-[#141517]">
                              {sessionViewing.projectName}
                            </div>
                            <div className="mt-1.5 inline-flex rounded-full bg-white px-2.5 py-0.5 font-mono text-xs font-semibold text-[#0B6E4B] ring-1 ring-black/[0.06]">
                              {sessionViewing.qrToken}
                            </div>
                            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-black/[0.05] pt-2.5 text-xs">
                              <div>
                                <span className="text-[#686C74]">Buyer: </span>
                                <span
                                  className={`font-semibold ${
                                    sessionViewing.checkedInBuyer
                                      ? 'text-[#0E8A5F]'
                                      : 'text-[#8A631D]'
                                  }`}
                                >
                                  {sessionViewing.checkedInBuyer ? 'Checked In' : 'Pending'}
                                </span>
                              </div>
                              <div>
                                <span className="text-[#686C74]">Advisor: </span>
                                <span
                                  className={`font-semibold ${
                                    sessionViewing.checkedInBroker
                                      ? 'text-[#0E8A5F]'
                                      : 'text-[#8A631D]'
                                  }`}
                                >
                                  {sessionViewing.checkedInBroker ? 'Checked In' : 'Pending'}
                                </span>
                              </div>
                            </div>
                          </div>

                          {!sessionViewing.checkedInBroker && (
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.98 }}
                              disabled={checkingInBroker}
                              onClick={() => void handleBrokerCheckin()}
                              className="w-full rounded-full bg-[#0E8A5F] px-4 py-2.5 text-xs font-semibold text-white shadow-ios-sm transition-opacity hover:opacity-95 disabled:opacity-50"
                            >
                              {checkingInBroker
                                ? 'Verifying Arrival...'
                                : 'Verify Advisor Arrival via QR'}
                            </motion.button>
                          )}
                        </div>
                      )}
                    </section>

                    {/* Broker Double-Blind Review */}
                    <section className="ios-card rounded-[24px] p-5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-semibold text-[#141517]">
                          Double-Blind Review
                        </h3>
                        {sessionReview && (
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              sessionReview.revealed
                                ? 'bg-[#0E8A5F]/10 text-[#0B6E4B]'
                                : sessionReview.brokerSubmitted
                                  ? 'bg-[#B68938]/12 text-[#8A631D]'
                                  : 'bg-[#F4F2ED] text-[#686C74]'
                            }`}
                          >
                            {sessionReview.revealed
                              ? 'Unlocked'
                              : sessionReview.brokerSubmitted
                                ? 'Sealed'
                                : 'Pending'}
                          </span>
                        )}
                      </div>

                      {sessionReview?.revealed ? (
                        <div className="mt-3.5 space-y-2.5 text-xs">
                          <div className="rounded-2xl bg-[#ECFDF5] p-3.5 ring-1 ring-inset ring-[#0E8A5F]/20">
                            <div className="flex items-center justify-between font-semibold text-[#141517]">
                              <span>Buyer Rated You</span>
                              <span className="tabular-nums text-[#8A631D]">
                                {sessionReview.buyerRating?.score ?? '—'}/5
                              </span>
                            </div>
                            <p className="mt-1 leading-relaxed text-[#0B6E4B]">
                              &ldquo;{sessionReview.buyerRating?.comment}&rdquo;
                            </p>
                          </div>
                          <div className="ios-inset rounded-2xl p-3.5">
                            <div className="flex items-center justify-between font-semibold text-[#141517]">
                              <span>Your Rating of {activeSession.blindBuyerId}</span>
                              <span className="tabular-nums text-[#8A631D]">
                                {sessionReview.brokerRating?.score ?? '—'}/5
                              </span>
                            </div>
                            <p className="mt-1 leading-relaxed text-[#4E525A]">
                              &ldquo;{sessionReview.brokerRating?.comment}&rdquo;
                            </p>
                          </div>
                        </div>
                      ) : sessionReview?.brokerSubmitted ? (
                        <div className="mt-3.5 rounded-2xl bg-[#FFFBEB] p-4 text-xs leading-relaxed text-[#8A631D] ring-1 ring-inset ring-[#B68938]/25">
                          Your review is sealed privately. Both ratings unlock simultaneously once{' '}
                          <span className="font-semibold">{activeSession.blindBuyerId}</span>{' '}
                          submits theirs.
                        </div>
                      ) : (
                        <form onSubmit={handleSubmitBrokerReview} className="mt-3.5 space-y-3">
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                onClick={() => setReviewScore(star)}
                                aria-label={`Rate buyer ${star} out of 5`}
                                className="rounded-full p-1 transition-transform hover:scale-110"
                              >
                                <Star
                                  className={`h-5 w-5 ${
                                    star <= reviewScore
                                      ? 'fill-[#B68938] text-[#B68938]'
                                      : 'text-[#D6D2C9]'
                                  }`}
                                />
                              </button>
                            ))}
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setReviewClearReq((v) => !v)}
                              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                                reviewClearReq
                                  ? 'bg-[#0E8A5F]/12 text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/25'
                                  : 'bg-[#F4F2ED] text-[#686C74]'
                              }`}
                            >
                              Clear requirements
                            </button>
                            <button
                              type="button"
                              onClick={() => setReviewRespectful((v) => !v)}
                              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                                reviewRespectful
                                  ? 'bg-[#0E8A5F]/12 text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/25'
                                  : 'bg-[#F4F2ED] text-[#686C74]'
                              }`}
                            >
                              Respectful &amp; punctual
                            </button>
                          </div>

                          <input
                            type="text"
                            value={reviewComment}
                            onChange={(e) => setReviewComment(e.target.value)}
                            placeholder="Optional note (revealed only when both submit)..."
                            className={INPUT_CLASS}
                          />

                          <motion.button
                            type="submit"
                            whileTap={{ scale: 0.98 }}
                            disabled={submittingReview}
                            className="w-full rounded-full bg-[#141517] px-4 py-2.5 text-xs font-semibold text-white shadow-ios-sm transition-colors hover:bg-[#24262B] disabled:opacity-50"
                          >
                            {submittingReview ? 'Sealing Review...' : 'Seal Advisor Blind Review'}
                          </motion.button>
                        </form>
                      )}
                    </section>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        )}

        {/* TAB 3: COMPLIANCE SAAS SEAT & 48-HOUR COMMISSION PAYOUT WALLET */}
        {tab === 'billing' && (
          <motion.div
            key="broker-billing"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: EASE_APPLE }}
            className="space-y-6"
          >
            {/* Compliance SaaS Seat Plans */}
            <section className="ios-card rounded-[28px] p-6 sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="flex items-center gap-2 font-editorial text-2xl font-medium text-[#141517]">
                    <CreditCard className="h-5 w-5 text-[#0E8A5F]" />
                    Broker Compliance SaaS Seat
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#686C74]">
                    Your seat covers 100% of carrier-compliant masked DID telephony, NTRA / UAE Res.
                    56 audit logs, and priority intent-verified brief routing.
                  </p>
                </div>
                {billing?.subscription && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0E8A5F]/10 px-3.5 py-1.5 text-xs font-semibold text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/20">
                    Active: {billing.subscription.planLabel}
                  </span>
                )}
              </div>

              {loadingBilling && !billing ? (
                <div className="py-8 text-center text-xs text-[#686C74]">
                  Loading compliance seat &amp; commission ledger…
                </div>
              ) : (
                <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
                  {(billing?.availablePlans ?? []).map((plan) => {
                    const isCurrent = billing?.subscription.planKey === plan.planKey;
                    return (
                      <div
                        key={plan.planKey}
                        className={`flex flex-col justify-between rounded-[22px] p-5 transition-all ${
                          isCurrent
                            ? 'bg-[#141517] text-white shadow-ios-md'
                            : 'bg-[#FAF9F6] text-[#141517] ring-1 ring-inset ring-black/[0.06]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold">{plan.planLabel}</span>
                            {isCurrent && (
                              <span className="rounded-full bg-[#34D399]/20 px-2.5 py-0.5 text-[10px] font-semibold text-[#34D399]">
                                Current
                              </span>
                            )}
                          </div>
                          <div className="mt-3 text-2xl font-semibold tabular-nums">
                            {plan.monthlyFee === 0
                              ? 'Free'
                              : `${plan.currency} ${plan.monthlyFee.toLocaleString('en-US')}/mo`}
                          </div>
                          <div
                            className={`mt-1 text-xs ${
                              isCurrent ? 'text-white/75' : 'text-[#686C74]'
                            }`}
                          >
                            {plan.maskedMinutesIncluded} masked DID minutes included
                          </div>
                          <ul
                            className={`mt-4 space-y-1.5 text-xs ${
                              isCurrent ? 'text-white/85' : 'text-[#4E525A]'
                            }`}
                          >
                            {plan.features.map((f) => (
                              <li key={f} className="flex items-start gap-1.5">
                                <CheckCircle2
                                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                    isCurrent ? 'text-[#34D399]' : 'text-[#0E8A5F]'
                                  }`}
                                />
                                <span>{f}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <button
                          type="button"
                          disabled={isCurrent || updatingPlanKey !== null}
                          onClick={() => void handleSelectPlan(plan.planKey)}
                          className={`mt-5 w-full rounded-full py-2.5 text-xs font-semibold transition-all disabled:opacity-50 ${
                            isCurrent
                              ? 'bg-white/15 text-white'
                              : 'bg-[#141517] text-white hover:bg-[#24262B]'
                          }`}
                        >
                          {isCurrent
                            ? 'Active Plan'
                            : updatingPlanKey === plan.planKey
                              ? 'Updating…'
                              : `Switch to ${plan.planLabel}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Protected Commission Ledger & 48-Hour Accelerated Payout Wallet */}
            <section className="ios-card rounded-[28px] p-6 sm:p-7">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="flex items-center gap-2 font-editorial text-2xl font-medium text-[#141517]">
                    <Wallet className="h-5 w-5 text-[#B68938]" />
                    Protected Commission Ledger &amp; 48-Hour Advance Wallet
                  </h2>
                  <p className="mt-1 text-xs text-[#686C74]">
                    Every Smart Reveal locks your 70% developer commission attribution. Request a
                    70% accelerated payout within 48 hours instead of waiting 120 days.
                  </p>
                </div>
                {billing && (
                  <div className="flex flex-wrap gap-3 text-right">
                    <div className="rounded-2xl bg-[#FAF9F6] px-4 py-2.5 ring-1 ring-black/[0.06]">
                      <div className="text-[11px] text-[#686C74]">Protected Payouts</div>
                      <div className="text-base font-semibold tabular-nums text-[#141517]">
                        {formatMoney(billing.totals.protectedGrossPayout, billing.totals.currency)}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[#ECFDF5] px-4 py-2.5 ring-1 ring-[#0E8A5F]/20">
                      <div className="text-[11px] text-[#0B6E4B]">48h Advanced</div>
                      <div className="text-base font-semibold tabular-nums text-[#0B6E4B]">
                        {formatMoney(billing.totals.advancedTotal, billing.totals.currency)}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-5 space-y-3">
                {billing && billing.certificates.length > 0 ? (
                  billing.certificates.map((cert) => {
                    const certId = cert.certId ?? cert.id ?? '';
                    const advance = billing.advances.find((a) => a.certId === certId);
                    const payoutAmount = cert.brokerPayoutAmount ?? 0;
                    const certCurrency = cert.currency ?? currency;
                    return (
                      <div
                        key={certId}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] bg-[#FAF9F6] p-4 ring-1 ring-inset ring-black/[0.06]"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[#141517]">
                              {certId}
                            </span>
                            <span className="rounded-full bg-[#0E8A5F]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0B6E4B]">
                              Unit {cert.unitCode}
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-[#686C74] tabular-nums">
                            Agreed Price: {formatMoney(cert.agreedPrice ?? 0, certCurrency)} · Your
                            70% Payout:{' '}
                            <strong className="text-[#141517]">
                              {formatMoney(payoutAmount, certCurrency)}
                            </strong>
                          </div>
                        </div>

                        {advance ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-3.5 py-1.5 text-xs font-semibold text-[#0B6E4B] ring-1 ring-[#0E8A5F]/25 tabular-nums">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            48h Advance Approved ({formatMoney(advance.netDisbursementAmount, advance.currency)})
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={advancingCertId === certId}
                            onClick={() => void handleRequestAdvance(certId)}
                            className="rounded-full bg-[#141517] px-4 py-2 text-xs font-semibold text-white shadow-ios-sm transition-colors hover:bg-[#23252A] disabled:opacity-50"
                          >
                            {advancingCertId === certId
                              ? 'Approving 48h Advance…'
                              : 'Request 48h Advance (70%)'}
                          </button>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div className="rounded-2xl bg-[#FAF9F6] px-5 py-8 text-center text-xs text-[#686C74] ring-1 ring-black/[0.05]">
                    No locked Master Client Protection Certificates yet for this advisor. Once a
                    buyer completes Smart Reveal on your channel, your protected commission and
                    48-hour advance button appear here automatically.
                  </div>
                )}
              </div>
            </section>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Native iOS Masked Call Sheet */}
      <MaskedCallSheet call={callSheet} onClose={() => setCallSheet(null)} />
    </div>
  );
}
