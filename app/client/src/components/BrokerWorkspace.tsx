import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Briefcase,
  CheckCircle2,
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
  Star,
  UserPlus,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type {
  Broker,
  DemandBrief,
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

interface BrokerWorkspaceProps {
  market: Market;
  onDataMutated?: () => void;
}

type BrokerTab = 'feed' | 'channels';

export function BrokerWorkspace({ market, onDataMutated }: BrokerWorkspaceProps) {
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [selectedBrokerId, setSelectedBrokerId] = useState<string>('');
  const [loadingBrokers, setLoadingBrokers] = useState(false);

  // Feed data
  const [activeBroker, setActiveBroker] = useState<Broker | null>(null);
  const [briefs, setBriefs] = useState<DemandBrief[]>([]);
  const [sessions, setSessions] = useState<MaskedSession[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(false);

  const [tab, setTab] = useState<BrokerTab>('feed');

  // Register new broker form
  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [regName, setRegName] = useState('');
  const [regAgency, setRegAgency] = useState('');
  const [regAuthority, setRegAuthority] = useState<LicenseAuthority>(
    market === 'cairo' ? 'GOEIC' : 'DLD_RERA',
  );
  const [regLicenseNumber, setRegLicenseNumber] = useState(
    market === 'cairo' ? 'GOEIC-2026-8841' : 'RERA-61924',
  );
  const [regDistricts, setRegDistricts] = useState(
    market === 'cairo' ? 'New Cairo, Sheikh Zayed' : 'Dubai Hills, Dubai Marina',
  );
  const [registering, setRegistering] = useState(false);

  // Submit Blind Proposal form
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

  // Active broker channel detail
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<MaskedSession | null>(null);
  const [sessionViewing, setSessionViewing] = useState<Viewing | null>(null);
  const [sessionReview, setSessionReview] = useState<DoubleBlindReview | null>(null);
  const [loadingSession, setLoadingSession] = useState(false);

  // Broker chat & redial tester
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [redialing, setRedialing] = useState(false);
  const [callResult, setCallResult] = useState<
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

  const currency = getCurrencyForMarket(market);

  useEffect(() => {
    setRegAuthority(market === 'cairo' ? 'GOEIC' : 'DLD_RERA');
    setRegLicenseNumber(market === 'cairo' ? 'GOEIC-2026-8841' : 'RERA-61924');
    setRegDistricts(
      market === 'cairo' ? 'New Cairo, Sheikh Zayed' : 'Dubai Hills, Dubai Marina',
    );
    setPropProject(market === 'cairo' ? 'Mountain View iCity' : 'Park Heights — Dubai Hills');
    setPropDistrict(market === 'cairo' ? 'New Cairo' : 'Dubai Hills');
    setPropTotalPrice(market === 'cairo' ? 13200000 : 2950000);
    setPropDownPayment(market === 'cairo' ? 2000000 : 600000);
    setLastSubmittedProposal(null);
    setSelectedSessionId(null);
    setActiveSession(null);
    setCallResult(null);
  }, [market]);

  const loadBrokers = useCallback(async () => {
    setLoadingBrokers(true);
    try {
      const res = await api.getBrokers(market);
      setBrokers(res.brokers ?? []);
      setSelectedBrokerId((prev) => {
        if (prev && res.brokers.some((b) => b.id === prev)) return prev;
        return res.brokers[0]?.id ?? '';
      });
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to load brokers',
      });
    } finally {
      setLoadingBrokers(false);
    }
  }, [market]);

  useEffect(() => {
    void loadBrokers();
  }, [loadBrokers]);

  const loadBrokerFeed = useCallback(
    async (brokerId: string) => {
      if (!brokerId) return;
      setLoadingFeed(true);
      try {
        const res = await api.getBrokerFeed(brokerId);
        setBriefs(res.briefs ?? []);
        setSessions(res.sessions ?? []);
        setProposals(res.proposals ?? []);
        const matched = res.broker ?? brokers.find((b) => b.id === brokerId) ?? null;
        if (matched) setActiveBroker(matched);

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
          text: err instanceof Error ? err.message : 'Failed to load broker demand feed',
        });
      } finally {
        setLoadingFeed(false);
      }
    },
    [brokers],
  );

  useEffect(() => {
    if (selectedBrokerId) {
      const b = brokers.find((item) => item.id === selectedBrokerId) ?? null;
      if (b) setActiveBroker(b);
      void loadBrokerFeed(selectedBrokerId);
    }
  }, [selectedBrokerId, brokers, loadBrokerFeed]);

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
        text: err instanceof Error ? err.message : 'Failed to load session',
      });
    } finally {
      setLoadingSession(false);
    }
  }, []);

  useEffect(() => {
    if (selectedSessionId) {
      setCallResult(null);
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

  const handleRegisterBroker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim() || !regAgency.trim() || !regLicenseNumber.trim()) return;
    setRegistering(true);
    try {
      const districtArr = regDistricts
        .split(',')
        .map((d) => d.trim())
        .filter(Boolean);
      const res = await api.registerBroker({
        name: regName.trim(),
        agencyName: regAgency.trim(),
        market,
        districts: districtArr.length > 0 ? districtArr : [market === 'cairo' ? 'New Cairo' : 'Dubai Hills Estate'],
        licenseAuthority: regAuthority,
        licenseNumber: regLicenseNumber.trim(),
      });
      await loadBrokers();
      setSelectedBrokerId(res.broker.id);
      setShowRegisterForm(false);
      setRegName('');
      setRegAgency('');
      setBanner({
        tone: 'ok',
        text: `Broker ${res.broker.name} verified by AI Ops Copilot (${res.broker.licenseAuthority} ${res.broker.licenseNumber}).`,
      });
      onDataMutated?.();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Broker registration failed',
      });
    } finally {
      setRegistering(false);
    }
  };

  const applyRealisticPreset = () => {
    if (market === 'cairo') {
      setPropProject('Mountain View iCity');
      setPropDistrict(selectedBrief?.district ?? 'New Cairo');
      setPropUnitType(selectedBrief?.unitType ?? '3BR Apartment');
      setPropAreaSqm(175);
      setPropTotalPrice(13200000);
      setPropDownPayment(2000000);
      setPropYears(8);
      setPropMaintenancePct(8);
      setPropDeliveryYear(2028);
      setPropNotes('Verified developer stack facing central park. Exact price sheet attached in viewing.');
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
      setPropNotes('High-floor vacant unit, DLD-verified title deed ready for mortgage or cash transfer.');
    }
  };

  const applyBaitPricePreset = () => {
    if (market === 'cairo') {
      setPropProject('Flash Promo Towers (Unverified)');
      setPropDistrict(selectedBrief?.district ?? 'New Cairo');
      setPropUnitType(selectedBrief?.unitType ?? '3BR Apartment');
      setPropAreaSqm(200);
      setPropTotalPrice(6800000); // ~34,000 EGP/sqm — severely below New Cairo median!
      setPropDownPayment(700000);
      setPropYears(10);
      setPropMaintenancePct(14);
      setPropDeliveryYear(2030);
      setPropNotes('Urgent distress deal! Limited offer today only, call fast.');
    } else {
      setPropProject('Super Discount Suites');
      setPropDistrict(selectedBrief?.district ?? 'Dubai Hills Estate');
      setPropUnitType(selectedBrief?.unitType ?? '2BR Apartment');
      setPropAreaSqm(135);
      setPropTotalPrice(1350000); // ~10,000 AED/sqm — drastically below Dubai median!
      setPropDownPayment(250000);
      setPropYears(7);
      setPropMaintenancePct(6);
      setPropDeliveryYear(2029);
      setPropNotes('Exclusive distressed unit 45% below market, reserve immediately!');
    }
  };

  const handleSubmitProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBrokerId || !targetBriefId) return;
    setSubmittingProp(true);
    setLastSubmittedProposal(null);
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
      if (res.complianceStrike || res.proposal.aiAudit.baitPriceFlag) {
        await loadBrokers();
      }
      await loadBrokerFeed(selectedBrokerId);
      const strikeSuffix = res.notesRedacted
        ? ' Anti-Leakage Scrubber also redacted contact details in notes (-8 Merit strike).'
        : '';
      setBanner({
        tone: res.proposal.aiAudit.baitPriceFlag || res.notesRedacted ? 'warn' : 'ok',
        text: res.proposal.aiAudit.baitPriceFlag
          ? `Proposal submitted, but AI Auditor flagged BAIT-PRICE WARNING (${formatExactMoney(res.proposal.aiAudit.pricePerSqm, currency)}/sqm vs median ${formatExactMoney(res.proposal.aiAudit.marketMedianPerSqm, currency)}/sqm).${strikeSuffix}`
          : res.notesRedacted
            ? `Proposal delivered blindly to ${selectedBrief?.blindBuyerId ?? 'buyer'}, but Anti-Leakage Scrubber redacted off-platform contact details in notes (-8 Merit strike).`
            : `Proposal passed AI Audit and delivered blindly to ${selectedBrief?.blindBuyerId ?? 'buyer'}.`,
      });
      onDataMutated?.();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Proposal submission failed',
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
        await loadBrokers();
        await loadBrokerFeed(selectedBrokerId);
        setBanner({
          tone: 'warn',
          text: `ANTI-LEAKAGE GUARDIAN TRIGGERED: Contact details redacted (${res.message.redactionReason ?? 'poaching attempt'}). Compliance strike logged and Broker Merit Score penalized!`,
        });
      }
      onDataMutated?.();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to send broker message',
      });
    } finally {
      setSendingChat(false);
    }
  };

  const handleBrokerRedial = async () => {
    if (!activeSession) return;
    setRedialing(true);
    setCallResult(null);
    try {
      const res = await api.placeMaskedCall(activeSession.id, { callerRole: 'broker' });
      setCallResult({ kind: 'connected', data: res });
    } catch (err) {
      if (err instanceof ApiError) {
        setCallResult({
          kind: 'rejected',
          status: err.status,
          code: err.code,
          error: err.message,
        });
      } else {
        setCallResult({
          kind: 'rejected',
          status: 500,
          error: err instanceof Error ? err.message : 'Call failed',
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
      await loadBrokers();
      setBanner({
        tone: 'ok',
        text: res.holdReleased
          ? `Broker arrival verified for ${res.viewing.projectName}. Viewing completed and buyer Silver hold released.`
          : `Broker arrival verified for ${res.viewing.projectName}.`,
      });
      onDataMutated?.();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Broker check-in failed',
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
        comment: reviewComment.trim() || 'Well-prepared buyer with realistic budget band and punctual viewing.',
      });
      setSessionReview(res.review);
      setReviewComment('');
      setBanner({
        tone: 'ok',
        text: res.review.revealed
          ? 'Both sides submitted — Double-Blind Review mutually unlocked!'
          : 'Broker review sealed until buyer submits their rating.',
      });
      onDataMutated?.();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to submit broker review',
      });
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="space-y-6">
      {banner && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm animate-veil-reveal ${
            banner.tone === 'ok'
              ? 'border-[#1B4A3B] bg-[#0D261F]/80 text-[#BCECD9]'
              : banner.tone === 'warn'
                ? 'border-[#523B18] bg-[#291F0F]/80 text-[#F4D08B]'
                : 'border-[#5C1F25] bg-[#2B1215]/80 text-[#F7B0B3]'
          }`}
        >
          <span className="leading-relaxed">{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="shrink-0 rounded p-0.5 text-current/70 hover:bg-white/5 hover:text-current"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT RAIL: Broker Persona & Merit Profile */}
        <aside className="space-y-5 lg:col-span-4">
          <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#F2EFE9]">Verified Broker Persona</h2>
              <button
                type="button"
                onClick={() => setShowRegisterForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#283340] bg-[#171D25] px-2.5 py-1.5 text-xs font-medium text-[#E5E9EF] hover:border-[#39485A]"
              >
                <UserPlus className="h-3.5 w-3.5 text-[#D4AF6A]" />
                {showRegisterForm ? 'Cancel' : 'Register'}
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <label htmlFor="broker-selector" className="sr-only">
                Select active broker
              </label>
              <select
                id="broker-selector"
                value={selectedBrokerId}
                onChange={(e) => setSelectedBrokerId(e.target.value)}
                className="w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 text-sm text-[#F2EFE9]"
              >
                {brokers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} — {b.tier.toUpperCase()} ({b.meritScore})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  void loadBrokers();
                  if (selectedBrokerId) void loadBrokerFeed(selectedBrokerId);
                }}
                disabled={loadingBrokers || loadingFeed}
                className="rounded-lg border border-[#26303D] bg-[#0D1116] p-2 text-[#9CA6B4] hover:text-[#F2EFE9]"
                title="Refresh broker console"
              >
                <RefreshCw className={`h-4 w-4 ${loadingBrokers || loadingFeed ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {showRegisterForm && (
              <form
                onSubmit={handleRegisterBroker}
                className="mt-4 space-y-3 rounded-lg border border-[#283442] bg-[#0D1116] p-4 animate-veil-reveal"
              >
                <div className="text-xs font-semibold text-[#F2EFE9]">Register Licensed Broker</div>
                <div>
                  <label htmlFor="reg-name" className="block text-xs text-[#9CA6B4]">
                    Broker Full Name
                  </label>
                  <input
                    id="reg-name"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder={market === 'cairo' ? 'Omar Mansour' : 'Layla Al-Hashimi'}
                    className="mt-1 w-full rounded-md border border-[#26303D] bg-[#11161C] px-3 py-1.5 text-sm text-[#F2EFE9]"
                  />
                </div>
                <div>
                  <label htmlFor="reg-agency" className="block text-xs text-[#9CA6B4]">
                    Brokerage Agency
                  </label>
                  <input
                    id="reg-agency"
                    required
                    value={regAgency}
                    onChange={(e) => setRegAgency(e.target.value)}
                    placeholder={market === 'cairo' ? 'Nile Crest Advisory' : 'Emirates Prime Realty'}
                    className="mt-1 w-full rounded-md border border-[#26303D] bg-[#11161C] px-3 py-1.5 text-sm text-[#F2EFE9]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="reg-authority" className="block text-xs text-[#9CA6B4]">
                      Authority
                    </label>
                    <select
                      id="reg-authority"
                      value={regAuthority}
                      onChange={(e) => setRegAuthority(e.target.value as LicenseAuthority)}
                      className="mt-1 w-full rounded-md border border-[#26303D] bg-[#11161C] px-2.5 py-1.5 text-xs text-[#F2EFE9]"
                    >
                      <option value="GOEIC">GOEIC (Egypt)</option>
                      <option value="DLD_RERA">DLD_RERA (Dubai)</option>
                      <option value="REGA_FAL">REGA_FAL (KSA)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="reg-lic" className="block text-xs text-[#9CA6B4]">
                      License Number
                    </label>
                    <input
                      id="reg-lic"
                      required
                      value={regLicenseNumber}
                      onChange={(e) => setRegLicenseNumber(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[#26303D] bg-[#11161C] px-2.5 py-1.5 font-mono text-xs text-[#F2EFE9]"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="reg-dist" className="block text-xs text-[#9CA6B4]">
                    Coverage Districts (comma-separated)
                  </label>
                  <input
                    id="reg-dist"
                    required
                    value={regDistricts}
                    onChange={(e) => setRegDistricts(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#26303D] bg-[#11161C] px-3 py-1.5 text-xs text-[#F2EFE9]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={registering}
                  className="w-full rounded-lg bg-[#D4AF6A] px-3 py-2 text-xs font-semibold text-[#161108] hover:bg-[#E2BF7D] disabled:opacity-50"
                >
                  {registering ? 'Verifying License...' : 'Verify License & Join Merit Pool'}
                </button>
              </form>
            )}

            {activeBroker && (
              <div className="mt-4 space-y-3 rounded-lg border border-[#1E2732] bg-[#0D1116] p-4">
                {activeBroker.suspended && (
                  <div className="flex items-center gap-2 rounded-md border border-[#5C1F25] bg-[#2B1215] px-3 py-2 text-xs font-medium text-[#FF9296]">
                    <ShieldOff className="h-4 w-4 shrink-0 text-[#E5484D]" />
                    <span>Broker Account Suspended — Feed & Proposals Restricted</span>
                  </div>
                )}

                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-base font-semibold text-[#F2EFE9]">{activeBroker.name}</div>
                    <div className="text-xs text-[#9CA6B4]">{activeBroker.agencyName}</div>
                  </div>
                  <BrokerTierBadge tier={activeBroker.tier} />
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 rounded border border-[#1B4A3B] bg-[#0D261F] px-2 py-0.5 font-mono text-[11px] text-[#7BE3BC]">
                    <BadgeCheck className="h-3.5 w-3.5 text-[#18A874]" />
                    {activeBroker.licenseAuthority} {activeBroker.licenseNumber}
                  </span>
                </div>

                <dl className="grid grid-cols-2 gap-3 border-t border-[#1D2530] pt-3">
                  <div>
                    <dt className="text-[11px] text-[#7F8B9B]">Merit Score</dt>
                    <dd className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#F2EFE9]">
                      {activeBroker.meritScore}
                      <span className="text-xs font-normal text-[#7F8B9B]">/100</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#7F8B9B]">Quote Accuracy</dt>
                    <dd className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#53D8A8]">
                      {activeBroker.accuracyRate}%
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#7F8B9B]">Response SLA</dt>
                    <dd className="mt-0.5 font-mono text-sm text-[#D6DCE5]">
                      {activeBroker.responseSlaMinutes} min
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#7F8B9B]">Compliance Strikes</dt>
                    <dd
                      className={`mt-0.5 font-mono text-sm font-semibold ${
                        activeBroker.complianceStrikes > 0 ? 'text-[#F58A8E]' : 'text-[#53D8A8]'
                      }`}
                    >
                      {activeBroker.complianceStrikes} / 5
                    </dd>
                  </div>
                </dl>

                <div className="border-t border-[#1D2530] pt-3">
                  <div className="text-[11px] text-[#7F8B9B]">Assigned Districts</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {activeBroker.districts.map((d) => (
                      <span
                        key={d}
                        className="rounded border border-[#242E3B] bg-[#131921] px-2 py-0.5 text-[11px] text-[#B8C2CF]"
                      >
                        {d}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Broker Active Masked Sessions Sidebar */}
          <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F2EFE9]">Masked Buyer Channels</h3>
              <span className="font-mono text-xs text-[#7F8B9B]">{sessions.length}</span>
            </div>

            <div className="mt-3 space-y-2">
              {sessions.length === 0 ? (
                <p className="text-xs text-[#7F8B9B]">
                  No active buyer channels yet. Submit a proposal and open a channel from the Buyer Workspace.
                </p>
              ) : (
                sessions.map((sess) => {
                  const isSel = sess.id === selectedSessionId && tab === 'channels';
                  return (
                    <button
                      key={sess.id}
                      type="button"
                      onClick={() => {
                        setSelectedSessionId(sess.id);
                        setTab('channels');
                      }}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${
                        isSel
                          ? 'border-[#18A874] bg-[#0D261F]/40'
                          : 'border-[#1E2732] bg-[#0D1116] hover:border-[#324052]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#F2EFE9]">
                          {sess.blindBuyerId}
                        </span>
                        <SessionStatusBadge status={sess.status} />
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-[#8A95A5]">
                        <span>{sess.proxyDid}</span>
                        <span>{sess.id}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </aside>

        {/* RIGHT STAGE: Blind Demand Feed + Proposal Form OR Broker Masked Channel */}
        <div className="space-y-5 lg:col-span-8">
          <nav
            aria-label="Broker console sections"
            className="grid grid-cols-2 gap-2 rounded-xl border border-[#222B36] bg-[#11161C] p-1.5"
          >
            <button
              type="button"
              onClick={() => setTab('feed')}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                tab === 'feed'
                  ? 'bg-[#1A222C] text-[#F2EFE9]'
                  : 'text-[#8A95A5] hover:text-[#D3DBE6]'
              }`}
            >
              <Briefcase className="h-4 w-4 text-[#D4AF6A]" />
              Blind Demand Feed & Proposals ({briefs.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('channels')}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                tab === 'channels'
                  ? 'bg-[#1A222C] text-[#F2EFE9]'
                  : 'text-[#8A95A5] hover:text-[#D3DBE6]'
              }`}
            >
              <MessageSquare className="h-4 w-4 text-[#18A874]" />
              Masked Chat & Redial Tester ({sessions.length})
            </button>
          </nav>

          {tab === 'feed' && (
            <div className="space-y-5">
              {/* Zero-PII Demand Feed */}
              <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-[#F2EFE9]">Tiered Blind Demand Feed</h2>
                    <p className="mt-0.5 text-xs text-[#9CA6B4]">
                      Zero buyer PII displayed. Compete strictly on verified inventory, honest price per sqm, and clear terms.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-[#1B4A3B] bg-[#0D261F] px-2.5 py-1 text-xs font-medium text-[#7BE3BC]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#18A874]" />
                    Zero Phone / Name Access
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  {loadingFeed ? (
                    <p className="py-8 text-center text-xs text-[#8A95A5]">Loading anonymous briefs...</p>
                  ) : briefs.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[#8A95A5]">
                      No tier-matched briefs available in {market} yet. Publish one from the Buyer App.
                    </p>
                  ) : (
                    briefs.map((brief) => {
                      const isTarget = brief.id === targetBriefId;
                      return (
                        <div
                          key={brief.id}
                          onClick={() => setTargetBriefId(brief.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setTargetBriefId(brief.id);
                            }
                          }}
                          className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                            isTarget
                              ? 'border-[#D4AF6A] bg-[#171510]'
                              : 'border-[#1E2732] bg-[#0D1116] hover:border-[#324052]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="font-mono text-sm font-semibold text-[#F2EFE9]">
                                {brief.blindBuyerId}
                              </span>
                              <IntentTierBadge tier={brief.intentTier} />
                              <span className="rounded border border-[#242E3B] bg-[#131921] px-2 py-0.5 font-mono text-[11px] text-[#B8C2CF]">
                                Trust {brief.buyerTrustScore}/100
                              </span>
                              <span className="rounded border border-[#242E3B] bg-[#131921] px-2 py-0.5 font-mono text-[11px] text-[#7BE3BC]">
                                Clarity {brief.clarityScore}/100
                              </span>
                            </div>
                            <span className="font-mono text-xs text-[#8A95A5]">{brief.id}</span>
                          </div>

                          <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                            <div>
                              <div className="text-[#7F8B9B]">Requirement</div>
                              <div className="mt-0.5 font-medium text-[#F2EFE9]">
                                {brief.unitType} — {brief.district}
                              </div>
                            </div>
                            <div>
                              <div className="text-[#7F8B9B]">Budget Band</div>
                              <div className="mt-0.5 font-mono font-medium tabular-nums text-[#E5C687]">
                                {formatMoney(brief.budgetMin, brief.currency)} – {formatMoney(brief.budgetMax, brief.currency)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[#7F8B9B]">Down Payment</div>
                              <div className="mt-0.5 font-mono text-[#E5E9EF]">
                                {formatMoney(brief.downPayment, brief.currency)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[#7F8B9B]">Payment & Horizon</div>
                              <div className="mt-0.5 text-[#D2DAE4]">
                                {formatPaymentMode(brief.paymentMode)} ({brief.timelineDays}d)
                              </div>
                            </div>
                          </div>

                          {brief.financialBadge && (
                            <div className="mt-2.5 text-xs text-[#E5C687]">{brief.financialBadge}</div>
                          )}
                          {brief.notes && (
                            <p dir="auto" className="mt-2 text-xs text-[#9CA6B4]">
                              Brief note: “{brief.notes}”
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </section>

              {/* Structured Blind Proposal Composer */}
              <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[#F2EFE9]">Submit Structured Blind Proposal</h3>
                    <p className="mt-0.5 text-xs text-[#9CA6B4]">
                      Target brief:{' '}
                      <span className="font-mono text-[#F2EFE9]">
                        {selectedBrief ? `${selectedBrief.id} (${selectedBrief.blindBuyerId})` : 'Select a brief above'}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={applyRealisticPreset}
                      className="rounded-md border border-[#1B4A3B] bg-[#0D261F] px-3 py-1.5 text-xs font-medium text-[#7BE3BC] hover:bg-[#13362C]"
                    >
                      Fill Realistic Quote
                    </button>
                    <button
                      type="button"
                      onClick={applyBaitPricePreset}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#6E232A] bg-[#2B1215] px-3 py-1.5 text-xs font-medium text-[#FF9296] hover:bg-[#3B171B]"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Test Bait Price
                    </button>
                  </div>
                </div>

                <form onSubmit={handleSubmitProposal} className="mt-4 space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label htmlFor="prop-project" className="block text-xs text-[#9CA6B4]">
                        Project Name
                      </label>
                      <input
                        id="prop-project"
                        required
                        value={propProject}
                        onChange={(e) => setPropProject(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 text-sm text-[#F2EFE9]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prop-district" className="block text-xs text-[#9CA6B4]">
                        District
                      </label>
                      <input
                        id="prop-district"
                        required
                        value={propDistrict}
                        onChange={(e) => setPropDistrict(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 text-sm text-[#F2EFE9]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prop-unit" className="block text-xs text-[#9CA6B4]">
                        Unit Type
                      </label>
                      <input
                        id="prop-unit"
                        required
                        value={propUnitType}
                        onChange={(e) => setPropUnitType(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 text-sm text-[#F2EFE9]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div>
                      <label htmlFor="prop-area" className="block text-xs text-[#9CA6B4]">
                        Area (sqm)
                      </label>
                      <input
                        id="prop-area"
                        type="number"
                        min={30}
                        required
                        value={propAreaSqm}
                        onChange={(e) => setPropAreaSqm(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 font-mono text-sm text-[#F2EFE9]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prop-total" className="block text-xs text-[#9CA6B4]">
                        Total Price ({currency})
                      </label>
                      <input
                        id="prop-total"
                        type="number"
                        required
                        value={propTotalPrice}
                        onChange={(e) => setPropTotalPrice(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 font-mono text-sm text-[#F2EFE9]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prop-dp" className="block text-xs text-[#9CA6B4]">
                        Down Payment ({currency})
                      </label>
                      <input
                        id="prop-dp"
                        type="number"
                        required
                        value={propDownPayment}
                        onChange={(e) => setPropDownPayment(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 font-mono text-sm text-[#F2EFE9]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prop-years" className="block text-xs text-[#9CA6B4]">
                        Installment Years
                      </label>
                      <input
                        id="prop-years"
                        type="number"
                        min={0}
                        max={25}
                        required
                        value={propYears}
                        onChange={(e) => setPropYears(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 font-mono text-sm text-[#F2EFE9]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prop-maint" className="block text-xs text-[#9CA6B4]">
                        Maintenance Fee (%)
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
                        className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 font-mono text-sm text-[#F2EFE9]"
                      />
                    </div>
                    <div>
                      <label htmlFor="prop-delivery" className="block text-xs text-[#9CA6B4]">
                        Delivery Year
                      </label>
                      <input
                        id="prop-delivery"
                        type="number"
                        min={2025}
                        max={2035}
                        required
                        value={propDeliveryYear}
                        onChange={(e) => setPropDeliveryYear(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 font-mono text-sm text-[#F2EFE9]"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="prop-notes" className="block text-xs text-[#9CA6B4]">
                      Proposal Notes (Scanned by Anti-Leakage Scrubber — phone numbers stripped)
                    </label>
                    <textarea
                      id="prop-notes"
                      rows={2}
                      dir="auto"
                      value={propNotes}
                      onChange={(e) => setPropNotes(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 text-sm text-[#F2EFE9]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-mono text-xs text-[#8A95A5]">
                      Est. {formatExactMoney(propAreaSqm > 0 ? propTotalPrice / propAreaSqm : 0, currency)}/sqm
                    </span>
                    <button
                      type="submit"
                      disabled={submittingProp || !targetBriefId || activeBroker?.suspended}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#18A874] px-4 py-2.5 text-sm font-semibold text-[#071510] hover:bg-[#1EC086] disabled:opacity-50"
                    >
                      <FilePlus2 className="h-4 w-4" />
                      {submittingProp ? 'Running AI Audit...' : 'Submit Audited Blind Proposal'}
                    </button>
                  </div>
                </form>

                {/* Live AI Audit Output */}
                {lastSubmittedProposal && (
                  <div
                    className={`mt-5 rounded-xl border p-4 animate-veil-reveal ${
                      lastSubmittedProposal.aiAudit.baitPriceFlag
                        ? 'border-[#7A242B] bg-[#241013]'
                        : 'border-[#1B4A3B] bg-[#0D261F]/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#F2EFE9]">
                        Live AI Proposal Auditor Verdict
                      </span>
                      {lastSubmittedProposal.aiAudit.baitPriceFlag ? (
                        <BaitFlagBadge />
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded border border-[#1B4A3B] bg-[#0D261F] px-2 py-0.5 text-xs font-medium text-[#53D8A8]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Passed Audit
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#DCE2EA]">
                      {lastSubmittedProposal.aiAudit.summary}
                    </p>
                    <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-xs">
                      <div className="rounded bg-black/25 px-2.5 py-2">
                        <div className="text-[10px] text-[#9CA6B4]">Price/sqm</div>
                        <div className="mt-0.5 text-[#F2EFE9]">
                          {formatExactMoney(lastSubmittedProposal.aiAudit.pricePerSqm, currency)}
                        </div>
                      </div>
                      <div className="rounded bg-black/25 px-2.5 py-2">
                        <div className="text-[10px] text-[#9CA6B4]">District Median</div>
                        <div className="mt-0.5 text-[#F2EFE9]">
                          {formatExactMoney(lastSubmittedProposal.aiAudit.marketMedianPerSqm, currency)}
                        </div>
                      </div>
                      <div className="rounded bg-black/25 px-2.5 py-2">
                        <div className="text-[10px] text-[#9CA6B4]">Effective Outlay</div>
                        <div className="mt-0.5 text-[#E5C687]">
                          {formatMoney(lastSubmittedProposal.aiAudit.effectiveTotalOutlay, currency)}
                        </div>
                      </div>
                    </div>
                    {lastSubmittedProposal.aiAudit.warnings.length > 0 && (
                      <ul className="mt-3 space-y-1 text-xs text-[#FFAEB1]">
                        {lastSubmittedProposal.aiAudit.warnings.map((w, i) => (
                          <li key={i}>• {w}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {/* Broker's recent submitted proposals */}
                {proposals.length > 0 && (
                  <div className="mt-5 border-t border-[#1E2732] pt-4">
                    <h4 className="text-xs font-semibold text-[#9CA6B4]">
                      Your Submitted Proposals ({proposals.length})
                    </h4>
                    <div className="mt-2.5 space-y-2">
                      {proposals.map((p) => (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1E2732] bg-[#0D1116] px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <span className="font-semibold text-[#F2EFE9]">{p.projectName}</span>
                            <span className="ml-2 text-[#8A95A5]">
                              {p.unitType} ({p.areaSqm} sqm) — Brief {p.briefId}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono text-[#E5C687]">
                              {formatMoney(p.totalPrice, currency)}
                            </span>
                            {p.aiAudit.baitPriceFlag ? (
                              <BaitFlagBadge />
                            ) : (
                              <span className="text-[#53D8A8]">Audit Clean</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === 'channels' && (
            <div className="space-y-5">
              {!activeSession ? (
                <div className="rounded-xl border border-[#222B36] bg-[#11161C] p-8 text-center">
                  <p className="text-sm font-medium text-[#D6DCE5]">No masked channel selected.</p>
                  <p className="mt-1 text-xs text-[#8A95A5]">
                    Choose a buyer channel from the left sidebar to test real-time anti-leakage scrubbing, burned-bridge redialing, or double-blind reviews.
                  </p>
                </div>
              ) : (
                <>
                  {/* Channel Header & Burned-Bridge Redial Tester */}
                  <section
                    className={`rounded-xl border p-5 ${
                      activeSession.status === 'burned'
                        ? 'border-[#5C1F25] bg-[#171012]'
                        : 'border-[#222B36] bg-[#11161C]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <h2 className="font-mono text-lg font-semibold text-[#F2EFE9]">
                            {activeSession.blindBuyerId}
                          </h2>
                          <SessionStatusBadge status={activeSession.status} />
                        </div>
                        <p className="mt-1 text-xs text-[#9CA6B4]">
                          Assigned Local Proxy DID:{' '}
                          <span className="font-mono text-[#F2EFE9]">{activeSession.proxyDid}</span> (Session{' '}
                          <span className="font-mono">{activeSession.id}</span>)
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void loadSessionDetail(activeSession.id)}
                          disabled={loadingSession}
                          className="rounded-lg border border-[#26303D] bg-[#0D1116] p-2 text-[#9CA6B4] hover:text-[#F2EFE9]"
                          title="Refresh session"
                        >
                          <RefreshCw className={`h-4 w-4 ${loadingSession ? 'animate-spin' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleBrokerRedial()}
                          disabled={redialing}
                          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                            activeSession.status === 'burned'
                              ? 'border border-[#7A242B] bg-[#2B1215] text-[#FF9296] hover:bg-[#3A171B]'
                              : 'border border-[#2B4358] bg-[#13202D] text-[#B9DAF6] hover:bg-[#1B2E40]'
                          }`}
                        >
                          <PhoneCall className="h-3.5 w-3.5" />
                          {redialing
                            ? 'Attempting Redial...'
                            : activeSession.status === 'burned'
                              ? 'Test Redial Burned Proxy'
                              : 'Call Buyer via Proxy'}
                        </button>
                      </div>
                    </div>

                    {callResult && (
                      <div
                        className={`mt-4 rounded-lg border p-3.5 text-xs animate-veil-reveal ${
                          callResult.kind === 'connected'
                            ? 'border-[#1B4A3B] bg-[#0D261F]/80 text-[#BCECD9]'
                            : 'border-[#7A242B] bg-[#2B1215] text-[#FFADB0]'
                        }`}
                      >
                        {callResult.kind === 'connected' ? (
                          <div>
                            <div className="flex items-center justify-between font-semibold text-[#63E2B2]">
                              <span>Connected via Local Proxy {callResult.data.proxyDid}</span>
                              <span className="font-mono">{callResult.data.latencyMs}ms</span>
                            </div>
                            <p className="mt-1">Whisper: “{callResult.data.whisper}”</p>
                          </div>
                        ) : (
                          <div>
                            <div className="flex items-center gap-1.5 font-semibold text-[#FF8C90]">
                              <PhoneOff className="h-4 w-4" />
                              Carrier Blocked Call — HTTP {callResult.status}{' '}
                              {callResult.code ? `(${callResult.code})` : ''}
                            </div>
                            <p className="mt-1">{callResult.error}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </section>

                  {/* Broker Masked Chat + Anti-Leakage Poaching Tester */}
                  <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-[#F2EFE9]">
                          Masked Chat & Anti-Leakage Compliance Test
                        </h3>
                        <p className="mt-0.5 text-xs text-[#8A95A5]">
                          Attempt sharing an Arabic or English WhatsApp number below to see instant redaction and automatic Merit Score penalty.
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={activeSession.status === 'burned' || sendingChat}
                          onClick={() =>
                            void handleSendBrokerMessage('كلمني واتساب على ٠١٠١٢٣٤٥٦٧٨ أبعتلك اللوكيشن')
                          }
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#6A4A18] bg-[#291F0F] px-3 py-1.5 text-xs font-medium text-[#F4D08B] hover:bg-[#382A14] disabled:opacity-50"
                        >
                          <ShieldAlert className="h-3.5 w-3.5 text-[#E5A032]" />
                          Test WhatsApp Leak (٠١٠١٢٣٤٥٦٧٨)
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 max-h-72 space-y-2.5 overflow-y-auto rounded-lg border border-[#1D2530] bg-[#0B0E12] p-3.5">
                      {activeSession.messages.length === 0 ? (
                        <p className="py-6 text-center text-xs text-[#6F7B8A]">
                          No messages in this masked channel yet.
                        </p>
                      ) : (
                        activeSession.messages.map((msg) => {
                          const isBroker = msg.senderRole === 'broker';
                          const isSystem = msg.senderRole === 'system';
                          if (isSystem) {
                            return (
                              <div
                                key={msg.id}
                                className="rounded border border-[#1E2732] bg-[#12171E] px-3 py-2 text-center text-xs text-[#9CA6B4]"
                              >
                                {msg.body}
                              </div>
                            );
                          }
                          return (
                            <div
                              key={msg.id}
                              className={`flex flex-col ${isBroker ? 'items-end' : 'items-start'}`}
                            >
                              <div
                                className={`max-w-[85%] rounded-lg border px-3.5 py-2.5 text-sm ${
                                  msg.redacted
                                    ? 'border-[#6E232A] bg-[#2B1215] text-[#FFBCBF]'
                                    : isBroker
                                      ? 'border-[#2B4358] bg-[#13202D] text-[#E6F1FB]'
                                      : 'border-[#25303E] bg-[#151B23] text-[#E8ECF2]'
                                }`}
                              >
                                <div className="mb-1 flex items-center justify-between gap-4 text-[11px] opacity-75">
                                  <span className="font-medium">{msg.senderLabel}</span>
                                  <span className="font-mono">{formatTimestamp(msg.createdAt)}</span>
                                </div>
                                <p dir="auto" className="leading-relaxed">
                                  {msg.body}
                                </p>
                                {msg.redacted && (
                                  <div className="mt-2 flex items-center gap-1.5 border-t border-[#5C1F25] pt-1.5 text-[11px] font-semibold text-[#FF8C90]">
                                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                                    <span>
                                      Redacted + Strike Logged: {msg.redactionReason ?? 'Direct contact attempt blocked'}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSendBrokerMessage();
                      }}
                      className="mt-3 flex gap-2"
                    >
                      <input
                        type="text"
                        dir="auto"
                        disabled={activeSession.status === 'burned' || sendingChat}
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        placeholder={
                          activeSession.status === 'burned'
                            ? 'Bridge burned by buyer — messaging disabled'
                            : 'Reply to anonymous buyer through shielded channel...'
                        }
                        className="flex-1 rounded-lg border border-[#26303D] bg-[#0D1116] px-3.5 py-2.5 text-sm text-[#F2EFE9] placeholder:text-[#616C7B] disabled:opacity-50"
                      />
                      <button
                        type="submit"
                        disabled={activeSession.status === 'burned' || sendingChat || !chatText.trim()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#18A874] px-4 py-2.5 text-sm font-semibold text-[#071510] hover:bg-[#1EC086] disabled:opacity-50"
                      >
                        <Send className="h-4 w-4" />
                        Send
                      </button>
                    </form>
                  </section>

                  {/* Broker QR Viewing Check-in & Double-Blind Review */}
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-[#F2EFE9]">Viewing QR Check-In</h3>
                        <QrCode className="h-4 w-4 text-[#67A5DA]" />
                      </div>
                      {!sessionViewing ? (
                        <p className="mt-3 text-xs text-[#8A95A5]">
                          No viewing pass scheduled for this session yet. Once the buyer issues a QR pass, verify arrival here.
                        </p>
                      ) : (
                        <div className="mt-3 space-y-3">
                          <div className="rounded-lg border border-[#1E2732] bg-[#0D1116] p-3 text-xs">
                            <div className="font-semibold text-[#F2EFE9]">{sessionViewing.projectName}</div>
                            <div className="mt-1 font-mono text-[#67A5DA]">{sessionViewing.qrToken}</div>
                            <div className="mt-2 flex items-center justify-between text-[11px] text-[#9CA6B4]">
                              <span>Buyer: {sessionViewing.checkedInBuyer ? 'Checked In' : 'Pending'}</span>
                              <span>Broker: {sessionViewing.checkedInBroker ? 'Checked In' : 'Pending'}</span>
                            </div>
                          </div>
                          {!sessionViewing.checkedInBroker && (
                            <button
                              type="button"
                              disabled={checkingInBroker}
                              onClick={() => void handleBrokerCheckin()}
                              className="w-full rounded-lg bg-[#18A874] px-3 py-2 text-xs font-semibold text-[#071510] hover:bg-[#1EC086] disabled:opacity-50"
                            >
                              {checkingInBroker ? 'Checking In...' : 'Verify Broker Arrival via QR'}
                            </button>
                          )}
                        </div>
                      )}
                    </section>

                    {/* Broker Side Double-Blind Review */}
                    <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#F2EFE9]">Broker Double-Blind Review</h3>
                        {sessionReview && (
                          <span className="font-mono text-[11px] text-[#E5C687]">
                            {sessionReview.revealed
                              ? 'Unlocked'
                              : sessionReview.brokerSubmitted
                                ? 'Sealed'
                                : 'Pending'}
                          </span>
                        )}
                      </div>

                      {sessionReview?.revealed ? (
                        <div className="mt-3 space-y-2.5 text-xs animate-veil-reveal">
                          <div className="rounded-lg border border-[#1B4A3B] bg-[#0D261F]/40 p-3">
                            <div className="flex items-center justify-between font-semibold text-[#F2EFE9]">
                              <span>Buyer Rated You</span>
                              <span className="font-mono text-[#E5C687]">
                                {sessionReview.buyerRating?.score ?? '—'}/5
                              </span>
                            </div>
                            <p className="mt-1 text-[#C1EBD9]">“{sessionReview.buyerRating?.comment}”</p>
                          </div>
                          <div className="rounded-lg border border-[#1E2732] bg-[#0D1116] p-3">
                            <div className="flex items-center justify-between font-semibold text-[#F2EFE9]">
                              <span>Your Review of {activeSession.blindBuyerId}</span>
                              <span className="font-mono text-[#E5C687]">
                                {sessionReview.brokerRating?.score ?? '—'}/5
                              </span>
                            </div>
                            <p className="mt-1 text-[#B6C0CD]">“{sessionReview.brokerRating?.comment}”</p>
                          </div>
                        </div>
                      ) : sessionReview?.brokerSubmitted ? (
                        <p className="mt-3 rounded-lg border border-[#523B18] bg-[#291F0F]/50 p-3 text-xs text-[#F2CE8A]">
                          Broker review sealed. Waiting for {activeSession.blindBuyerId} to submit before mutually unveiling both ratings.
                        </p>
                      ) : (
                        <form onSubmit={handleSubmitBrokerReview} className="mt-3 space-y-3">
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                onClick={() => setReviewScore(star)}
                                className="rounded p-0.5 hover:bg-white/5"
                                aria-label={`Rate buyer ${star} out of 5`}
                              >
                                <Star
                                  className={`h-4 w-4 ${
                                    star <= reviewScore ? 'fill-[#D4AF6A] text-[#D4AF6A]' : 'text-[#394554]'
                                  }`}
                                />
                              </button>
                            ))}
                          </div>
                          <div className="flex flex-wrap gap-3 text-xs text-[#C7D0DC]">
                            <label className="flex items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={reviewClearReq}
                                onChange={(e) => setReviewClearReq(e.target.checked)}
                                className="accent-[#18A874]"
                              />
                              Clear requirements
                            </label>
                            <label className="flex items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={reviewRespectful}
                                onChange={(e) => setReviewRespectful(e.target.checked)}
                                className="accent-[#18A874]"
                              />
                              Respectful & punctual
                            </label>
                          </div>
                          <input
                            type="text"
                            value={reviewComment}
                            onChange={(e) => setReviewComment(e.target.value)}
                            placeholder="Review buyer readiness (revealed only when both submit)..."
                            className="w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 text-xs text-[#F2EFE9]"
                          />
                          <button
                            type="submit"
                            disabled={submittingReview}
                            className="w-full rounded-lg bg-[#F2EFE9] px-3 py-2 text-xs font-semibold text-[#0B0E11] hover:bg-white disabled:opacity-50"
                          >
                            {submittingReview ? 'Sealing Review...' : 'Submit Broker Blind Review'}
                          </button>
                        </form>
                      )}
                    </section>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
