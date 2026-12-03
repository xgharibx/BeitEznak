import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  FileCheck2,
  Flame,
  KeyRound,
  Lock,
  MessageSquare,
  PhoneCall,
  PhoneOff,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  UserPlus,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type {
  Broker,
  BuyerProfile,
  ClientProtectionCertificate,
  ConciergeParseResponse,
  DemandBrief,
  DoubleBlindReview,
  Market,
  MaskedCallResponse,
  MaskedSession,
  PaymentMode,
  Proposal,
  Viewing,
} from '../types';
import {
  containsArabic,
  formatExactMoney,
  formatMoney,
  formatPaymentMode,
  formatRelativeTtl,
  formatTimestamp,
  getCurrencyForMarket,
} from '../utils/format';
import {
  BaitFlagBadge,
  BrokerTierBadge,
  IntentTierBadge,
  SessionStatusBadge,
} from './StatusBadges';

interface BuyerWorkspaceProps {
  market: Market;
  onDataMutated?: () => void;
}

type BuyerStage = 'concierge' | 'proposals' | 'channel';

const SEEDED_BUYERS: Record<Market, { id: string; label: string }> = {
  cairo: { id: 'BUY-4821', label: 'BUY-4821 (Cairo Seeded)' },
  dubai: { id: 'BUY-7104', label: 'BUY-7104 (Dubai Seeded)' },
};

const CONCIERGE_PRESETS: Record<Market, Array<{ label: string; lang: 'AR' | 'EN'; text: string }>> = {
  cairo: [
    {
      label: 'Arabic — New Cairo 3BR',
      lang: 'AR',
      text: 'عايز شقة 3 غرف في التجمع الخامس ب 13 مليون ومقدم 2 مليون',
    },
    {
      label: 'English — New Cairo 3BR',
      lang: 'EN',
      text: '3BR in New Cairo under 15M EGP, 2M down, ready in 2 years, installments preferred',
    },
  ],
  dubai: [
    {
      label: 'English — Dubai Hills 2BR',
      lang: 'EN',
      text: '2BR apartment in Dubai Hills Estate under 3.2M AED, 650k down payment, mortgage ready in 60 days',
    },
    {
      label: 'Arabic — Dubai Hills 2BR',
      lang: 'AR',
      text: 'عايز شقة غرفتين في دبي هيلز بحد أقصى 3 مليون درهم ومقدم 600 ألف',
    },
  ],
};

const BURN_REASONS = [
  'Broker was pushy or overly persistent',
  'Bait pricing mismatch vs. quoted brief',
  'Attempted off-platform WhatsApp poaching',
  'Decided not to proceed with this option',
];

export function BuyerWorkspace({ market, onDataMutated }: BuyerWorkspaceProps) {
  const [knownBuyers, setKnownBuyers] = useState<Record<Market, string[]>>({
    cairo: ['BUY-4821'],
    dubai: ['BUY-7104'],
  });
  const [activeBuyerId, setActiveBuyerId] = useState<string>(SEEDED_BUYERS[market].id);

  // Core loaded state
  const [buyer, setBuyer] = useState<BuyerProfile | null>(null);
  const [briefs, setBriefs] = useState<DemandBrief[]>([]);
  const [sessions, setSessions] = useState<MaskedSession[]>([]);
  const [viewings, setViewings] = useState<Viewing[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  // Navigation stage
  const [stage, setStage] = useState<BuyerStage>('concierge');

  // Onboarding form
  const [showOnboardForm, setShowOnboardForm] = useState(false);
  const [onboardPhone, setOnboardPhone] = useState(market === 'cairo' ? '+20 100 555 0199' : '+971 50 555 0199');
  const [onboardQuietStart, setOnboardQuietStart] = useState('22:00');
  const [onboardQuietEnd, setOnboardQuietEnd] = useState('09:00');
  const [onboarding, setOnboarding] = useState(false);
  const [onboardNotice, setOnboardNotice] = useState<string | null>(null);

  // BPI Verification
  const [bpiBusy, setBpiBusy] = useState<'silver' | 'gold' | null>(null);
  const [goldBandMin, setGoldBandMin] = useState(market === 'cairo' ? 12000000 : 2500000);
  const [goldBandMax, setGoldBandMax] = useState(market === 'cairo' ? 16000000 : 3500000);
  const [bpiMessage, setBpiMessage] = useState<string | null>(null);

  // AI Concierge state
  const [conciergeInput, setConciergeInput] = useState(CONCIERGE_PRESETS[market][0].text);
  const [parsingConcierge, setParsingConcierge] = useState(false);
  const [conciergeResult, setConciergeResult] = useState<ConciergeParseResponse | null>(null);
  const [draftDistrict, setDraftDistrict] = useState(market === 'cairo' ? 'New Cairo' : 'Dubai Hills Estate');
  const [draftUnitType, setDraftUnitType] = useState('3BR Apartment');
  const [draftBudgetMin, setDraftBudgetMin] = useState(market === 'cairo' ? 11000000 : 2400000);
  const [draftBudgetMax, setDraftBudgetMax] = useState(market === 'cairo' ? 14000000 : 3200000);
  const [draftDownPayment, setDraftDownPayment] = useState(market === 'cairo' ? 2000000 : 650000);
  const [draftPaymentMode, setDraftPaymentMode] = useState<PaymentMode>('installments');
  const [draftTimelineDays, setDraftTimelineDays] = useState(90);
  const [draftNotes, setDraftNotes] = useState('');
  const [publishingBrief, setPublishingBrief] = useState(false);
  const [publishedMatch, setPublishedMatch] = useState<{ brief: DemandBrief; matchedBrokers: Broker[] } | null>(null);

  // Proposal Comparison Room state
  const [selectedBriefId, setSelectedBriefId] = useState<string | null>(null);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loadingProposals, setLoadingProposals] = useState(false);
  const [openingSessionBrokerId, setOpeningSessionBrokerId] = useState<string | null>(null);

  // Active Masked Session detail state
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<MaskedSession | null>(null);
  const [sessionViewing, setSessionViewing] = useState<Viewing | null>(null);
  const [sessionReview, setSessionReview] = useState<DoubleBlindReview | null>(null);
  const [loadingSessionDetail, setLoadingSessionDetail] = useState(false);

  // Chat, Call & Burn
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [callResult, setCallResult] = useState<
    | { kind: 'connected'; data: MaskedCallResponse }
    | { kind: 'rejected'; status: number; code?: string; error: string }
    | null
  >(null);
  const [calling, setCalling] = useState(false);
  const [showBurnConfirm, setShowBurnConfirm] = useState(false);
  const [burnReason, setBurnReason] = useState(BURN_REASONS[0]);
  const [burning, setBurning] = useState(false);

  // Viewing Pass & Check-in
  const [viewingProject, setViewingProject] = useState('');
  const [viewingDateTime, setViewingDateTime] = useState(() => {
    const dt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return dt.toISOString().slice(0, 16);
  });
  const [schedulingViewing, setSchedulingViewing] = useState(false);
  const [priceAccuracyConfirmed, setPriceAccuracyConfirmed] = useState(true);
  const [checkingIn, setCheckingIn] = useState(false);

  // Smart Reveal (Deal Lock)
  const [showRevealModal, setShowRevealModal] = useState(false);
  const [revealLegalName, setRevealLegalName] = useState(market === 'cairo' ? 'Karim El-Masry' : 'Tariq Al-Mansoori');
  const [revealNationalId, setRevealNationalId] = useState(market === 'cairo' ? '29104120102847' : '784-1990-4821903-1');
  const [revealUnitCode, setRevealUnitCode] = useState(market === 'cairo' ? 'MV-ICITY-B4-302' : 'DHE-PARK-1104');
  const [revealAgreedPrice, setRevealAgreedPrice] = useState(market === 'cairo' ? 13200000 : 2950000);
  const [revealing, setRevealing] = useState(false);
  const [issuedCertificate, setIssuedCertificate] = useState<ClientProtectionCertificate | null>(null);

  // Buyer Double-Blind Review
  const [reviewScore, setReviewScore] = useState(5);
  const [reviewAccuratePricing, setReviewAccuratePricing] = useState(true);
  const [reviewZeroPushiness, setReviewZeroPushiness] = useState(true);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const [actionBanner, setActionBanner] = useState<{ tone: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  const currency = getCurrencyForMarket(buyer?.market ?? market);

  // Sync defaults when market changes
  useEffect(() => {
    setActiveBuyerId(SEEDED_BUYERS[market].id);
    setOnboardPhone(market === 'cairo' ? '+20 100 555 0199' : '+971 50 555 0199');
    setGoldBandMin(market === 'cairo' ? 12000000 : 2500000);
    setGoldBandMax(market === 'cairo' ? 16000000 : 3500000);
    setBpiMessage(null);
    setConciergeInput(CONCIERGE_PRESETS[market][0].text);
    setConciergeResult(null);
    setDraftDistrict(market === 'cairo' ? 'New Cairo' : 'Dubai Hills');
    setDraftUnitType(market === 'cairo' ? '3BR Apartment' : '2BR Apartment');
    setDraftBudgetMin(market === 'cairo' ? 11000000 : 2400000);
    setDraftBudgetMax(market === 'cairo' ? 14000000 : 3200000);
    setDraftDownPayment(market === 'cairo' ? 2000000 : 650000);
    setDraftNotes('');
    setPublishedMatch(null);
    setSelectedBriefId(null);
    setSelectedSessionId(null);
    setActiveSession(null);
    setViewingProject('');
    setCallResult(null);
    setIssuedCertificate(null);
    setRevealLegalName(market === 'cairo' ? 'Karim El-Masry' : 'Tariq Al-Mansoori');
    setRevealNationalId(market === 'cairo' ? '29104120102847' : '784-1990-4821903-1');
    setRevealUnitCode(market === 'cairo' ? 'MV-ICITY-B4-302' : 'DHE-PARK-1104');
    setRevealAgreedPrice(market === 'cairo' ? 13200000 : 2950000);
  }, [market]);

  const loadBuyerWorkspace = useCallback(async (id: string) => {
    setLoadingWorkspace(true);
    setWorkspaceError(null);
    try {
      const res = await api.getBuyerWorkspace(id);
      setBuyer(res.buyer);
      setBriefs(res.briefs ?? []);
      setSessions(res.sessions ?? []);
      setViewings(res.viewings ?? []);

      setSelectedBriefId((prev) => {
        if (prev && res.briefs.some((b) => b.id === prev)) return prev;
        return res.briefs[0]?.id ?? null;
      });
      setSelectedSessionId((prev) => {
        if (prev && res.sessions.some((s) => s.id === prev)) return prev;
        return res.sessions[0]?.id ?? null;
      });
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Failed to load buyer profile');
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  useEffect(() => {
    void loadBuyerWorkspace(activeBuyerId);
  }, [activeBuyerId, loadBuyerWorkspace]);

  // Load proposals for selected brief
  const loadProposals = useCallback(async (briefId: string) => {
    setLoadingProposals(true);
    try {
      const list = await api.getBriefProposals(briefId);
      setProposals(list);
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to load proposals',
      });
    } finally {
      setLoadingProposals(false);
    }
  }, []);

  useEffect(() => {
    if (selectedBriefId) {
      void loadProposals(selectedBriefId);
    } else {
      setProposals([]);
    }
  }, [selectedBriefId, loadProposals]);

  // Load detailed session (messages, viewing, double-blind review)
  const loadSessionDetail = useCallback(async (sessionId: string) => {
    setLoadingSessionDetail(true);
    try {
      const detail = await api.getSessionDetail(sessionId);
      setActiveSession(detail.session);
      setSessionViewing(detail.viewing ?? null);
      setSessionReview(detail.review ?? null);
      if (detail.viewing?.projectName) {
        setViewingProject(detail.viewing.projectName);
      }
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to load session details',
      });
    } finally {
      setLoadingSessionDetail(false);
    }
  }, []);

  useEffect(() => {
    if (selectedSessionId) {
      setCallResult(null);
      setShowBurnConfirm(false);
      setViewingProject('');
      setIssuedCertificate((prev) => (prev?.sessionId === selectedSessionId ? prev : null));
      void loadSessionDetail(selectedSessionId);
    } else {
      setActiveSession(null);
      setSessionViewing(null);
      setSessionReview(null);
      setViewingProject('');
      setIssuedCertificate(null);
    }
  }, [selectedSessionId, loadSessionDetail]);

  // Prefill viewing project name from matched proposal when opening a session
  useEffect(() => {
    if (!activeSession) return;
    if (!viewingProject) {
      const matchingProp = proposals.find(
        (p) => p.briefId === activeSession.briefId && p.brokerId === activeSession.brokerId,
      );
      if (matchingProp) {
        setViewingProject(matchingProp.projectName);
        setRevealAgreedPrice(matchingProp.totalPrice);
      } else {
        const matchingBrief = briefs.find((b) => b.id === activeSession.briefId);
        if (matchingBrief) {
          setViewingProject(`${matchingBrief.district} Residence`);
          setRevealAgreedPrice(matchingBrief.budgetMax);
        }
      }
    }
  }, [activeSession, proposals, briefs, viewingProject]);

  const handleOnboardBuyer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onboardPhone.trim()) return;
    setOnboarding(true);
    setOnboardNotice(null);
    try {
      const hasQuietHours =
        /^([01]\d|2[0-3]):[0-5]\d$/.test(onboardQuietStart) &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(onboardQuietEnd);
      const res = await api.onboardBuyer({
        phone: onboardPhone.trim(),
        market,
        ...(hasQuietHours
          ? { quietHours: { start: onboardQuietStart, end: onboardQuietEnd } }
          : {}),
      });
      const newId = res.buyer.blindBuyerId;
      setKnownBuyers((prev) => ({
        ...prev,
        [market]: [newId, ...prev[market].filter((id) => id !== newId)],
      }));
      setActiveBuyerId(newId);
      setShowOnboardForm(false);
      setOnboardNotice(
        `Vault encrypted phone with AES-256-GCM. Public Core identity minted as ${newId}.`,
      );
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Onboarding failed',
      });
    } finally {
      setOnboarding(false);
    }
  };

  const handleVerifyBpi = async (targetTier: 'silver' | 'gold') => {
    if (!buyer) return;
    setBpiBusy(targetTier);
    setBpiMessage(null);
    try {
      const payload =
        targetTier === 'silver'
          ? { targetTier: 'silver' as const, proofSource: 'refundable_card_preauth' }
          : {
              targetTier: 'gold' as const,
              budgetBandMin: Number(goldBandMin),
              budgetBandMax: Number(goldBandMax),
              proofSource: 'blind_bank_band_attestation',
            };
      const res = await api.verifyBuyerBpi(buyer.blindBuyerId, payload);
      setBuyer(res.buyer);
      setBpiMessage(
        targetTier === 'silver'
          ? `Silver BPI active. Refundable hold (${res.buyer.holdAmountDisplay ?? 'pre-authorized'}) unlocked Pro brokers.`
          : `Gold BPI attested (${res.buyer.financialBadge ?? 'Band Verified'}). Elite brokers unlocked with zero bank statements shared.`,
      );
      await loadBuyerWorkspace(buyer.blindBuyerId);
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'BPI upgrade failed',
      });
    } finally {
      setBpiBusy(null);
    }
  };

  const handleParseConcierge = async () => {
    if (!conciergeInput.trim()) return;
    setParsingConcierge(true);
    setPublishedMatch(null);
    try {
      const res = await api.parseConciergeBrief({
        message: conciergeInput.trim(),
        market,
      });
      setConciergeResult(res);
      const p = res.parsedBrief;
      if (p.district) setDraftDistrict(p.district);
      if (p.unitType) setDraftUnitType(p.unitType);
      if (p.budgetMin !== null && p.budgetMin !== undefined) setDraftBudgetMin(p.budgetMin);
      if (p.budgetMax !== null && p.budgetMax !== undefined) setDraftBudgetMax(p.budgetMax);
      if (p.downPayment !== null && p.downPayment !== undefined) setDraftDownPayment(p.downPayment);
      if (p.paymentMode) setDraftPaymentMode(p.paymentMode);
      if (p.timelineDays !== null && p.timelineDays !== undefined) setDraftTimelineDays(p.timelineDays);
      setDraftNotes(p.notes || conciergeInput.trim());
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'AI Concierge parse failed',
      });
    } finally {
      setParsingConcierge(false);
    }
  };

  const handlePublishBrief = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyer) return;
    setPublishingBrief(true);
    try {
      const res = await api.createBuyerBrief(buyer.blindBuyerId, {
        market: buyer.market,
        district: draftDistrict.trim(),
        unitType: draftUnitType.trim(),
        budgetMin: Number(draftBudgetMin),
        budgetMax: Number(draftBudgetMax),
        paymentMode: draftPaymentMode,
        downPayment: Number(draftDownPayment),
        timelineDays: Number(draftTimelineDays),
        notes: draftNotes.trim() || conciergeInput.trim(),
        clarityScore: conciergeResult?.clarityScore ?? 85,
      });
      setPublishedMatch(res);
      setSelectedBriefId(res.brief.id);
      await loadBuyerWorkspace(buyer.blindBuyerId);
      setActionBanner({
        tone: 'ok',
        text: `Anonymous brief ${res.brief.id} published. Matched with ${res.matchedBrokers.length} verified brokers — zero phone number disclosed.`,
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to publish brief',
      });
    } finally {
      setPublishingBrief(false);
    }
  };

  const handleOpenMaskedSession = async (briefId: string, brokerId: string) => {
    const existing = sessions.find((s) => s.briefId === briefId && s.brokerId === brokerId);
    if (existing) {
      setSelectedSessionId(existing.id);
      setStage('channel');
      return;
    }
    setOpeningSessionBrokerId(brokerId);
    try {
      const res = await api.createSession({ briefId, brokerId });
      await loadBuyerWorkspace(activeBuyerId);
      setSelectedSessionId(res.session.id);
      setStage('channel');
      setActionBanner({
        tone: 'ok',
        text: `Masked channel allocated via local proxy ${res.session.proxyDid}.`,
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to open masked session',
      });
    } finally {
      setOpeningSessionBrokerId(null);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !chatText.trim()) return;
    setSendingChat(true);
    try {
      const res = await api.sendSessionMessage(activeSession.id, {
        senderRole: 'buyer',
        body: chatText.trim(),
      });
      setActiveSession(res.session);
      setChatText('');
      if (res.message.redacted) {
        setActionBanner({
          tone: 'warn',
          text: `Anti-Leakage Scrubber redacted contact info before reveal: ${res.message.redactionReason ?? 'Direct contact blocked'}.`,
        });
      }
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Message failed',
      });
    } finally {
      setSendingChat(false);
    }
  };

  const handlePlaceMaskedCall = async () => {
    if (!activeSession) return;
    setCalling(true);
    setCallResult(null);
    try {
      const res = await api.placeMaskedCall(activeSession.id, { callerRole: 'buyer' });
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
          error: err instanceof Error ? err.message : 'Masked call failed',
        });
      }
    } finally {
      setCalling(false);
    }
  };

  const handleBurnBridge = async () => {
    if (!activeSession) return;
    setBurning(true);
    try {
      const res = await api.burnSession(activeSession.id, { reason: burnReason });
      setActiveSession(res.session);
      setShowBurnConfirm(false);
      setCallResult(null);
      await loadBuyerWorkspace(activeBuyerId);
      setActionBanner({
        tone: 'warn',
        text: `Bridge burned in ${res.burnLatencyMs.toFixed(1)}ms. Proxy route ${res.session.proxyDid} permanently destroyed in Privacy Vault.`,
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to burn bridge',
      });
    } finally {
      setBurning(false);
    }
  };

  const handleScheduleViewing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !viewingProject.trim()) return;
    setSchedulingViewing(true);
    try {
      const isoDate = new Date(viewingDateTime).toISOString();
      const res = await api.scheduleViewing(activeSession.id, {
        projectName: viewingProject.trim(),
        scheduledAt: isoDate,
      });
      setSessionViewing(res.viewing);
      await loadBuyerWorkspace(activeBuyerId);
      setActionBanner({
        tone: 'ok',
        text: `QR Viewing Pass issued (${res.viewing.qrToken}). Present at project gate for verified check-in.`,
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to schedule viewing',
      });
    } finally {
      setSchedulingViewing(false);
    }
  };

  const handleBuyerCheckin = async () => {
    if (!sessionViewing) return;
    setCheckingIn(true);
    try {
      const res = await api.checkinViewing(sessionViewing.id, {
        role: 'buyer',
        qrToken: sessionViewing.qrToken,
        priceAccuracyConfirmed,
      });
      setSessionViewing(res.viewing);
      if (res.buyer) setBuyer(res.buyer);
      await loadBuyerWorkspace(activeBuyerId);
      setActionBanner({
        tone: priceAccuracyConfirmed ? 'ok' : 'warn',
        text: priceAccuracyConfirmed
          ? res.holdReleased
            ? 'QR check-in verified. Both parties checked in — Silver refundable hold released!'
            : 'QR check-in verified. Unit price confirmed accurate — Silver hold releases once broker also checks in.'
          : res.brokerAutoSuspended
            ? 'QR check-in recorded with BAIT-PRICE MISMATCH flag. Broker reached 3/3 bait strikes and was auto-suspended!'
            : 'QR check-in recorded with BAIT-PRICE MISMATCH flag. Broker accuracy score penalized.',
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Check-in failed',
      });
    } finally {
      setCheckingIn(false);
    }
  };

  const handleSmartReveal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    setRevealing(true);
    try {
      const res = await api.smartReveal(activeSession.id, {
        legalFullName: revealLegalName.trim(),
        nationalIdOrPassport: revealNationalId.trim(),
        unitCode: revealUnitCode.trim(),
        agreedPrice: Number(revealAgreedPrice),
      });
      setActiveSession(res.session);
      setIssuedCertificate(res.certificate);
      setShowRevealModal(false);
      await loadBuyerWorkspace(activeBuyerId);
      setActionBanner({
        tone: 'ok',
        text: `Smart Reveal complete. Master Client Protection Certificate issued (${res.session.clientProtectionCertId ?? res.certificate.certId ?? res.certificate.id}).`,
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Smart Reveal failed',
      });
    } finally {
      setRevealing(false);
    }
  };

  const handleSubmitBuyerReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    setSubmittingReview(true);
    try {
      const res = await api.submitReview(activeSession.id, {
        role: 'buyer',
        score: reviewScore,
        flags: {
          accuratePricing: reviewAccuratePricing,
          zeroPushiness: reviewZeroPushiness,
        },
        comment: reviewComment.trim() || 'Transparent pricing and respectful masked communication.',
      });
      setSessionReview(res.review);
      setReviewComment('');
      setActionBanner({
        tone: 'ok',
        text: res.review.revealed
          ? 'Double-blind review mutually unlocked! Both ratings are now visible.'
          : 'Your review is cryptographically sealed until the broker submits theirs.',
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Review submission failed',
      });
    } finally {
      setSubmittingReview(false);
    }
  };

  const selectedBrief = useMemo(
    () => briefs.find((b) => b.id === selectedBriefId) ?? null,
    [briefs, selectedBriefId],
  );

  const sessionCertificate =
    issuedCertificate && activeSession && issuedCertificate.sessionId === activeSession.id
      ? issuedCertificate
      : null;

  const certIdDisplay =
    sessionCertificate?.certId ??
    sessionCertificate?.certificateId ??
    sessionCertificate?.id ??
    activeSession?.clientProtectionCertId ??
    null;

  const certPerksList = useMemo(() => {
    const raw =
      sessionCertificate?.buyerClosingPerks ??
      sessionCertificate?.buyerPerks ??
      sessionCertificate?.perks;
    if (Array.isArray(raw) && raw.length > 0) return raw;
    if (typeof raw === 'string' && raw.trim()) return [raw];
    return ['Free Legal Contract Audit', 'Developer Handover Snagging Credit'];
  }, [sessionCertificate]);

  return (
    <div className="space-y-6">
      {actionBanner && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm animate-veil-reveal ${
            actionBanner.tone === 'ok'
              ? 'border-[#1B4A3B] bg-[#0D261F]/80 text-[#BCECD9]'
              : actionBanner.tone === 'warn'
                ? 'border-[#523B18] bg-[#291F0F]/80 text-[#F4D08B]'
                : 'border-[#5C1F25] bg-[#2B1215]/80 text-[#F7B0B3]'
          }`}
        >
          <span className="leading-relaxed">{actionBanner.text}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="shrink-0 rounded p-0.5 text-current/70 hover:bg-white/5 hover:text-current"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT RAIL: Anonymous Buyer Identity & BPI Controls */}
        <aside className="space-y-5 lg:col-span-4">
          {/* Identity Switcher & Shield Card */}
          <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#F2EFE9]">Buyer Shield Identity</h2>
              <button
                type="button"
                onClick={() => setShowOnboardForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#283340] bg-[#171D25] px-2.5 py-1.5 text-xs font-medium text-[#E5E9EF] transition-colors hover:border-[#39485A] hover:bg-[#1D2530]"
              >
                <UserPlus className="h-3.5 w-3.5 text-[#18A874]" />
                {showOnboardForm ? 'Cancel' : 'New Buyer'}
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <label htmlFor="buyer-selector" className="sr-only">
                Active anonymous buyer
              </label>
              <select
                id="buyer-selector"
                value={activeBuyerId}
                onChange={(e) => setActiveBuyerId(e.target.value)}
                className="w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 font-mono text-sm text-[#F2EFE9] focus:border-[#18A874] focus:outline-none"
              >
                {knownBuyers[market].map((id) => (
                  <option key={id} value={id}>
                    {id === SEEDED_BUYERS[market].id ? SEEDED_BUYERS[market].label : `${id} (Onboarded)`}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void loadBuyerWorkspace(activeBuyerId)}
                disabled={loadingWorkspace}
                className="rounded-lg border border-[#26303D] bg-[#0D1116] p-2 text-[#9CA6B4] transition-colors hover:text-[#F2EFE9]"
                title="Refresh buyer state"
              >
                <RefreshCw className={`h-4 w-4 ${loadingWorkspace ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {onboardNotice && (
              <div className="mt-3 rounded-lg border border-[#1B4A3B] bg-[#0D261F]/70 p-3 text-xs leading-relaxed text-[#A7E6CD]">
                {onboardNotice}
              </div>
            )}

            {showOnboardForm && (
              <form
                onSubmit={handleOnboardBuyer}
                className="mt-4 space-y-3 rounded-lg border border-[#283442] bg-[#0D1116] p-4 animate-veil-reveal"
              >
                <div className="flex items-start gap-2.5 text-xs leading-relaxed text-[#9CA6B4]">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#18A874]" />
                  <p>
                    Your mobile number is encrypted inside the isolated Privacy Vault (AES-256-GCM). Only a blind{' '}
                    <span className="font-mono text-[#F2EFE9]">BUY-XXXX</span> token enters the Core brokerage database.
                  </p>
                </div>

                <div>
                  <label htmlFor="onboard-phone" className="block text-xs font-medium text-[#C3CBD6]">
                    Mobile Number ({market === 'cairo' ? 'Egypt' : 'UAE'})
                  </label>
                  <input
                    id="onboard-phone"
                    type="tel"
                    required
                    value={onboardPhone}
                    onChange={(e) => setOnboardPhone(e.target.value)}
                    placeholder={market === 'cairo' ? '+20 100 555 0199' : '+971 50 555 0199'}
                    className="mt-1 w-full rounded-md border border-[#283340] bg-[#11161C] px-3 py-2 font-mono text-sm text-[#F2EFE9] focus:border-[#18A874] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="quiet-start" className="block text-xs font-medium text-[#C3CBD6]">
                      Quiet Start
                    </label>
                    <input
                      id="quiet-start"
                      type="time"
                      value={onboardQuietStart}
                      onChange={(e) => setOnboardQuietStart(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[#283340] bg-[#11161C] px-2.5 py-1.5 font-mono text-xs text-[#F2EFE9]"
                    />
                  </div>
                  <div>
                    <label htmlFor="quiet-end" className="block text-xs font-medium text-[#C3CBD6]">
                      Quiet End
                    </label>
                    <input
                      id="quiet-end"
                      type="time"
                      value={onboardQuietEnd}
                      onChange={(e) => setOnboardQuietEnd(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[#283340] bg-[#11161C] px-2.5 py-1.5 font-mono text-xs text-[#F2EFE9]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={onboarding}
                  className="w-full rounded-lg bg-[#18A874] px-3.5 py-2 text-sm font-medium text-[#071510] transition-colors hover:bg-[#1EC086] disabled:opacity-50"
                >
                  {onboarding ? 'Encrypting in Vault...' : 'Mint Anonymous Buyer Alias'}
                </button>
              </form>
            )}

            {workspaceError && (
              <div className="mt-4 rounded-lg border border-[#5C1F25] bg-[#2B1215] p-3 text-xs text-[#F7B0B3]">
                {workspaceError}
              </div>
            )}

            {buyer && (
              <div className="mt-4 space-y-4">
                <div className="rounded-lg border border-[#1E2732] bg-[#0D1116] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs text-[#8A95A5]">Active Blind Alias</div>
                      <div className="mt-0.5 font-mono text-xl font-semibold tracking-tight text-[#F2EFE9]">
                        {buyer.blindBuyerId}
                      </div>
                    </div>
                    <IntentTierBadge tier={buyer.intentTier} />
                  </div>

                  <div className="mt-3 flex items-center gap-2 rounded-md border border-[#1B4A3B]/60 bg-[#0D261F]/40 px-2.5 py-1.5 text-xs text-[#8CE0BF]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#18A874]" />
                    <span>Phone sealed in Vault — zero PII exposed to brokers</span>
                  </div>

                  <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-[#1D2530] pt-3">
                    <div>
                      <dt className="text-[11px] text-[#7F8B9B]">Trust Score</dt>
                      <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#F2EFE9]">
                        {buyer.trustScore}
                        <span className="text-xs font-normal text-[#7F8B9B]">/100</span>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#7F8B9B]">Show-Up</dt>
                      <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#F2EFE9]">
                        {buyer.showUpRate}%
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#7F8B9B]">Quiet Hours</dt>
                      <dd className="mt-0.5 font-mono text-xs font-medium tabular-nums text-[#C9D1DC]">
                        {buyer.quietHours.start}–{buyer.quietHours.end}
                      </dd>
                    </div>
                  </dl>

                  {(buyer.financialBadge || buyer.holdAmountDisplay) && (
                    <div className="mt-3 space-y-1.5 border-t border-[#1D2530] pt-3 text-xs">
                      {buyer.financialBadge && (
                        <div className="flex items-center gap-2 text-[#E5C687]">
                          <Award className="h-3.5 w-3.5 shrink-0 text-[#D4AF6A]" />
                          <span>{buyer.financialBadge}</span>
                        </div>
                      )}
                      {buyer.holdAmountDisplay && (
                        <div className="flex items-center justify-between text-[#9CA6B4]">
                          <span>Refundable Hold ({buyer.holdStatus.replace('_', ' ')})</span>
                          <span className="font-mono text-[#E2E8F0]">{buyer.holdAmountDisplay}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Blind Proof-of-Intent (BPI) Center */}
                <div className="rounded-lg border border-[#1F2833] bg-[#0D1116] p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[#F2EFE9]">Blind Proof-of-Intent</h3>
                    <span className="text-xs text-[#7F8B9B]">Unlocks higher broker tiers</span>
                  </div>

                  {bpiMessage && (
                    <p className="mt-2.5 rounded border border-[#1B4A3B] bg-[#0D261F]/60 px-2.5 py-2 text-xs text-[#A7E6CD]">
                      {bpiMessage}
                    </p>
                  )}

                  <div className="mt-3 space-y-2.5">
                    <button
                      type="button"
                      disabled={bpiBusy !== null}
                      onClick={() => void handleVerifyBpi('silver')}
                      className="flex w-full items-center justify-between rounded-lg border border-[#2B4358] bg-[#13202D]/80 px-3 py-2.5 text-left transition-colors hover:bg-[#192A3B] disabled:opacity-50"
                    >
                      <div>
                        <div className="text-xs font-semibold text-[#C6DFF4]">
                          Silver — 100% Refundable Hold
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#8DA9C2]">
                          {market === 'cairo' ? 'EGP 10,000' : 'AED 2,500'} pre-auth released after viewing
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-medium text-[#67A5DA]">
                        {bpiBusy === 'silver' ? 'Verifying...' : buyer.intentTier === 'silver' ? 'Active' : 'Upgrade'}
                      </span>
                    </button>

                    <div className="rounded-lg border border-[#4D3D20] bg-[#1E180F] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-[#EAD19D]">
                            Gold — Blind Financial Band Attestation
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#B59D6F]">
                            Zero-retention open-banking range proof
                          </div>
                        </div>
                      </div>
                      <div className="mt-2.5 grid grid-cols-2 gap-2">
                        <div>
                          <label htmlFor="gold-min" className="block text-[10px] text-[#B59D6F]">
                            Band Min ({currency})
                          </label>
                          <input
                            id="gold-min"
                            type="number"
                            value={goldBandMin}
                            onChange={(e) => setGoldBandMin(Number(e.target.value))}
                            className="mt-0.5 w-full rounded border border-[#43361F] bg-[#120F0A] px-2 py-1 font-mono text-xs text-[#F2EFE9]"
                          />
                        </div>
                        <div>
                          <label htmlFor="gold-max" className="block text-[10px] text-[#B59D6F]">
                            Band Max ({currency})
                          </label>
                          <input
                            id="gold-max"
                            type="number"
                            value={goldBandMax}
                            onChange={(e) => setGoldBandMax(Number(e.target.value))}
                            className="mt-0.5 w-full rounded border border-[#43361F] bg-[#120F0A] px-2 py-1 font-mono text-xs text-[#F2EFE9]"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={bpiBusy !== null}
                        onClick={() => void handleVerifyBpi('gold')}
                        className="mt-2.5 w-full rounded-md bg-[#D4AF6A] px-3 py-1.5 text-xs font-semibold text-[#161108] transition-colors hover:bg-[#E2BF7D] disabled:opacity-50"
                      >
                        {bpiBusy === 'gold'
                          ? 'Attesting Band...'
                          : buyer.intentTier === 'gold'
                            ? 'Refresh Gold Attestation'
                            : 'Attest Gold Financial Band'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Active Briefs & Masked Channels Quick Switcher */}
          <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
            <h3 className="text-sm font-semibold text-[#F2EFE9]">Your Briefs & Channels</h3>

            <div className="mt-3 space-y-2">
              {briefs.length === 0 ? (
                <p className="text-xs text-[#7F8B9B]">No active demand briefs yet. Use the AI Concierge to publish one.</p>
              ) : (
                briefs.map((brief) => {
                  const isSelected = brief.id === selectedBriefId && stage === 'proposals';
                  return (
                    <button
                      key={brief.id}
                      type="button"
                      onClick={() => {
                        setSelectedBriefId(brief.id);
                        setStage('proposals');
                      }}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${
                        isSelected
                          ? 'border-[#18A874] bg-[#0D261F]/40'
                          : 'border-[#1E2732] bg-[#0D1116] hover:border-[#324052]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#F2EFE9]">
                          {brief.unitType} in {brief.district}
                        </span>
                        <span className="font-mono text-[11px] text-[#7F8B9B]">Clarity {brief.clarityScore}</span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs text-[#9CA6B4]">
                        <span className="font-mono tabular-nums">
                          {formatMoney(brief.budgetMin, brief.currency)} – {formatMoney(brief.budgetMax, brief.currency)}
                        </span>
                        <span className="capitalize text-[#7F8B9B]">{brief.status}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="mt-4 border-t border-[#1E2732] pt-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#9CA6B4]">
                <span>QR Viewing Passes</span>
                <span className="font-mono">{viewings.length}</span>
              </div>
              {viewings.length > 0 && (
                <div className="mt-2 space-y-1.5">
                  {viewings.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setSelectedSessionId(v.sessionId);
                        setStage('channel');
                      }}
                      className="flex w-full items-center justify-between rounded-md border border-[#1E2732] bg-[#0D1116] px-2.5 py-2 text-left text-xs hover:border-[#324052]"
                    >
                      <span className="truncate text-[#DCE2EA]">{v.projectName}</span>
                      <span className="ml-2 shrink-0 font-mono text-[11px] text-[#67A5DA]">{v.qrToken}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-4 border-t border-[#1E2732] pt-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#9CA6B4]">
                <span>Masked Proxy Channels</span>
                <span className="font-mono">{sessions.length}</span>
              </div>
              <div className="mt-2 space-y-2">
                {sessions.length === 0 ? (
                  <p className="text-xs text-[#7F8B9B]">Compare proposals to open a masked broker channel.</p>
                ) : (
                  sessions.map((sess) => {
                    const isSelected = sess.id === selectedSessionId && stage === 'channel';
                    return (
                      <button
                        key={sess.id}
                        type="button"
                        onClick={() => {
                          setSelectedSessionId(sess.id);
                          setStage('channel');
                        }}
                        className={`w-full rounded-lg border p-3 text-left transition-colors ${
                          isSelected
                            ? 'border-[#18A874] bg-[#0D261F]/40'
                            : 'border-[#1E2732] bg-[#0D1116] hover:border-[#324052]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-[#F2EFE9]">{sess.brokerName}</span>
                          <SessionStatusBadge status={sess.status} />
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-[#8A95A5]">
                          <span className="font-mono">{sess.proxyDid}</span>
                          <span>{sess.agencyName}</span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </section>
        </aside>

        {/* RIGHT STAGE: Concierge -> Proposals -> Masked Channel & Deal Lock */}
        <div className="space-y-5 lg:col-span-8">
          {/* Clean Step Tabs */}
          <nav
            aria-label="Buyer workflow steps"
            className="grid grid-cols-3 gap-2 rounded-xl border border-[#222B36] bg-[#11161C] p-1.5"
          >
            <button
              type="button"
              onClick={() => setStage('concierge')}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                stage === 'concierge'
                  ? 'bg-[#1A222C] text-[#F2EFE9] shadow-sm'
                  : 'text-[#8A95A5] hover:text-[#D3DBE6]'
              }`}
            >
              <Sparkles className="h-4 w-4 text-[#18A874]" />
              <span className="truncate">AI Concierge Brief</span>
            </button>
            <button
              type="button"
              onClick={() => setStage('proposals')}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                stage === 'proposals'
                  ? 'bg-[#1A222C] text-[#F2EFE9] shadow-sm'
                  : 'text-[#8A95A5] hover:text-[#D3DBE6]'
              }`}
            >
              <FileCheck2 className="h-4 w-4 text-[#D4AF6A]" />
              <span className="truncate">Proposals ({proposals.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setStage('channel')}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                stage === 'channel'
                  ? 'bg-[#1A222C] text-[#F2EFE9] shadow-sm'
                  : 'text-[#8A95A5] hover:text-[#D3DBE6]'
              }`}
            >
              <MessageSquare className="h-4 w-4 text-[#67A5DA]" />
              <span className="truncate">Shielded Channel</span>
            </button>
          </nav>

          {/* STAGE 1: AI CONCIERGE */}
          {stage === 'concierge' && (
            <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-[#F2EFE9]">Pre-Call Shield AI Concierge</h2>
                  <p className="mt-1 text-sm text-[#9CA6B4]">
                    Describe what you want in English or Arabic. BeitEznak converts it into an anonymous, apples-to-apples brief without exposing your phone number.
                  </p>
                </div>
              </div>

              {/* Example prompts */}
              <div className="mt-4 flex flex-wrap gap-2">
                {CONCIERGE_PRESETS[market].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setConciergeInput(preset.text)}
                    className="inline-flex items-center gap-2 rounded-md border border-[#26313E] bg-[#0D1116] px-3 py-1.5 text-xs text-[#C7D0DC] transition-colors hover:border-[#394A5E] hover:text-[#F2EFE9]"
                  >
                    <span className="font-mono text-[10px] text-[#18A874]">{preset.lang}</span>
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>

              <div className="mt-3">
                <label htmlFor="concierge-prompt" className="sr-only">
                  Property brief description in English or Arabic
                </label>
                <textarea
                  id="concierge-prompt"
                  rows={3}
                  dir="auto"
                  value={conciergeInput}
                  onChange={(e) => setConciergeInput(e.target.value)}
                  placeholder="Describe district, bedrooms, budget, down payment, and timeline in English or Arabic..."
                  className={`w-full rounded-lg border border-[#26303D] bg-[#0D1116] p-3.5 text-sm leading-relaxed text-[#F2EFE9] placeholder:text-[#616C7B] focus:border-[#18A874] focus:outline-none ${
                    containsArabic(conciergeInput) ? 'text-base' : ''
                  }`}
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-[#7F8B9B]">
                  Supports Egyptian Arabic, Gulf Arabic, and English market shorthand.
                </span>
                <button
                  type="button"
                  disabled={parsingConcierge || !conciergeInput.trim()}
                  onClick={() => void handleParseConcierge()}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#18A874] px-4 py-2 text-sm font-semibold text-[#06150F] transition-colors hover:bg-[#1EC086] disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  {parsingConcierge ? 'Analyzing Brief...' : 'Extract Structured Brief'}
                </button>
              </div>

              {/* Parsed Brief & Clarity Bar */}
              {conciergeResult && (
                <div className="mt-6 space-y-5 border-t border-[#1E2732] pt-5 animate-veil-reveal">
                  <div className="rounded-lg border border-[#24303E] bg-[#0D1116] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#F2EFE9]">AI Brief Clarity Score</span>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-[#8A95A5]">
                          Recommended tier: <strong className="text-[#E5C687] capitalize">{conciergeResult.suggestedTier}</strong>
                        </span>
                        <span className="font-mono text-lg font-semibold tabular-nums text-[#53D8A8]">
                          {conciergeResult.clarityScore}/100
                        </span>
                      </div>
                    </div>
                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#1C242E]">
                      <div
                        className="h-full rounded-full bg-[#18A874] transition-all duration-300"
                        style={{ width: `${Math.max(8, Math.min(100, conciergeResult.clarityScore))}%` }}
                      />
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-[#C0C9D5]">{conciergeResult.advice}</p>
                    {conciergeResult.missingFields.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-[#E5A032]">
                        <span>Refinements suggested:</span>
                        {conciergeResult.missingFields.map((field) => (
                          <span
                            key={field}
                            className="rounded border border-[#523B18] bg-[#291F0F] px-2 py-0.5 font-mono text-[11px]"
                          >
                            {field}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Editable Structured Fields -> Publish */}
                  <form onSubmit={handlePublishBrief} className="space-y-4">
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      <div>
                        <label htmlFor="draft-district" className="block text-xs font-medium text-[#9CA6B4]">
                          District
                        </label>
                        <input
                          id="draft-district"
                          required
                          value={draftDistrict}
                          onChange={(e) => setDraftDistrict(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 text-sm text-[#F2EFE9]"
                        />
                      </div>
                      <div>
                        <label htmlFor="draft-unit" className="block text-xs font-medium text-[#9CA6B4]">
                          Unit Type
                        </label>
                        <input
                          id="draft-unit"
                          required
                          value={draftUnitType}
                          onChange={(e) => setDraftUnitType(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 text-sm text-[#F2EFE9]"
                        />
                      </div>
                      <div>
                        <label htmlFor="draft-min" className="block text-xs font-medium text-[#9CA6B4]">
                          Budget Min ({currency})
                        </label>
                        <input
                          id="draft-min"
                          type="number"
                          required
                          value={draftBudgetMin}
                          onChange={(e) => setDraftBudgetMin(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 font-mono text-sm text-[#F2EFE9]"
                        />
                      </div>
                      <div>
                        <label htmlFor="draft-max" className="block text-xs font-medium text-[#9CA6B4]">
                          Budget Max ({currency})
                        </label>
                        <input
                          id="draft-max"
                          type="number"
                          required
                          value={draftBudgetMax}
                          onChange={(e) => setDraftBudgetMax(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 font-mono text-sm text-[#F2EFE9]"
                        />
                      </div>
                      <div>
                        <label htmlFor="draft-dp" className="block text-xs font-medium text-[#9CA6B4]">
                          Down Payment ({currency})
                        </label>
                        <input
                          id="draft-dp"
                          type="number"
                          required
                          value={draftDownPayment}
                          onChange={(e) => setDraftDownPayment(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 font-mono text-sm text-[#F2EFE9]"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label htmlFor="draft-paymode" className="block text-xs font-medium text-[#9CA6B4]">
                            Payment Mode
                          </label>
                          <select
                            id="draft-paymode"
                            value={draftPaymentMode}
                            onChange={(e) => setDraftPaymentMode(e.target.value as PaymentMode)}
                            className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-2.5 py-2 text-sm text-[#F2EFE9]"
                          >
                            <option value="installments">Installments</option>
                            <option value="cash">Cash</option>
                            <option value="mortgage">Mortgage</option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor="draft-timeline" className="block text-xs font-medium text-[#9CA6B4]">
                            Timeline (Days)
                          </label>
                          <input
                            id="draft-timeline"
                            type="number"
                            min={7}
                            value={draftTimelineDays}
                            onChange={(e) => setDraftTimelineDays(Number(e.target.value))}
                            className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-2.5 py-2 font-mono text-sm text-[#F2EFE9]"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <span className="text-xs text-[#8A95A5]">
                        Published strictly under <span className="font-mono text-[#F2EFE9]">{buyer?.blindBuyerId}</span>.
                      </span>
                      <button
                        type="submit"
                        disabled={publishingBrief || !buyer}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#F2EFE9] px-4 py-2.5 text-sm font-semibold text-[#0B0E11] transition-colors hover:bg-white disabled:opacity-50"
                      >
                        <ShieldCheck className="h-4 w-4 text-[#0F7E56]" />
                        {publishingBrief
                          ? 'Matching Top 3 Brokers...'
                          : 'Publish Anonymous Brief & Match Top 3 Brokers'}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Matched Brokers confirmation */}
              {publishedMatch && (
                <div className="mt-6 rounded-xl border border-[#1B4A3B] bg-[#0D261F]/45 p-4 animate-veil-reveal">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#D6F5E8]">
                        Brief {publishedMatch.brief.id} Matched with Top {publishedMatch.matchedBrokers.length} Merit Brokers
                      </h3>
                      <p className="mt-0.5 text-xs text-[#95CEB6]">
                        Matched brokers receive your structured requirements only — never your phone or real name.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedBriefId(publishedMatch.brief.id);
                        setStage('proposals');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#18A874] px-3 py-1.5 text-xs font-semibold text-[#071510] hover:bg-[#1EC086]"
                    >
                      Open Proposal Room
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {publishedMatch.matchedBrokers.map((b) => (
                      <div key={b.id} className="rounded-lg border border-[#1E4739] bg-[#0B1714] p-3">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-semibold text-[#F2EFE9]">{b.name}</span>
                          <BrokerTierBadge tier={b.tier} />
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-[#8DA59B]">{b.agencyName}</div>
                        <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-[#9FE4C8]">
                          <span>Merit {b.meritScore}</span>
                          <span>SLA {b.responseSlaMinutes}m</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* STAGE 2: BLIND PROPOSAL COMPARISON ROOM */}
          {stage === 'proposals' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#222B36] bg-[#11161C] p-4 sm:p-5">
                <div>
                  <h2 className="text-lg font-semibold text-[#F2EFE9]">AI-Audited Blind Proposal Room</h2>
                  <p className="mt-0.5 text-xs text-[#9CA6B4]">
                    Every broker quote is normalized for hidden maintenance fees and benchmarked against district median price per sqm.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {briefs.length > 0 && (
                    <select
                      aria-label="Select brief to compare proposals"
                      value={selectedBriefId ?? ''}
                      onChange={(e) => setSelectedBriefId(e.target.value)}
                      className="rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 text-xs text-[#F2EFE9]"
                    >
                      {briefs.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.unitType} — {b.district} ({b.id})
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={() => selectedBriefId && void loadProposals(selectedBriefId)}
                    disabled={loadingProposals || !selectedBriefId}
                    className="rounded-lg border border-[#26303D] bg-[#0D1116] p-2 text-[#9CA6B4] hover:text-[#F2EFE9]"
                    title="Refresh proposals"
                  >
                    <RefreshCw className={`h-4 w-4 ${loadingProposals ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {selectedBrief && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#1E2732] bg-[#0E1319] px-4 py-3 text-xs text-[#9CA6B4]">
                  <div>
                    Active brief:{' '}
                    <span className="font-semibold text-[#F2EFE9]">
                      {selectedBrief.unitType} in {selectedBrief.district}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                    <span>
                      Budget: {formatMoney(selectedBrief.budgetMin, selectedBrief.currency)} –{' '}
                      {formatMoney(selectedBrief.budgetMax, selectedBrief.currency)}
                    </span>
                    <span>Down: {formatMoney(selectedBrief.downPayment, selectedBrief.currency)}</span>
                    <span>{formatPaymentMode(selectedBrief.paymentMode)}</span>
                  </div>
                </div>
              )}

              {loadingProposals ? (
                <div className="rounded-xl border border-[#222B36] bg-[#11161C] p-10 text-center text-sm text-[#8A95A5]">
                  Auditing blind proposals...
                </div>
              ) : proposals.length === 0 ? (
                <div className="rounded-xl border border-[#222B36] bg-[#11161C] p-8 text-center">
                  <p className="text-sm font-medium text-[#D6DCE5]">No broker proposals submitted for this brief yet.</p>
                  <p className="mt-1 text-xs text-[#8A95A5]">
                    Switch to the Broker Console tab to submit a structured blind quote (or test a bait price) and compare it live here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {proposals.map((prop) => {
                    const existingSess = sessions.find(
                      (s) => s.briefId === prop.briefId && s.brokerId === prop.brokerId,
                    );
                    const deltaPct =
                      prop.aiAudit.marketMedianPerSqm > 0
                        ? Math.round(
                            ((prop.aiAudit.pricePerSqm - prop.aiAudit.marketMedianPerSqm) /
                              prop.aiAudit.marketMedianPerSqm) *
                              100,
                          )
                        : 0;

                    return (
                      <article
                        key={prop.id}
                        className={`flex flex-col justify-between rounded-xl border p-5 ${
                          prop.aiAudit.baitPriceFlag
                            ? 'border-[#5C1F25] bg-[#171114]'
                            : 'border-[#222B36] bg-[#11161C]'
                        }`}
                      >
                        <div>
                          {/* Bait-Price Warning Banner */}
                          {prop.aiAudit.baitPriceFlag && (
                            <div className="mb-4 rounded-lg border border-[#6E232A] bg-[#2B1215] p-3">
                              <div className="flex items-center gap-2 text-xs font-semibold text-[#FF9296]">
                                <AlertTriangle className="h-4 w-4 shrink-0 text-[#E5484D]" />
                                AI Auditor Triggered Bait-Price Warning
                              </div>
                              <ul className="mt-1.5 space-y-1 text-xs text-[#F4B4B7]">
                                {prop.aiAudit.warnings.map((w, idx) => (
                                  <li key={idx}>{w}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="text-base font-semibold text-[#F2EFE9]">{prop.projectName}</h3>
                              <p className="mt-0.5 text-xs text-[#9CA6B4]">
                                {prop.district} — {prop.unitType}, {prop.areaSqm} sqm (Delivery {prop.deliveryYear})
                              </p>
                            </div>
                            {prop.aiAudit.baitPriceFlag ? (
                              <BaitFlagBadge />
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded border border-[#1B4A3B] bg-[#0D261F] px-2 py-0.5 text-xs font-medium text-[#53D8A8]">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                AI Verified
                              </span>
                            )}
                          </div>

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1F2833] bg-[#0D1116] px-3 py-2 text-xs">
                            <div>
                              <span className="font-medium text-[#E4E9F0]">{prop.brokerName}</span>
                              <span className="ml-2 text-[#8591A1]">{prop.agencyName}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <BrokerTierBadge tier={prop.brokerTier} />
                              <span className="font-mono text-[#9CA6B4]">Merit {prop.brokerMeritScore}</span>
                            </div>
                          </div>

                          {/* Financial comparison grid */}
                          <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                            <div className="rounded-lg border border-[#1D2530] bg-[#0D1116] p-3">
                              <dt className="text-[#7F8B9B]">Quoted Price</dt>
                              <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-[#F2EFE9]">
                                {formatMoney(prop.totalPrice, currency)}
                              </dd>
                            </div>
                            <div className="rounded-lg border border-[#1D2530] bg-[#0D1116] p-3">
                              <dt className="text-[#7F8B9B]">Effective Total Outlay</dt>
                              <dd className="mt-1 font-mono text-base font-semibold tabular-nums text-[#E5C687]">
                                {formatMoney(prop.aiAudit.effectiveTotalOutlay, currency)}
                              </dd>
                            </div>
                            <div className="rounded-lg border border-[#1D2530] bg-[#0D1116] p-3">
                              <dt className="text-[#7F8B9B]">Price / sqm vs Median</dt>
                              <dd className="mt-1 font-mono text-sm font-medium tabular-nums text-[#F2EFE9]">
                                {formatExactMoney(prop.aiAudit.pricePerSqm, currency)}
                              </dd>
                              <div
                                className={`mt-0.5 font-mono text-[11px] ${
                                  deltaPct < -18 ? 'text-[#F58A8E]' : deltaPct <= 5 ? 'text-[#53D8A8]' : 'text-[#E5A032]'
                                }`}
                              >
                                {deltaPct >= 0 ? `+${deltaPct}%` : `${deltaPct}%`} vs median ({formatExactMoney(prop.aiAudit.marketMedianPerSqm, currency)})
                              </div>
                            </div>
                            <div className="rounded-lg border border-[#1D2530] bg-[#0D1116] p-3">
                              <dt className="text-[#7F8B9B]">Payment Structure</dt>
                              <dd className="mt-1 font-mono text-sm font-medium tabular-nums text-[#F2EFE9]">
                                {formatMoney(prop.downPayment, currency)} down
                              </dd>
                              <div className="mt-0.5 font-mono text-[11px] text-[#9CA6B4]">
                                {prop.installmentYears} yrs, {formatMoney(prop.monthlyInstallment, currency)}/mo, {prop.maintenanceFeePct}% maint
                              </div>
                            </div>
                          </dl>

                          <div className="mt-3 rounded-lg border border-[#1E2732] bg-[#0B0F14] p-3 text-xs leading-relaxed text-[#B2BCC9]">
                            <span className="font-semibold text-[#E5E9EF]">AI Audit: </span>
                            {prop.aiAudit.summary}
                          </div>

                          {!prop.aiAudit.baitPriceFlag && prop.aiAudit.warnings.length > 0 && (
                            <div className="mt-2.5 rounded-lg border border-[#523B18] bg-[#291F0F]/70 px-3 py-2 text-xs text-[#F2CE8A]">
                              {prop.aiAudit.warnings.join(' ')}
                            </div>
                          )}

                          {prop.notes && (
                            <p dir="auto" className="mt-3 text-xs leading-relaxed text-[#9CA6B4]">
                              “{prop.notes}”
                            </p>
                          )}
                        </div>

                        <div className="mt-5 border-t border-[#1E2732] pt-4">
                          <button
                            type="button"
                            disabled={openingSessionBrokerId === prop.brokerId}
                            onClick={() => void handleOpenMaskedSession(prop.briefId, prop.brokerId)}
                            className={`flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
                              existingSess?.status === 'burned'
                                ? 'border border-[#5C1F25] bg-[#2B1215] text-[#F58A8E] hover:bg-[#3A171B]'
                                : 'bg-[#18A874] text-[#071510] hover:bg-[#1EC086]'
                            }`}
                          >
                            <ShieldCheck className="h-4 w-4" />
                            {openingSessionBrokerId === prop.brokerId
                              ? 'Allocating Local Proxy DID...'
                              : existingSess
                                ? existingSess.status === 'burned'
                                  ? 'Inspect Burned Channel'
                                  : 'Resume Masked Channel'
                                : 'Open Masked Channel'}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* STAGE 3: MASKED COMMS, CALLS, BURN THE BRIDGE, QR VIEWING, SMART REVEAL & DOUBLE-BLIND REVIEW */}
          {stage === 'channel' && (
            <div className="space-y-5">
              {!activeSession ? (
                <div className="rounded-xl border border-[#222B36] bg-[#11161C] p-8 text-center">
                  <Shield className="mx-auto h-8 w-8 text-[#697483]" />
                  <h3 className="mt-3 text-base font-semibold text-[#F2EFE9]">No Masked Channel Selected</h3>
                  <p className="mt-1 text-xs text-[#8A95A5]">
                    Pick an existing channel on the left or open a new masked channel from the Proposal Comparison Room.
                  </p>
                  <button
                    type="button"
                    onClick={() => setStage('proposals')}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#18A874] px-4 py-2 text-xs font-semibold text-[#071510]"
                  >
                    Go to Proposal Room
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  {/* Session Control Header + Masked Call + Burn the Bridge */}
                  <section
                    className={`rounded-xl border p-5 ${
                      activeSession.status === 'burned'
                        ? 'border-[#5C1F25] bg-[#171012] animate-sever-lock'
                        : activeSession.status === 'revealed'
                          ? 'border-[#4D3D20] bg-[#15130E]'
                          : 'border-[#222B36] bg-[#11161C]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h2 className="text-lg font-semibold text-[#F2EFE9]">{activeSession.brokerName}</h2>
                          <SessionStatusBadge status={activeSession.status} />
                        </div>
                        <p className="mt-1 text-xs text-[#9CA6B4]">
                          {activeSession.agencyName} — Session <span className="font-mono">{activeSession.id}</span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void loadSessionDetail(activeSession.id)}
                          disabled={loadingSessionDetail}
                          className="rounded-lg border border-[#26303D] bg-[#0D1116] p-2 text-[#9CA6B4] hover:text-[#F2EFE9]"
                          title="Refresh channel"
                        >
                          <RefreshCw className={`h-4 w-4 ${loadingSessionDetail ? 'animate-spin' : ''}`} />
                        </button>

                        <button
                          type="button"
                          onClick={() => void handlePlaceMaskedCall()}
                          disabled={calling}
                          className="inline-flex items-center gap-2 rounded-lg border border-[#2B4358] bg-[#13202D] px-3.5 py-2 text-xs font-semibold text-[#B9DAF6] transition-colors hover:bg-[#1A2C3E] disabled:opacity-50"
                        >
                          <PhoneCall className="h-3.5 w-3.5 text-[#67A5DA]" />
                          {calling ? 'Dialing Proxy...' : 'Place Masked Call'}
                        </button>

                        {activeSession.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => setShowBurnConfirm((v) => !v)}
                            className="inline-flex items-center gap-2 rounded-lg border border-[#7A242B] bg-[#B82832] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#CF323D]"
                          >
                            <Flame className="h-3.5 w-3.5" />
                            Burn the Bridge
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Proxy Route Telemetry Strip */}
                    <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg border border-[#1E2732] bg-[#0D1116] p-3.5 sm:grid-cols-3">
                      <div>
                        <div className="text-[11px] text-[#7F8B9B]">Assigned Local Proxy DID</div>
                        <div className="mt-0.5 font-mono text-sm font-semibold text-[#F2EFE9]">
                          {activeSession.proxyDid}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#7F8B9B]">
                          {activeSession.status === 'burned' ? 'Teardown Latency' : 'Ephemeral Route TTL'}
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#F2EFE9]">
                          {activeSession.status === 'burned' ? (
                            <span className="text-[#F58A8E]">
                              {activeSession.burnLatencyMs !== null
                                ? `${activeSession.burnLatencyMs.toFixed(1)}ms`
                                : 'Destroyed'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[#53D8A8]">
                              <Clock className="h-3.5 w-3.5" />
                              {formatRelativeTtl(activeSession.ttlExpiresAt)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#7F8B9B]">Caller Identity Shield</div>
                        <div className="mt-0.5 font-mono text-sm text-[#C7D0DC]">
                          {activeSession.blindBuyerId} → Broker
                        </div>
                      </div>
                    </div>

                    {/* Burn Confirmation Panel */}
                    {showBurnConfirm && activeSession.status === 'active' && (
                      <div className="mt-4 rounded-lg border border-[#7A242B] bg-[#241013] p-4 animate-veil-reveal">
                        <div className="flex items-start gap-2.5">
                          <Flame className="mt-0.5 h-4 w-4 shrink-0 text-[#E5484D]" />
                          <div className="flex-1">
                            <h3 className="text-sm font-semibold text-[#FFBCBF]">
                              Permanently Destroy This Proxy Route?
                            </h3>
                            <p className="mt-1 text-xs leading-relaxed text-[#E3A8AC]">
                              Burning the bridge deletes the Vault routing row in under 200ms. Any future call or message from this broker receives HTTP 410 Gone immediately.
                            </p>
                            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
                              <select
                                aria-label="Burn the Bridge reason"
                                value={burnReason}
                                onChange={(e) => setBurnReason(e.target.value)}
                                className="flex-1 rounded-md border border-[#5C1F25] bg-[#140A0B] px-3 py-2 text-xs text-[#F2EFE9]"
                              >
                                {BURN_REASONS.map((r) => (
                                  <option key={r} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={burning}
                                onClick={() => void handleBurnBridge()}
                                className="rounded-md bg-[#E5484D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#F15A5F] disabled:opacity-50"
                              >
                                {burning ? 'Severing Route...' : 'Confirm Burn Now'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Burned State Banner */}
                    {activeSession.status === 'burned' && (
                      <div className="mt-4 rounded-lg border border-[#5C1F25] bg-[#2B1215]/90 p-3.5 text-xs text-[#F6B4B7]">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[#FF9296]">
                          <span className="inline-flex items-center gap-1.5">
                            <PhoneOff className="h-4 w-4" />
                            Proxy Route Permanently Severed
                          </span>
                          <span className="font-mono">
                            Teardown: {activeSession.burnLatencyMs !== null ? `${activeSession.burnLatencyMs.toFixed(1)}ms` : '<2ms'}
                          </span>
                        </div>
                        <p className="mt-1">
                          Reason: {activeSession.burnReason ?? 'Buyer initiated teardown'} ({formatTimestamp(activeSession.burnedAt)}). Click &ldquo;Place Masked Call&rdquo; above to verify carrier HTTP 410 rejection.
                        </p>
                      </div>
                    )}

                    {/* Masked Call Feedback */}
                    {callResult && (
                      <div
                        className={`mt-4 rounded-lg border p-3.5 text-xs animate-veil-reveal ${
                          callResult.kind === 'connected'
                            ? 'border-[#1B4A3B] bg-[#0D261F]/80 text-[#BCECD9]'
                            : 'border-[#7A242B] bg-[#2B1215] text-[#FFADB0]'
                        }`}
                      >
                        {callResult.kind === 'connected' ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[#63E2B2]">
                              <span className="inline-flex items-center gap-1.5">
                                <PhoneCall className="h-3.5 w-3.5" />
                                Masked Voice Bridge Connected via {callResult.data.proxyDid}
                              </span>
                              <span className="font-mono">{callResult.data.latencyMs}ms</span>
                            </div>
                            <p className="text-[#C7F0DF]">Whisper: “{callResult.data.whisper}”</p>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[#FF8C90]">
                              <span className="inline-flex items-center gap-1.5">
                                <PhoneOff className="h-3.5 w-3.5" />
                                Carrier Rejected Call — HTTP {callResult.status} {callResult.code ? `(${callResult.code})` : ''}
                              </span>
                            </div>
                            <p>{callResult.error}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </section>

                  {/* Masked Chat Stream */}
                  <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-semibold text-[#F2EFE9]">Masked Chat & Anti-Leakage Scrubber</h3>
                        <p className="mt-0.5 text-xs text-[#8A95A5]">
                          Arabic & English phone numbers, WhatsApp invites, and handles are automatically redacted before Smart Reveal.
                        </p>
                      </div>
                      <span className="font-mono text-xs text-[#7F8B9B]">
                        {activeSession.messages.length} msgs
                      </span>
                    </div>

                    <div className="mt-4 max-h-80 space-y-2.5 overflow-y-auto rounded-lg border border-[#1D2530] bg-[#0B0E12] p-3.5">
                      {activeSession.messages.length === 0 ? (
                        <p className="py-6 text-center text-xs text-[#6F7B8A]">
                          Channel encrypted and ready. Send a message below.
                        </p>
                      ) : (
                        activeSession.messages.map((msg) => {
                          const isBuyer = msg.senderRole === 'buyer';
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
                              className={`flex flex-col ${isBuyer ? 'items-end' : 'items-start'}`}
                            >
                              <div
                                className={`max-w-[85%] rounded-lg border px-3.5 py-2.5 text-sm ${
                                  msg.redacted
                                    ? 'border-[#6A4A18] bg-[#241B0D] text-[#F6D79A]'
                                    : isBuyer
                                      ? 'border-[#1B4A3B] bg-[#0F2A22] text-[#E6F8F1]'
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
                                  <div className="mt-2 flex items-center gap-1.5 border-t border-[#523B18] pt-1.5 text-[11px] font-medium text-[#E5A032]">
                                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                                    <span>
                                      Redacted by Anti-Leakage Guardian: {msg.redactionReason ?? 'Off-platform contact blocked'}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <form onSubmit={handleSendMessage} className="mt-3 flex gap-2">
                      <input
                        type="text"
                        dir="auto"
                        disabled={activeSession.status === 'burned' || sendingChat}
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        placeholder={
                          activeSession.status === 'burned'
                            ? 'Bridge burned — chat permanently disabled'
                            : 'Ask about floor plan, developer payment schedule, or viewing availability...'
                        }
                        className="flex-1 rounded-lg border border-[#26303D] bg-[#0D1116] px-3.5 py-2.5 text-sm text-[#F2EFE9] placeholder:text-[#616C7B] disabled:opacity-50"
                      />
                      <button
                        type="submit"
                        disabled={activeSession.status === 'burned' || sendingChat || !chatText.trim()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#18A874] px-4 py-2.5 text-sm font-semibold text-[#071510] transition-colors hover:bg-[#1EC086] disabled:opacity-50"
                      >
                        <Send className="h-4 w-4" />
                        Send
                      </button>
                    </form>
                  </section>

                  {/* QR VIEWING PASS + SMART REVEAL + DOUBLE-BLIND REVIEW */}
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    {/* QR Viewing Pass */}
                    <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#F2EFE9]">QR Viewing Pass</h3>
                        <QrCode className="h-4 w-4 text-[#67A5DA]" />
                      </div>

                      {!sessionViewing ? (
                        <form onSubmit={handleScheduleViewing} className="mt-3 space-y-3">
                          <p className="text-xs text-[#9CA6B4]">
                            Book a verified site visit. Checking in via QR confirms broker quote honesty and releases your refundable Silver hold.
                          </p>
                          <div>
                            <label htmlFor="viewing-project" className="block text-xs text-[#9CA6B4]">
                              Project / Compound
                            </label>
                            <input
                              id="viewing-project"
                              required
                              disabled={activeSession.status === 'burned'}
                              value={viewingProject}
                              onChange={(e) => setViewingProject(e.target.value)}
                              placeholder="e.g. Mountain View iCity"
                              className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 text-xs text-[#F2EFE9] disabled:opacity-50"
                            />
                          </div>
                          <div>
                            <label htmlFor="viewing-dt" className="block text-xs text-[#9CA6B4]">
                              Viewing Date & Time
                            </label>
                            <input
                              id="viewing-dt"
                              type="datetime-local"
                              required
                              disabled={activeSession.status === 'burned'}
                              value={viewingDateTime}
                              onChange={(e) => setViewingDateTime(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 font-mono text-xs text-[#F2EFE9] disabled:opacity-50"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={schedulingViewing || activeSession.status === 'burned'}
                            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#2B4358] bg-[#13202D] px-3.5 py-2 text-xs font-semibold text-[#B9DAF6] hover:bg-[#1A2C3E] disabled:opacity-50"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {schedulingViewing ? 'Generating Pass...' : 'Issue QR Viewing Pass'}
                          </button>
                        </form>
                      ) : (
                        <div className="mt-3 space-y-3">
                          <div className="rounded-lg border border-[#243140] bg-[#0D1116] p-3.5">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-xs font-semibold text-[#F2EFE9]">{sessionViewing.projectName}</div>
                                <div className="mt-0.5 font-mono text-[11px] text-[#8A95A5]">
                                  {formatTimestamp(sessionViewing.scheduledAt)}
                                </div>
                              </div>
                              <span
                                className={`rounded px-2 py-0.5 font-mono text-[11px] capitalize ${
                                  sessionViewing.status === 'completed'
                                    ? 'bg-[#0D261F] text-[#53D8A8]'
                                    : 'bg-[#1A222C] text-[#B8C4D4]'
                                }`}
                              >
                                {sessionViewing.status}
                              </span>
                            </div>

                            <div className="mt-3 flex items-center justify-between rounded border border-dashed border-[#324255] bg-[#11171F] px-3 py-2">
                              <span className="text-[11px] text-[#8A95A5]">QR Token</span>
                              <span className="font-mono text-xs font-semibold tracking-wider text-[#F2EFE9]">
                                {sessionViewing.qrToken}
                              </span>
                            </div>

                            <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                              <div className="rounded bg-[#121820] px-2.5 py-1.5 text-[#C0C9D5]">
                                Buyer Check-In:{' '}
                                <strong className={sessionViewing.checkedInBuyer ? 'text-[#53D8A8]' : 'text-[#8A95A5]'}>
                                  {sessionViewing.checkedInBuyer ? 'Verified' : 'Pending'}
                                </strong>
                              </div>
                              <div className="rounded bg-[#121820] px-2.5 py-1.5 text-[#C0C9D5]">
                                Broker Check-In:{' '}
                                <strong className={sessionViewing.checkedInBroker ? 'text-[#53D8A8]' : 'text-[#8A95A5]'}>
                                  {sessionViewing.checkedInBroker ? 'Verified' : 'Pending'}
                                </strong>
                              </div>
                            </div>
                          </div>

                          {!sessionViewing.checkedInBuyer && (
                            <div className="space-y-2.5 rounded-lg border border-[#1E2732] bg-[#0D1116] p-3">
                              <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#D5DDE8]">
                                <input
                                  type="checkbox"
                                  checked={priceAccuracyConfirmed}
                                  onChange={(e) => setPriceAccuracyConfirmed(e.target.checked)}
                                  className="mt-0.5 h-4 w-4 accent-[#18A874]"
                                />
                                <span>Was the quoted unit real at the exact quoted price?</span>
                              </label>
                              <button
                                type="button"
                                disabled={checkingIn}
                                onClick={() => void handleBuyerCheckin()}
                                className="w-full rounded-lg bg-[#18A874] px-3 py-2 text-xs font-semibold text-[#071510] hover:bg-[#1EC086] disabled:opacity-50"
                              >
                                {checkingIn ? 'Verifying QR...' : 'Confirm Arrival & Submit Check-In'}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </section>

                    {/* Smart Reveal (Deal Lock) & Certificate */}
                    <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#F2EFE9]">Smart Reveal (Deal Lock)</h3>
                        <KeyRound className="h-4 w-4 text-[#D4AF6A]" />
                      </div>

                      {activeSession.status === 'revealed' || certIdDisplay ? (
                        <div className="mt-3 rounded-lg border border-[#5B4824] bg-gradient-to-b from-[#211B11] to-[#13100B] p-4 animate-veil-reveal">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-serif text-base font-medium text-[#F1D8A4]">
                              Master Client Protection Certificate
                            </span>
                            <Lock className="h-4 w-4 text-[#D4AF6A]" />
                          </div>
                          <div className="mt-1.5 font-mono text-sm font-semibold text-[#F2EFE9]">
                            {certIdDisplay ?? 'CERT-VEIL-ISSUED'}
                          </div>
                          <p className="mt-2 text-xs leading-relaxed text-[#C9B794]">
                            Legal KYC sealed strictly in Privacy Vault. Commission attribution locked against poaching and broker dispute.
                          </p>

                          {sessionCertificate && (
                            <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-[#3E321B] pt-3 text-xs">
                              {sessionCertificate.unitCode && (
                                <div>
                                  <dt className="text-[#9E8B67]">Unit Code</dt>
                                  <dd className="font-mono text-[#F2EFE9]">{String(sessionCertificate.unitCode)}</dd>
                                </div>
                              )}
                              {typeof sessionCertificate.agreedPrice === 'number' && (
                                <div>
                                  <dt className="text-[#9E8B67]">Agreed Price</dt>
                                  <dd className="font-mono text-[#F2EFE9]">
                                    {formatMoney(sessionCertificate.agreedPrice, currency)}
                                  </dd>
                                </div>
                              )}
                              {typeof sessionCertificate.veilPlatformFeeAmount === 'number' && (
                                <div>
                                  <dt className="text-[#9E8B67]">Platform Net</dt>
                                  <dd className="font-mono text-[#53D8A8]">
                                    {formatMoney(sessionCertificate.veilPlatformFeeAmount, currency)}
                                  </dd>
                                </div>
                              )}
                              {typeof sessionCertificate.brokerPayoutAmount === 'number' && (
                                <div>
                                  <dt className="text-[#9E8B67]">Broker Share</dt>
                                  <dd className="font-mono text-[#E8DFCE]">
                                    {formatMoney(sessionCertificate.brokerPayoutAmount, currency)}
                                  </dd>
                                </div>
                              )}
                            </dl>
                          )}

                          <div className="mt-3 border-t border-[#3E321B] pt-3">
                            <div className="text-[11px] font-medium text-[#E5C687]">Unlocked Buyer Closing Perks</div>
                            <ul className="mt-1.5 space-y-1 text-xs text-[#E8DFCE]">
                              {certPerksList.map((perk, idx) => (
                                <li key={idx} className="flex items-center gap-1.5">
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#18A874]" />
                                  <span>{perk}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 space-y-3">
                          <p className="text-xs leading-relaxed text-[#9CA6B4]">
                            Only reveal your legal identity at reservation time. BeitEznak seals your KYC inside the Vault, locks developer commission attribution, and unlocks Free Legal Contract Audit + Snagging Credit.
                          </p>
                          <button
                            type="button"
                            disabled={activeSession.status === 'burned'}
                            onClick={() => setShowRevealModal(true)}
                            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4AF6A] px-4 py-2.5 text-xs font-semibold text-[#161108] transition-colors hover:bg-[#E2BF7D] disabled:opacity-50"
                          >
                            <Lock className="h-3.5 w-3.5" />
                            Smart Reveal & Reserve Unit
                          </button>
                        </div>
                      )}
                    </section>
                  </div>

                  {/* Buyer Double-Blind Review */}
                  <section className="rounded-xl border border-[#222B36] bg-[#11161C] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-[#F2EFE9]">Double-Blind Merit Review</h3>
                        <p className="mt-0.5 text-xs text-[#8A95A5]">
                          Neither side sees the other’s rating until both submit — preventing retaliatory reviews.
                        </p>
                      </div>
                      {sessionReview && (
                        <span
                          className={`rounded border px-2.5 py-1 text-xs font-medium ${
                            sessionReview.revealed
                              ? 'border-[#1B4A3B] bg-[#0D261F] text-[#53D8A8]'
                              : 'border-[#523B18] bg-[#291F0F] text-[#F2CE8A]'
                          }`}
                        >
                          {sessionReview.revealed
                            ? 'Mutually Revealed'
                            : sessionReview.buyerSubmitted
                              ? 'Buyer Sealed — Awaiting Broker'
                              : 'Awaiting Buyer Rating'}
                        </span>
                      )}
                    </div>

                    {sessionReview?.revealed ? (
                      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 animate-veil-reveal">
                        <div className="rounded-lg border border-[#1E2732] bg-[#0D1116] p-4">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#F2EFE9]">Your Buyer Review</span>
                            <span className="font-mono text-[#E5C687]">
                              {sessionReview.buyerRating?.score ?? '—'}/5
                            </span>
                          </div>
                          <p className="mt-2 text-xs text-[#B6C0CD]">
                            “{sessionReview.buyerRating?.comment}”
                          </p>
                          <div className="mt-2.5 flex flex-wrap gap-2 text-[11px] text-[#8CE0BF]">
                            {sessionReview.buyerRating?.accuratePricing && <span>Accurate pricing</span>}
                            {sessionReview.buyerRating?.zeroPushiness && <span>Zero pushiness</span>}
                          </div>
                        </div>
                        <div className="rounded-lg border border-[#1E2732] bg-[#0D1116] p-4">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#F2EFE9]">Broker Review of You</span>
                            <span className="font-mono text-[#E5C687]">
                              {sessionReview.brokerRating?.score ?? '—'}/5
                            </span>
                          </div>
                          <p className="mt-2 text-xs text-[#B6C0CD]">
                            “{sessionReview.brokerRating?.comment}”
                          </p>
                          <div className="mt-2.5 flex flex-wrap gap-2 text-[11px] text-[#8CE0BF]">
                            {sessionReview.brokerRating?.clearRequirements && <span>Clear requirements</span>}
                            {sessionReview.brokerRating?.respectful && <span>Respectful</span>}
                          </div>
                        </div>
                      </div>
                    ) : sessionReview?.buyerSubmitted ? (
                      <div className="mt-4 rounded-lg border border-[#523B18] bg-[#291F0F]/50 p-4 text-xs text-[#F2CE8A]">
                        Your rating is sealed in the review vault. Switch to the Broker Console and submit the broker review on session{' '}
                        <span className="font-mono text-[#F2EFE9]">{activeSession.id}</span> to unlock both sides simultaneously.
                      </div>
                    ) : (
                      <form onSubmit={handleSubmitBuyerReview} className="mt-4 space-y-3">
                        <div className="flex flex-wrap items-center gap-4">
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                onClick={() => setReviewScore(star)}
                                className="rounded p-1 transition-colors hover:bg-white/5"
                                aria-label={`Rate ${star} out of 5`}
                              >
                                <Star
                                  className={`h-5 w-5 ${
                                    star <= reviewScore
                                      ? 'fill-[#D4AF6A] text-[#D4AF6A]'
                                      : 'text-[#394554]'
                                  }`}
                                />
                              </button>
                            ))}
                          </div>
                          <label className="flex items-center gap-2 text-xs text-[#C7D0DC]">
                            <input
                              type="checkbox"
                              checked={reviewAccuratePricing}
                              onChange={(e) => setReviewAccuratePricing(e.target.checked)}
                              className="accent-[#18A874]"
                            />
                            Accurate Pricing
                          </label>
                          <label className="flex items-center gap-2 text-xs text-[#C7D0DC]">
                            <input
                              type="checkbox"
                              checked={reviewZeroPushiness}
                              onChange={(e) => setReviewZeroPushiness(e.target.checked)}
                              className="accent-[#18A874]"
                            />
                            Zero Pushiness
                          </label>
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row">
                          <input
                            type="text"
                            value={reviewComment}
                            onChange={(e) => setReviewComment(e.target.value)}
                            placeholder="Share factual feedback on pricing accuracy and professionalism..."
                            className="flex-1 rounded-lg border border-[#26303D] bg-[#0D1116] px-3 py-2 text-xs text-[#F2EFE9]"
                          />
                          <button
                            type="submit"
                            disabled={submittingReview}
                            className="rounded-lg bg-[#F2EFE9] px-4 py-2 text-xs font-semibold text-[#0B0E11] hover:bg-white disabled:opacity-50"
                          >
                            {submittingReview ? 'Sealing...' : 'Submit Blind Review'}
                          </button>
                        </div>
                      </form>
                    )}
                  </section>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* SMART REVEAL MODAL */}
      {showRevealModal && activeSession && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="smart-reveal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-xl border border-[#4D3D20] bg-[#11161C] p-6 shadow-2xl animate-veil-reveal">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="smart-reveal-title" className="font-serif text-xl font-medium text-[#F2EFE9]">
                  Smart Reveal & Deal Lock
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#9CA6B4]">
                  KYC fields below are encrypted with AES-256-GCM inside the Privacy Vault only and never written to the Core DB.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRevealModal(false)}
                className="rounded p-1 text-[#8A95A5] hover:bg-white/5 hover:text-[#F2EFE9]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSmartReveal} className="mt-5 space-y-3.5">
              <div>
                <label htmlFor="reveal-name" className="block text-xs font-medium text-[#C5CED9]">
                  Legal Full Name (for Developer Reservation Contract)
                </label>
                <input
                  id="reveal-name"
                  required
                  value={revealLegalName}
                  onChange={(e) => setRevealLegalName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#283340] bg-[#0B0E11] px-3 py-2 text-sm text-[#F2EFE9]"
                />
              </div>
              <div>
                <label htmlFor="reveal-id" className="block text-xs font-medium text-[#C5CED9]">
                  National ID or Passport Number
                </label>
                <input
                  id="reveal-id"
                  required
                  value={revealNationalId}
                  onChange={(e) => setRevealNationalId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#283340] bg-[#0B0E11] px-3 py-2 font-mono text-sm text-[#F2EFE9]"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="reveal-unit" className="block text-xs font-medium text-[#C5CED9]">
                    Reserved Unit Code
                  </label>
                  <input
                    id="reveal-unit"
                    required
                    value={revealUnitCode}
                    onChange={(e) => setRevealUnitCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#283340] bg-[#0B0E11] px-3 py-2 font-mono text-sm text-[#F2EFE9]"
                  />
                </div>
                <div>
                  <label htmlFor="reveal-price" className="block text-xs font-medium text-[#C5CED9]">
                    Agreed Price ({currency})
                  </label>
                  <input
                    id="reveal-price"
                    type="number"
                    required
                    value={revealAgreedPrice}
                    onChange={(e) => setRevealAgreedPrice(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-[#283340] bg-[#0B0E11] px-3 py-2 font-mono text-sm text-[#F2EFE9]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={() => setShowRevealModal(false)}
                  className="rounded-lg border border-[#283340] px-4 py-2 text-xs font-medium text-[#B8C2CF] hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={revealing}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF6A] px-4 py-2 text-xs font-semibold text-[#161108] hover:bg-[#E2BF7D] disabled:opacity-50"
                >
                  <Lock className="h-3.5 w-3.5" />
                  {revealing ? 'Issuing Protection Certificate...' : 'Confirm Smart Reveal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
