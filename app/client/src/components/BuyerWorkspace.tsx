import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  Award,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  FileCheck2,
  Flag,
  Gift,
  KeyRound,
  Landmark,
  Lock,
  MessageCircle,
  PauseCircle,
  Phone,
  PhoneCall,
  PhoneOff,
  PlayCircle,
  Plus,
  QrCode,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type {
  Broker,
  BuyerProfile,
  BuyerReferralResponse,
  ClientProtectionCertificate,
  ConciergeParseResponse,
  DemandBrief,
  DisputeCase,
  DisputeCategory,
  DoubleBlindReview,
  EscrowEoiReservation,
  Market,
  MaskedSession,
  MortgageOfferQuote,
  PaymentMode,
  Proposal,
  TransactionType,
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
  SessionStatusBadge,
} from './StatusBadges';
import { PrivacyPassCard } from './ios/PrivacyPassCard';
import { BurnBridgeSlider } from './ios/BurnBridgeSlider';
import { MaskedCallSheet, type CallSheetState } from './ios/MaskedCallSheet';

interface BuyerWorkspaceProps {
  authenticatedBuyerId: string;
  market: Market;
  onDataMutated?: () => void;
}

type BuyerStage = 'concierge' | 'offers' | 'private-line' | 'viewing-deed';

const CONCIERGE_PRESETS: Record<
  Market,
  Array<{ label: string; lang: 'AR' | 'EN'; text: string }>
> = {
  cairo: [
    {
      label: 'عايز شقة 3 غرف في التجمع الخامس ب 13 مليون ومقدم 2 مليون',
      lang: 'AR',
      text: 'عايز شقة 3 غرف في التجمع الخامس ب 13 مليون ومقدم 2 مليون',
    },
    {
      label: '3BR in New Cairo under 15M EGP, 2M down, installments',
      lang: 'EN',
      text: '3BR in New Cairo under 15M EGP, 2M down, ready in 2 years, installments preferred',
    },
  ],
  dubai: [
    {
      label: '2BR in Dubai Hills Estate under 3.2M AED, 650k down',
      lang: 'EN',
      text: '2BR apartment in Dubai Hills Estate under 3.2M AED, 650k down payment, mortgage ready in 60 days',
    },
    {
      label: 'عايز شقة غرفتين في دبي هيلز بحد أقصى 3 مليون درهم ومقدم 600 ألف',
      lang: 'AR',
      text: 'عايز شقة غرفتين في دبي هيلز بحد أقصى 3 مليون درهم ومقدم 600 ألف',
    },
  ],
  riyadh: [
    {
      label: 'ابحث عن فيلا 4 غرف في حطين بميزانية 4 مليون ريال خلال شهرين',
      lang: 'AR',
      text: 'ابحث عن فيلا 4 غرف في حطين بميزانية 4 مليون ريال بمقدم 800 ألف خلال شهرين',
    },
    {
      label: '4BR Villa in Diriyah or Hittin under 4.8M SAR, mortgage ready',
      lang: 'EN',
      text: '4BR Villa in Hittin Riyadh budget 3.8M to 4.8M SAR, 900k down payment, mortgage within 60 days',
    },
  ],
};

const BURN_REASONS = [
  'Broker was pushy or overly persistent',
  'Bait pricing mismatch vs. quoted brief',
  'Attempted off-platform WhatsApp poaching',
  'Decided not to proceed with this option',
];

const STAGE_ITEMS: Array<{
  key: BuyerStage;
  label: string;
  icon: typeof Sparkles;
}> = [
  { key: 'concierge', label: 'Concierge', icon: Sparkles },
  { key: 'offers', label: 'Offers', icon: Building2 },
  { key: 'private-line', label: 'Private Line', icon: MessageCircle },
  { key: 'viewing-deed', label: 'Viewing & Deed', icon: KeyRound },
];

const EASE_IOS: [number, number, number, number] = [0.22, 1, 0.36, 1];

function ClarityRing({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const strokeColor =
    clamped >= 80 ? '#0E8A5F' : clamped >= 60 ? '#B68938' : '#D92D20';

  return (
    <div className="relative flex h-[84px] w-[84px] shrink-0 items-center justify-center">
      <svg
        width="84"
        height="84"
        viewBox="0 0 84 84"
        className="-rotate-90"
        aria-label={`Brief clarity score ${clamped} out of 100`}
      >
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke="rgba(20, 21, 23, 0.08)"
          strokeWidth="6"
        />
        <motion.circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{
            strokeDashoffset: circumference * (1 - clamped / 100),
          }}
          transition={{ duration: 0.85, ease: EASE_IOS }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-lg font-semibold leading-none tracking-tight tabular-nums text-[#141517]">
          {clamped}
        </span>
        <span className="mt-0.5 text-[10px] font-medium text-[#686C74]">
          clarity
        </span>
      </div>
    </div>
  );
}

function QrVisualMatrix({ token }: { token: string }) {
  const cells = useMemo(() => {
    let hash = 2166136261;
    for (let i = 0; i < token.length; i += 1) {
      hash ^= token.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const grid: boolean[] = [];
    for (let idx = 0; idx < 49; idx += 1) {
      const r = Math.floor(idx / 7);
      const c = idx % 7;
      const inTopLeft = r < 2 && c < 2;
      const inTopRight = r < 2 && c >= 5;
      const inBottomLeft = r >= 5 && c < 2;
      if (inTopLeft || inTopRight || inBottomLeft) {
        grid.push(true);
      } else {
        hash = Math.imul(hash ^ (idx + 17), 2654435761);
        grid.push(((hash >>> 28) & 1) === 1);
      }
    }
    return grid;
  }, [token]);

  return (
    <div
      className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl bg-white p-2.5 shadow-ios-sm ring-1 ring-black/[0.06]"
      aria-hidden="true"
    >
      <div className="grid h-full w-full grid-cols-7 gap-[2.5px]">
        {cells.map((filled, idx) => (
          <span
            key={idx}
            className={`rounded-[2px] ${
              filled ? 'bg-[#141517]' : 'bg-[#141517]/[0.06]'
            }`}
          />
        ))}
      </div>
    </div>
  );
}

export function BuyerWorkspace({
  authenticatedBuyerId,
  market,
  onDataMutated,
}: BuyerWorkspaceProps) {
  const activeBuyerId = authenticatedBuyerId;

  // Core loaded state
  const [buyer, setBuyer] = useState<BuyerProfile | null>(null);
  const [briefs, setBriefs] = useState<DemandBrief[]>([]);
  const [sessions, setSessions] = useState<MaskedSession[]>([]);
  const [viewings, setViewings] = useState<Viewing[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  // Focused 4-stage navigation
  const [stage, setStage] = useState<BuyerStage>('concierge');

  // Blind Proof-of-Intent (BPI) controls
  const [bpiBusy, setBpiBusy] = useState<'silver' | 'gold' | null>(null);
  const [showGoldDrawer, setShowGoldDrawer] = useState(false);
  const [goldBandMin, setGoldBandMin] = useState(
    market === 'cairo' ? 12000000 : 2500000,
  );
  const [goldBandMax, setGoldBandMax] = useState(
    market === 'cairo' ? 16000000 : 3500000,
  );
  const [bpiMessage, setBpiMessage] = useState<string | null>(null);

  // Stage 1: AI Concierge state
  const [conciergeInput, setConciergeInput] = useState(
    CONCIERGE_PRESETS[market][0].text,
  );
  const [parsingConcierge, setParsingConcierge] = useState(false);
  const [conciergeResult, setConciergeResult] =
    useState<ConciergeParseResponse | null>(null);
  const [draftTransactionType, setDraftTransactionType] =
    useState<TransactionType>('buy');
  const [draftDistrict, setDraftDistrict] = useState(
    market === 'cairo'
      ? 'New Cairo'
      : market === 'riyadh'
        ? 'Hittin'
        : 'Dubai Hills Estate',
  );
  const [draftUnitType, setDraftUnitType] = useState(
    market === 'cairo'
      ? '3BR Apartment'
      : market === 'riyadh'
        ? '4BR Villa'
        : '2BR Apartment',
  );
  const [draftBudgetMin, setDraftBudgetMin] = useState(
    market === 'cairo' ? 11000000 : market === 'riyadh' ? 3600000 : 2400000,
  );
  const [draftBudgetMax, setDraftBudgetMax] = useState(
    market === 'cairo' ? 14000000 : market === 'riyadh' ? 4800000 : 3200000,
  );
  const [draftDownPayment, setDraftDownPayment] = useState(
    market === 'cairo' ? 2000000 : market === 'riyadh' ? 900000 : 650000,
  );
  const [draftPaymentMode, setDraftPaymentMode] =
    useState<PaymentMode>('installments');
  const [draftTimelineDays, setDraftTimelineDays] = useState(90);
  const [draftNotes, setDraftNotes] = useState('');
  const [publishingBrief, setPublishingBrief] = useState(false);
  const [publishedMatch, setPublishedMatch] = useState<{
    brief: DemandBrief;
    matchedBrokers: Broker[];
  } | null>(null);

  // Stage 2: Editorial Offers state
  const [selectedBriefId, setSelectedBriefId] = useState<string | null>(null);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loadingProposals, setLoadingProposals] = useState(false);
  const [openingSessionBrokerId, setOpeningSessionBrokerId] = useState<
    string | null
  >(null);

  // Stage 3 & 4: Active Masked Session detail state
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null,
  );
  const [activeSession, setActiveSession] = useState<MaskedSession | null>(
    null,
  );
  const [sessionViewing, setSessionViewing] = useState<Viewing | null>(null);
  const [sessionReview, setSessionReview] =
    useState<DoubleBlindReview | null>(null);
  const [loadingSessionDetail, setLoadingSessionDetail] = useState(false);

  // Chat, Masked Call Sheet & Burn Bridge
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [calling, setCalling] = useState(false);
  const [callSheet, setCallSheet] = useState<CallSheetState | null>(null);
  const [burnReason, setBurnReason] = useState(BURN_REASONS[0]);
  const [burning, setBurning] = useState(false);

  // QR Viewing Pass & Check-in
  const [viewingProject, setViewingProject] = useState('');
  const [viewingDateTime, setViewingDateTime] = useState(() => {
    const dt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return dt.toISOString().slice(0, 16);
  });
  const [schedulingViewing, setSchedulingViewing] = useState(false);
  const [priceAccuracyConfirmed, setPriceAccuracyConfirmed] = useState(true);
  const [checkingIn, setCheckingIn] = useState(false);

  // Smart Reveal KYC Modal & Master Client Protection Deed
  const [showRevealModal, setShowRevealModal] = useState(false);
  const [revealLegalName, setRevealLegalName] = useState(
    market === 'cairo' ? 'Karim El-Masry' : 'Tariq Al-Mansoori',
  );
  const [revealNationalId, setRevealNationalId] = useState(
    market === 'cairo' ? '29104120102847' : '784-1990-4821903-1',
  );
  const [revealUnitCode, setRevealUnitCode] = useState(
    market === 'cairo' ? 'MV-ICITY-B4-302' : 'DHE-PARK-1104',
  );
  const [revealAgreedPrice, setRevealAgreedPrice] = useState(
    market === 'cairo' ? 13200000 : 2950000,
  );
  const [revealing, setRevealing] = useState(false);
  const [issuedCertificate, setIssuedCertificate] =
    useState<ClientProtectionCertificate | null>(null);

  // Buyer Double-Blind Review
  const [reviewScore, setReviewScore] = useState(5);
  const [reviewAccuratePricing, setReviewAccuratePricing] = useState(true);
  const [reviewZeroPushiness, setReviewZeroPushiness] = useState(true);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Quiet floating toast banner
  const [actionBanner, setActionBanner] = useState<{
    tone: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);

  // Phase 2: Pause Hunt (Ghost Mode), Optional Phone Linking, Referrals & Proposal Decisions
  const [togglingPause, setTogglingPause] = useState(false);
  const [showLinkPhoneDrawer, setShowLinkPhoneDrawer] = useState(false);
  const [optionalPhoneInput, setOptionalPhoneInput] = useState('');
  const [linkingPhone, setLinkingPhone] = useState(false);
  const [showReferralDrawer, setShowReferralDrawer] = useState(false);
  const [referralInfo, setReferralInfo] = useState<BuyerReferralResponse | null>(null);
  const [redeemCodeInput, setRedeemCodeInput] = useState('');
  const [redeemingReferral, setRedeemingReferral] = useState(false);
  const [copiedRefCode, setCopiedRefCode] = useState(false);
  const [decidingProposalId, setDecidingProposalId] = useState<string | null>(null);

  // Phase 3: Embedded Blind Mortgage Pre-Qualification (Auto-Gold)
  const [showMortgageDrawer, setShowMortgageDrawer] = useState(false);
  const [mtgIncome, setMtgIncome] = useState(
    market === 'cairo' ? 350000 : market === 'riyadh' ? 55000 : 48000,
  );
  const [mtgDebt, setMtgDebt] = useState(
    market === 'cairo' ? 20000 : market === 'riyadh' ? 4000 : 3500,
  );
  const [mtgDownPayment, setMtgDownPayment] = useState(
    market === 'cairo' ? 3000000 : market === 'riyadh' ? 850000 : 650000,
  );
  const [mtgTenorYears, setMtgTenorYears] = useState(15);
  const [mtgEmployment, setMtgEmployment] = useState<
    'salaried' | 'business_owner' | 'expat_investor'
  >('salaried');
  const [quotingMortgage, setQuotingMortgage] = useState(false);
  const [mortgageQuotes, setMortgageQuotes] = useState<MortgageOfferQuote[]>([]);
  const [acceptingBankCode, setAcceptingBankCode] = useState<string | null>(null);

  // Phase 3: Protected Escrow EOI & Disputes Desk
  const [sessionEscrowEoi, setSessionEscrowEoi] =
    useState<EscrowEoiReservation | null>(null);
  const [sessionDisputes, setSessionDisputes] = useState<DisputeCase[]>([]);
  const [eoiAmount, setEoiAmount] = useState(
    market === 'cairo' ? 100000 : market === 'riyadh' ? 25000 : 25000,
  );
  const [lockingEoi, setLockingEoi] = useState(false);
  const [showDisputeForm, setShowDisputeForm] = useState(false);
  const [disputeCategory, setDisputeCategory] =
    useState<DisputeCategory>('bait_pricing');
  const [disputeSummary, setDisputeSummary] = useState('');
  const [submittingDispute, setSubmittingDispute] = useState(false);

  const activeMarket: Market = buyer?.market ?? market;
  const currency = getCurrencyForMarket(activeMarket);

  // Sync defaults when authenticated buyer or market changes
  useEffect(() => {
    setGoldBandMin(
      market === 'cairo' ? 12000000 : market === 'riyadh' ? 3500000 : 2500000,
    );
    setGoldBandMax(
      market === 'cairo' ? 16000000 : market === 'riyadh' ? 5000000 : 3500000,
    );
    setBpiMessage(null);
    setShowGoldDrawer(false);
    setShowMortgageDrawer(false);
    setMortgageQuotes([]);
    setMtgIncome(
      market === 'cairo' ? 350000 : market === 'riyadh' ? 55000 : 48000,
    );
    setMtgDebt(
      market === 'cairo' ? 20000 : market === 'riyadh' ? 4000 : 3500,
    );
    setMtgDownPayment(
      market === 'cairo' ? 3000000 : market === 'riyadh' ? 850000 : 650000,
    );
    setEoiAmount(market === 'cairo' ? 100000 : 25000);
    setConciergeInput(CONCIERGE_PRESETS[market][0].text);
    setConciergeResult(null);
    setDraftDistrict(
      market === 'cairo'
        ? 'New Cairo'
        : market === 'riyadh'
          ? 'Hittin'
          : 'Dubai Hills Estate',
    );
    setDraftUnitType(
      market === 'cairo'
        ? '3BR Apartment'
        : market === 'riyadh'
          ? '4BR Villa'
          : '2BR Apartment',
    );
    setDraftBudgetMin(
      market === 'cairo' ? 11000000 : market === 'riyadh' ? 3600000 : 2400000,
    );
    setDraftBudgetMax(
      market === 'cairo' ? 14000000 : market === 'riyadh' ? 4800000 : 3200000,
    );
    setDraftDownPayment(
      market === 'cairo' ? 2000000 : market === 'riyadh' ? 800000 : 650000,
    );
    setDraftNotes('');
    setPublishedMatch(null);
    setSelectedBriefId(null);
    setSelectedSessionId(null);
    setActiveSession(null);
    setViewingProject('');
    setCallSheet(null);
    setIssuedCertificate(null);
    setRevealLegalName(
      market === 'cairo'
        ? 'Karim El-Masry'
        : market === 'riyadh'
          ? 'Faisal Al-Qahtani'
          : 'Tariq Al-Mansoori',
    );
    setRevealNationalId(
      market === 'cairo'
        ? '29104120102847'
        : market === 'riyadh'
          ? '1092481029'
          : '784-1990-4821903-1',
    );
    setRevealUnitCode(
      market === 'cairo'
        ? 'MV-ICITY-B4-302'
        : market === 'riyadh'
          ? 'ROSHN-SEDRA-V14'
          : 'DHE-PARK-1104',
    );
    setRevealAgreedPrice(
      market === 'cairo' ? 13200000 : market === 'riyadh' ? 4200000 : 2950000,
    );
  }, [market, authenticatedBuyerId]);

  const loadBuyerWorkspace = useCallback(async (id: string) => {
    setLoadingWorkspace(true);
    setWorkspaceError(null);
    try {
      const res = await api.getBuyerWorkspace(id);
      setBuyer(res.buyer);
      setBriefs(res.briefs ?? []);
      setSessions(res.sessions ?? []);
      setViewings(res.viewings ?? []);

      // Keep BPI band and KYC defaults coherent if switching between Cairo/Dubai seeded buyers directly
      const buyerMkt = res.buyer.market;
      setGoldBandMin((prev) =>
        buyerMkt === 'cairo' && prev < 5000000
          ? 12000000
          : buyerMkt === 'dubai' && prev > 8000000
            ? 2500000
            : prev,
      );
      setGoldBandMax((prev) =>
        buyerMkt === 'cairo' && prev < 5000000
          ? 16000000
          : buyerMkt === 'dubai' && prev > 10000000
            ? 3500000
            : prev,
      );

      setSelectedBriefId((prev) => {
        if (prev && res.briefs.some((b) => b.id === prev)) return prev;
        return res.briefs[0]?.id ?? null;
      });
      setSelectedSessionId((prev) => {
        if (prev && res.sessions.some((s) => s.id === prev)) return prev;
        return res.sessions[0]?.id ?? null;
      });
    } catch (err) {
      setWorkspaceError(
        err instanceof Error ? err.message : 'Failed to load buyer profile',
      );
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
      setSessionEscrowEoi(detail.escrowEoi ?? null);
      setSessionDisputes(detail.disputes ?? []);
      if (detail.viewing?.projectName) {
        setViewingProject(detail.viewing.projectName);
      }
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to load session details',
      });
    } finally {
      setLoadingSessionDetail(false);
    }
  }, []);

  useEffect(() => {
    if (selectedSessionId) {
      setCallSheet(null);
      setViewingProject('');
      setIssuedCertificate((prev) =>
        prev?.sessionId === selectedSessionId ? prev : null,
      );
      void loadSessionDetail(selectedSessionId);
    } else {
      setActiveSession(null);
      setSessionViewing(null);
      setSessionReview(null);
      setViewingProject('');
      setIssuedCertificate(null);
    }
  }, [selectedSessionId, loadSessionDetail]);

  // Prefill viewing project name & agreed price from matched proposal
  useEffect(() => {
    if (!activeSession) return;
    if (!viewingProject) {
      const matchingProp = proposals.find(
        (p) =>
          p.briefId === activeSession.briefId &&
          p.brokerId === activeSession.brokerId,
      );
      if (matchingProp) {
        setViewingProject(matchingProp.projectName);
        setRevealAgreedPrice(matchingProp.totalPrice);
      } else {
        const matchingBrief = briefs.find(
          (b) => b.id === activeSession.briefId,
        );
        if (matchingBrief) {
          setViewingProject(`${matchingBrief.district} Residence`);
          setRevealAgreedPrice(matchingBrief.budgetMax);
        }
      }
    }
  }, [activeSession, proposals, briefs, viewingProject]);

  const handleTogglePauseHunt = async () => {
    if (!buyer) return;
    setTogglingPause(true);
    try {
      const nextPaused = !buyer.pausedHunt;
      const res = await api.updateBuyerPrivacy(buyer.blindBuyerId, {
        pausedHunt: nextPaused,
      });
      setBuyer(res.buyer);
      setActionBanner({
        tone: nextPaused ? 'warn' : 'ok',
        text: nextPaused
          ? 'Pause Hunt active — all incoming advisor calls are silenced until you resume.'
          : 'Hunt resumed — your quiet hours schedule is active again.',
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to update privacy state.',
      });
    } finally {
      setTogglingPause(false);
    }
  };

  const handleLinkOptionalPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyer || !optionalPhoneInput.trim()) return;
    setLinkingPhone(true);
    try {
      const res = await api.linkBuyerPhone(buyer.blindBuyerId, {
        phone: optionalPhoneInput.trim(),
      });
      setBuyer(res.buyer);
      setShowLinkPhoneDrawer(false);
      setOptionalPhoneInput('');
      setActionBanner({
        tone: 'ok',
        text: 'Phone encrypted inside AES-256-GCM Privacy Vault. Carrier PSTN masked lines unlocked.',
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to link optional phone.',
      });
    } finally {
      setLinkingPhone(false);
    }
  };

  const loadReferralInfo = useCallback(async (buyerId: string) => {
    try {
      const res = await api.getBuyerReferrals(buyerId);
      setReferralInfo(res);
    } catch {
      // Optional drawer load
    }
  }, []);

  useEffect(() => {
    if (showReferralDrawer && activeBuyerId) {
      void loadReferralInfo(activeBuyerId);
    }
  }, [showReferralDrawer, activeBuyerId, loadReferralInfo]);

  const handleRedeemReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyer || !redeemCodeInput.trim()) return;
    setRedeemingReferral(true);
    try {
      const res = await api.redeemBuyerReferral(buyer.blindBuyerId, {
        code: redeemCodeInput.trim(),
      });
      setBuyer(res.buyer);
      setRedeemCodeInput('');
      await loadReferralInfo(buyer.blindBuyerId);
      setActionBanner({
        tone: 'ok',
        text: `Referral activated! +10 Trust Boost & ${res.bonusCredit} unlocked for both passes.`,
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Referral code redemption failed.',
      });
    } finally {
      setRedeemingReferral(false);
    }
  };

  const handleProposalDecision = async (
    proposalId: string,
    decision: 'shortlisted' | 'rejected',
  ) => {
    setDecidingProposalId(proposalId);
    try {
      const res = await api.decideProposal(proposalId, {
        decision,
        burnSessionIfOpen: decision === 'rejected',
      });
      if (selectedBriefId) {
        await loadProposals(selectedBriefId);
      }
      await loadBuyerWorkspace(activeBuyerId);
      setActionBanner({
        tone: decision === 'shortlisted' ? 'ok' : 'warn',
        text:
          decision === 'shortlisted'
            ? `Shortlisted ${res.proposal.projectName} for priority comparison.`
            : res.burnedSessionId
              ? `Politely dismissed ${res.proposal.projectName} and automatically burned proxy session ${res.burnedSessionId}.`
              : `Politely dismissed ${res.proposal.projectName}.`,
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not update proposal decision.',
      });
    } finally {
      setDecidingProposalId(null);
    }
  };

  const handleQuoteMortgage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyer) return;
    setQuotingMortgage(true);
    try {
      const res = await api.quoteBlindMortgage(buyer.blindBuyerId, {
        monthlyIncome: Number(mtgIncome),
        monthlyDebt: Number(mtgDebt),
        downPayment: Number(mtgDownPayment),
        tenorYears: Number(mtgTenorYears),
        employmentType: mtgEmployment,
      });
      setMortgageQuotes(res.quotes);
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to evaluate blind mortgage.',
      });
    } finally {
      setQuotingMortgage(false);
    }
  };

  const handleAcceptMortgage = async (bankCode: string) => {
    if (!buyer) return;
    setAcceptingBankCode(bankCode);
    try {
      const res = await api.acceptBlindMortgage(buyer.blindBuyerId, {
        monthlyIncome: Number(mtgIncome),
        monthlyDebt: Number(mtgDebt),
        downPayment: Number(mtgDownPayment),
        tenorYears: Number(mtgTenorYears),
        employmentType: mtgEmployment,
        bankCode,
      });
      setBuyer(res.buyer);
      setShowMortgageDrawer(false);
      setActionBanner({
        tone: 'ok',
        text: `Blind Mortgage Pre-Qualification issued (${res.preApproval.badgeLabel}). Upgraded to Gold Priority automatically!`,
      });
      await loadBuyerWorkspace(buyer.blindBuyerId);
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not activate mortgage pre-approval.',
      });
    } finally {
      setAcceptingBankCode(null);
    }
  };

  const handleLockEscrowEoi = async () => {
    if (!activeSession) return;
    setLockingEoi(true);
    try {
      const res = await api.createEscrowEoi(activeSession.id, {
        reservationAmount: Number(eoiAmount),
        requestLegalAudit: true,
      });
      setSessionEscrowEoi(res.escrowEoi);
      await loadSessionDetail(activeSession.id);
      setActionBanner({
        tone: 'ok',
        text: `Protected EOI ${res.escrowEoi.id} locked. Free Legal SPA Review activated & Snagging Voucher ${res.escrowEoi.snaggingVoucherCode} issued.`,
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not lock Escrow EOI.',
      });
    } finally {
      setLockingEoi(false);
    }
  };

  const handleAdvanceEoiAllocation = async () => {
    if (!activeSession) return;
    setLockingEoi(true);
    try {
      const res = await api.updateEscrowEoi(activeSession.id, {
        status: 'developer_allocated',
      });
      setSessionEscrowEoi(res.escrowEoi);
      setActionBanner({
        tone: 'ok',
        text: `Unit ${res.escrowEoi.unitCode} confirmed Developer Allocated under BeitEznak Protection.`,
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not update EOI milestone.',
      });
    } finally {
      setLockingEoi(false);
    }
  };

  const handleOpenDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !disputeSummary.trim()) return;
    setSubmittingDispute(true);
    try {
      const res = await api.openSessionDispute(activeSession.id, {
        category: disputeCategory,
        summary: disputeSummary.trim(),
      });
      setSessionDisputes((prev) => [res.dispute, ...prev]);
      setDisputeSummary('');
      setShowDisputeForm(false);
      setActionBanner({
        tone: 'warn',
        text: `Compliance dispute ${res.dispute.id} logged and routed to the Ops Escrow & Arbitration Desk.`,
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to submit dispute.',
      });
    } finally {
      setSubmittingDispute(false);
    }
  };

  const handleVerifyBpi = async (targetTier: 'silver' | 'gold') => {
    if (!buyer) return;
    setBpiBusy(targetTier);
    setBpiMessage(null);
    try {
      const payload =
        targetTier === 'silver'
          ? {
              targetTier: 'silver' as const,
              proofSource: 'refundable_card_preauth',
            }
          : {
              targetTier: 'gold' as const,
              budgetBandMin: Number(goldBandMin),
              budgetBandMax: Number(goldBandMax),
              proofSource: 'blind_bank_band_attestation',
            };
      const res = await api.verifyBuyerBpi(buyer.blindBuyerId, payload);
      setBuyer(res.buyer);
      setShowGoldDrawer(false);
      setBpiMessage(
        targetTier === 'silver'
          ? `Silver Verified active — ${res.buyer.holdAmountDisplay ?? 'refundable hold'} pre-authorized. Pro advisors unlocked.`
          : `Gold Priority attested (${res.buyer.financialBadge ?? 'Band Verified'}). Top 5% Elite advisors unlocked with zero bank statements shared.`,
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
        market: activeMarket,
      });
      setConciergeResult(res);
      const p = res.parsedBrief;
      if (p.district) setDraftDistrict(p.district);
      if (p.unitType) setDraftUnitType(p.unitType);
      if (p.budgetMin !== null && p.budgetMin !== undefined)
        setDraftBudgetMin(p.budgetMin);
      if (p.budgetMax !== null && p.budgetMax !== undefined)
        setDraftBudgetMax(p.budgetMax);
      if (p.downPayment !== null && p.downPayment !== undefined)
        setDraftDownPayment(p.downPayment);
      if (p.paymentMode) setDraftPaymentMode(p.paymentMode);
      if (p.timelineDays !== null && p.timelineDays !== undefined)
        setDraftTimelineDays(p.timelineDays);
      setDraftNotes(p.notes || conciergeInput.trim());
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text:
          err instanceof Error ? err.message : 'AI Concierge analysis failed',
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
        transactionType: draftTransactionType,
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
        text: `Private brief ${res.brief.id} matched with ${res.matchedBrokers.length} verified advisors. Your phone number was never shared.`,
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
    const existing = sessions.find(
      (s) => s.briefId === briefId && s.brokerId === brokerId,
    );
    if (existing) {
      setSelectedSessionId(existing.id);
      setStage('private-line');
      return;
    }
    setOpeningSessionBrokerId(brokerId);
    try {
      const res = await api.createSession({ briefId, brokerId });
      await loadBuyerWorkspace(activeBuyerId);
      setSelectedSessionId(res.session.id);
      setStage('private-line');
      setActionBanner({
        tone: 'ok',
        text: `Private channel allocated on proxy line ${res.session.proxyDid}.`,
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to open private channel',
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
          text: `Privacy Shield scrubbed contact info before reveal: ${res.message.redactionReason ?? 'Direct contact blocked'}.`,
        });
      }
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Message failed to send',
      });
    } finally {
      setSendingChat(false);
    }
  };

  const handlePlaceMaskedCall = async () => {
    if (!activeSession) return;
    setCalling(true);
    try {
      const res = await api.placeMaskedCall(activeSession.id, {
        callerRole: 'buyer',
      });
      setCallSheet({
        open: true,
        connected: true,
        title: activeSession.brokerName,
        subtitle: activeSession.agencyName,
        proxyDid: res.proxyDid,
        whisper: res.whisper,
        latencyMs: res.latencyMs,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setCallSheet({
          open: true,
          connected: false,
          title: activeSession.brokerName,
          subtitle: activeSession.agencyName,
          proxyDid: activeSession.proxyDid,
          errorCode: err.code ?? (err.status === 410 ? 'BRIDGE_BURNED' : undefined),
          errorMessage: err.message,
        });
      } else {
        setCallSheet({
          open: true,
          connected: false,
          title: activeSession.brokerName,
          subtitle: activeSession.agencyName,
          proxyDid: activeSession.proxyDid,
          errorMessage:
            err instanceof Error ? err.message : 'Masked call failed',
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
      const res = await api.burnSession(activeSession.id, {
        reason: burnReason,
      });
      setActiveSession(res.session);
      setCallSheet(null);
      await loadBuyerWorkspace(activeBuyerId);
      setActionBanner({
        tone: 'warn',
        text: `Bridge severed in ${res.burnLatencyMs.toFixed(1)} ms. Proxy route ${res.session.proxyDid} permanently destroyed.`,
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
        text: `QR Viewing Pass ${res.viewing.qrToken} issued for ${res.viewing.projectName}.`,
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text:
          err instanceof Error ? err.message : 'Failed to schedule viewing',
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
            ? 'QR arrival verified. Both parties checked in and your refundable Silver hold has been released.'
            : 'QR arrival verified with honest pricing confirmed. Silver hold releases once the advisor also checks in.'
          : res.brokerAutoSuspended
            ? 'Bait-price mismatch recorded. Advisor reached 3/3 strikes and was automatically suspended.'
            : 'Bait-price mismatch recorded. Advisor accuracy score has been penalized.',
      });
      onDataMutated?.();
    } catch (err) {
      setActionBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'QR check-in failed',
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
      setIssuedCertificate({
        ...res.certificate,
        sessionId: res.certificate.sessionId ?? res.session.id,
      });
      setShowRevealModal(false);
      await loadBuyerWorkspace(activeBuyerId);
      setActionBanner({
        tone: 'ok',
        text: `Smart Reveal complete. Master Client Protection Deed ${res.session.clientProtectionCertId ?? res.certificate.certId ?? res.certificate.id} issued.`,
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
        comment:
          reviewComment.trim() ||
          'Transparent pricing and respectful masked communication.',
      });
      setSessionReview(res.review);
      setReviewComment('');
      setActionBanner({
        tone: 'ok',
        text: res.review.revealed
          ? 'Double-blind review mutually unlocked. Both ratings are now visible.'
          : 'Your review is sealed in the review vault until the advisor submits theirs.',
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

  // Strictly scope issuedCertificate to the currently active session
  const sessionCertificate =
    issuedCertificate &&
    activeSession &&
    issuedCertificate.sessionId === activeSession.id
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
    return [
      'Free Legal Contract Audit',
      'Developer Handover Snagging Credit',
    ];
  }, [sessionCertificate]);

  const silverHoldLabel =
    activeMarket === 'cairo'
      ? 'EGP 10,000'
      : activeMarket === 'riyadh'
        ? 'SAR 2,500'
        : 'AED 2,500';
  const propertyHeroImage =
    activeMarket === 'cairo'
      ? '/images/cairo-villa.jpg'
      : '/images/dubai-penthouse.jpg';

  const platformFeeDisplay =
    sessionCertificate?.veilPlatformFeeAmount ??
    sessionCertificate?.platformNetCommission ??
    sessionCertificate?.platformShare;

  const brokerPayoutDisplay =
    sessionCertificate?.brokerPayoutAmount ?? sessionCertificate?.brokerShare;

  const grossCommissionDisplay =
    sessionCertificate?.developerCommissionAmount ??
    sessionCertificate?.grossCommission;

  return (
    <div className="space-y-8 pb-8">
      {/* Floating Apple Glass Notification Toast */}
      <AnimatePresence>
        {actionBanner && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.25, ease: EASE_IOS }}
            className={`ios-glass flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm ${
              actionBanner.tone === 'ok'
                ? 'ring-1 ring-[#0E8A5F]/25'
                : actionBanner.tone === 'warn'
                  ? 'ring-1 ring-[#B68938]/30'
                  : 'ring-1 ring-[#D92D20]/25'
            }`}
          >
            <div className="flex items-center gap-3">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                  actionBanner.tone === 'ok'
                    ? 'bg-[#0E8A5F]/12 text-[#0E8A5F]'
                    : actionBanner.tone === 'warn'
                      ? 'bg-[#B68938]/14 text-[#8A631D]'
                      : 'bg-[#D92D20]/12 text-[#D92D20]'
                }`}
              >
                {actionBanner.tone === 'ok' ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : actionBanner.tone === 'warn' ? (
                  <ShieldAlert className="h-4 w-4" />
                ) : (
                  <AlertTriangle className="h-4 w-4" />
                )}
              </span>
              <span className="leading-snug text-[#141517]">
                {actionBanner.text}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActionBanner(null)}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#686C74] transition-colors hover:bg-black/[0.05] hover:text-[#141517]"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* TOP SPLIT LUXURY HERO */}
      <section className="grid grid-cols-1 items-center gap-7 lg:grid-cols-12 lg:gap-10">
        {/* Left Editorial Column */}
        <div className="space-y-5 lg:col-span-7">
          <div>
            <h1 className="font-editorial text-3xl font-medium leading-[1.12] tracking-tight text-[#141517] sm:text-4xl lg:text-[42px]">
              Find your home, without ever sharing your number.
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#686C74] sm:text-[15px]">
              Brief vetted advisors in {activeMarket === 'cairo' ? 'Cairo' : 'Dubai'}{' '}
              anonymously, compare AI-audited offers, and speak on a disposable
              switchboard line you can sever in milliseconds.
            </p>
          </div>

          {/* Authenticated Private Pass Status Strip (Strictly Single-User Isolated + Phase 2 Controls) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="ios-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#141517]">
                <Lock className="h-3.5 w-3.5 text-[#0E8A5F]" />
                <span className="tabular-nums">{activeBuyerId}</span>
                <span className="text-[#686C74]">•</span>
                <span className="text-[#0B6E4B]">
                  {activeMarket === 'cairo' ? 'Cairo Sanctuary' : 'Dubai Sanctuary'}
                </span>
              </div>

              {buyer && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset ${
                    buyer.authMode === 'ghost_key'
                      ? 'bg-[#0E8A5F]/10 text-[#0B6E4B] ring-[#0E8A5F]/22'
                      : 'bg-white/85 text-[#4E525A] ring-black/[0.06]'
                  }`}
                >
                  {buyer.authMode === 'ghost_key' ? (
                    <>
                      <PhoneOff className="h-3.5 w-3.5 text-[#0E8A5F]" />
                      Zero-Phone Ghost Pass
                    </>
                  ) : (
                    <>
                      <Phone className="h-3.5 w-3.5 text-[#686C74]" />
                      Vault-Sealed Phone
                    </>
                  )}
                </span>
              )}

              {buyer && (
                <button
                  type="button"
                  disabled={togglingPause}
                  onClick={() => void handleTogglePauseHunt()}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition-all ${
                    buyer.pausedHunt
                      ? 'bg-[#FEF2F2] text-[#B42318] ring-[#D92D20]/25 hover:bg-[#FEE4E2]'
                      : 'bg-white/85 text-[#4E525A] ring-black/[0.06] hover:bg-white hover:text-[#141517]'
                  }`}
                >
                  {buyer.pausedHunt ? (
                    <>
                      <PlayCircle className="h-3.5 w-3.5" />
                      Hunt Paused — Resume
                    </>
                  ) : (
                    <>
                      <PauseCircle className="h-3.5 w-3.5" />
                      Pause Hunt
                    </>
                  )}
                </button>
              )}

              {buyer && (
                <button
                  type="button"
                  onClick={() => setShowReferralDrawer((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/85 px-3 py-1.5 text-xs font-semibold text-[#8A631D] ring-1 ring-inset ring-[#B68938]/25 transition-colors hover:bg-[#FFFBEB]"
                >
                  <Gift className="h-3.5 w-3.5 text-[#B68938]" />
                  <span>Invite &amp; Earn</span>
                </button>
              )}

              {buyer?.authMode === 'ghost_key' && (
                <button
                  type="button"
                  onClick={() => setShowLinkPhoneDrawer((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#F4F2ED] px-3 py-1.5 text-xs font-medium text-[#575B63] ring-1 ring-inset ring-black/[0.06] hover:bg-white hover:text-[#141517]"
                >
                  <Phone className="h-3 w-3" />
                  <span>Link Phone (Optional)</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void loadBuyerWorkspace(activeBuyerId)}
                disabled={loadingWorkspace}
                aria-label="Refresh private pass"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/80 text-[#686C74] shadow-ios-sm ring-1 ring-black/[0.05] transition-colors hover:text-[#141517]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingWorkspace ? 'animate-spin' : ''}`}
                />
              </button>
            </div>

            {buyer && (
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#686C74]">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="h-3.5 w-3.5" />
                  Quiet Hours {buyer.quietHours.start}–{buyer.quietHours.end}
                </span>
                {buyer.referralBonusCredit && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FFFBEB] px-2.5 py-0.5 font-semibold text-[#8A631D] ring-1 ring-[#B68938]/20">
                    <Gift className="h-3 w-3" />
                    {buyer.referralBonusCredit}
                  </span>
                )}
              </div>
            )}

            {/* Optional Phone Linking Drawer for Zero-Phone Buyers */}
            <AnimatePresence>
              {showLinkPhoneDrawer && buyer?.authMode === 'ghost_key' && (
                <motion.form
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  onSubmit={handleLinkOptionalPhone}
                  className="overflow-hidden"
                >
                  <div className="ios-card flex flex-wrap items-end gap-3 rounded-[22px] p-4">
                    <div className="min-w-[200px] flex-1">
                      <label className="block text-xs font-medium text-[#4E525A]">
                        Optional Mobile (Only if you want Carrier PSTN calls — sealed in Vault)
                      </label>
                      <input
                        type="tel"
                        required
                        value={optionalPhoneInput}
                        onChange={(e) => setOptionalPhoneInput(e.target.value)}
                        placeholder={
                          activeMarket === 'cairo' ? '+20 100 555 0199' : '+971 50 555 0199'
                        }
                        className="ios-inset mt-1.5 w-full rounded-xl px-3.5 py-2 text-sm tabular-nums text-[#141517]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={linkingPhone}
                      className="rounded-full bg-[#141517] px-4 py-2 text-xs font-semibold text-white shadow-ios-sm hover:bg-[#23252A] disabled:opacity-50"
                    >
                      {linkingPhone ? 'Encrypting…' : 'Seal in Vault'}
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Zero-PII Viral Referral Drawer */}
            <AnimatePresence>
              {showReferralDrawer && buyer && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="ios-card space-y-3 rounded-[22px] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#141517]">
                          Anonymous Invite Code — Zero Names Exposed
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#686C74]">
                          {referralInfo?.rewardSummary ??
                            '+10 Trust Boost & Extra Handover Snagging Credit for both passes'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const code = referralInfo?.referralCode ?? buyer.referralCode ?? '';
                          if (!code) return;
                          try {
                            await navigator.clipboard.writeText(code);
                            setCopiedRefCode(true);
                            setTimeout(() => setCopiedRefCode(false), 1800);
                          } catch {
                            // no-op
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#141517] px-3.5 py-1.5 font-mono text-xs font-semibold text-white"
                      >
                        {copiedRefCode ? (
                          <Check className="h-3.5 w-3.5 text-[#34D399]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{referralInfo?.referralCode ?? buyer.referralCode}</span>
                      </button>
                    </div>

                    {!buyer.referredByCode && (
                      <form onSubmit={handleRedeemReferral} className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={redeemCodeInput}
                          onChange={(e) => setRedeemCodeInput(e.target.value.toUpperCase())}
                          placeholder="Have a friend's code? (e.g. IZN-4821)"
                          className="ios-inset flex-1 rounded-xl px-3 py-2 text-xs font-mono text-[#141517]"
                        />
                        <button
                          type="submit"
                          disabled={redeemingReferral || !redeemCodeInput.trim()}
                          className="rounded-full bg-[#0E8A5F] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          {redeemingReferral ? 'Applying…' : 'Activate Bonus'}
                        </button>
                      </form>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Clean 1-Tap Blind Proof-of-Intent Upgrade Strip */}
          {buyer && (
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={bpiBusy !== null}
                  onClick={() => void handleVerifyBpi('silver')}
                  className={`inline-flex items-center gap-2.5 rounded-2xl px-4 py-2.5 text-left transition-all active:scale-[0.98] disabled:opacity-50 ${
                    buyer.intentTier === 'silver' || buyer.intentTier === 'gold'
                      ? 'bg-[#0E8A5F]/[0.09] text-[#0B6E4B] ring-1 ring-[#0E8A5F]/20'
                      : 'ios-card text-[#141517] hover:bg-white'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                      buyer.intentTier === 'silver' ||
                      buyer.intentTier === 'gold'
                        ? 'bg-[#0E8A5F] text-white'
                        : 'bg-[#0E8A5F]/10 text-[#0E8A5F]'
                    }`}
                  >
                    {buyer.intentTier === 'silver' ||
                    buyer.intentTier === 'gold' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <div className="leading-tight">
                    <div className="text-xs font-semibold">
                      {bpiBusy === 'silver'
                        ? 'Pre-authorizing...'
                        : buyer.intentTier === 'silver'
                          ? 'Silver Hold Active'
                          : 'Silver Hold'}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#686C74] tabular-nums">
                      {silverHoldLabel} refundable hold
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={bpiBusy !== null}
                  onClick={() => setShowGoldDrawer((v) => !v)}
                  className={`inline-flex items-center gap-2.5 rounded-2xl px-4 py-2.5 text-left transition-all active:scale-[0.98] disabled:opacity-50 ${
                    buyer.intentTier === 'gold'
                      ? 'bg-[#B68938]/[0.12] text-[#8A631D] ring-1 ring-[#B68938]/28'
                      : 'ios-card text-[#141517] hover:bg-white'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                      buyer.intentTier === 'gold'
                        ? 'bg-[#B68938] text-white'
                        : 'bg-[#B68938]/12 text-[#B68938]'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                  </span>
                  <div className="leading-tight">
                    <div className="text-xs font-semibold">
                      {buyer.intentTier === 'gold'
                        ? 'Gold Band Verified'
                        : 'Gold Financial Band'}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#686C74]">
                      {buyer.financialBadge
                        ? buyer.financialBadge
                        : 'Unlock Top 5% Elite advisors'}
                    </div>
                  </div>
                  <ChevronDown
                    className={`ml-1 h-3.5 w-3.5 text-[#686C74] transition-transform ${
                      showGoldDrawer ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {/* Phase 3: 1-Tap Blind Mortgage Pre-Qualification -> Auto-Gold */}
                <button
                  type="button"
                  onClick={() => {
                    setShowMortgageDrawer((v) => !v);
                    setShowGoldDrawer(false);
                  }}
                  className="ios-card inline-flex items-center gap-2.5 rounded-2xl px-4 py-2.5 text-left text-[#141517] transition-all hover:bg-white active:scale-[0.98]"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#141517] text-[#34D399]">
                    <Landmark className="h-3.5 w-3.5" />
                  </span>
                  <div className="leading-tight">
                    <div className="text-xs font-semibold">Blind Mortgage</div>
                    <div className="mt-0.5 text-[11px] text-[#686C74]">
                      Zero-PII Pre-Qual → Gold
                    </div>
                  </div>
                </button>
              </div>

              {/* Phase 3 Blind Mortgage Underwriting Drawer */}
              <AnimatePresence>
                {showMortgageDrawer && (
                  <motion.div
                    initial={{ opacity: 0, height: 0, y: -6 }}
                    animate={{ opacity: 1, height: 'auto', y: 0 }}
                    exit={{ opacity: 0, height: 0, y: -6 }}
                    transition={{ duration: 0.25, ease: EASE_IOS }}
                    className="overflow-hidden"
                  >
                    <div className="ios-card space-y-4 rounded-[22px] p-4 sm:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-[#141517]">
                            Zero-PII Blind Mortgage Pre-Qualification ({currency})
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#686C74]">
                            Compare anonymous bank terms with zero bank statements or phone sharing.
                            Accepting upgrades your pass directly to Gold Priority.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowMortgageDrawer(false)}
                          className="rounded-full p-1 text-[#686C74] hover:bg-black/5"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <form
                        onSubmit={handleQuoteMortgage}
                        className="grid grid-cols-2 gap-3 sm:grid-cols-5"
                      >
                        <div>
                          <label className="block text-[11px] font-medium text-[#686C74]">
                            Monthly Income
                          </label>
                          <input
                            type="number"
                            min={1000}
                            value={mtgIncome}
                            onChange={(e) => setMtgIncome(Number(e.target.value))}
                            className="ios-inset mt-1 w-full rounded-xl px-3 py-2 text-xs tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#686C74]">
                            Monthly Debt
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={mtgDebt}
                            onChange={(e) => setMtgDebt(Number(e.target.value))}
                            className="ios-inset mt-1 w-full rounded-xl px-3 py-2 text-xs tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#686C74]">
                            Down Payment
                          </label>
                          <input
                            type="number"
                            min={10000}
                            value={mtgDownPayment}
                            onChange={(e) => setMtgDownPayment(Number(e.target.value))}
                            className="ios-inset mt-1 w-full rounded-xl px-3 py-2 text-xs tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#686C74]">
                            Tenor / Profile
                          </label>
                          <select
                            value={mtgEmployment}
                            onChange={(e) =>
                              setMtgEmployment(
                                e.target.value as 'salaried' | 'business_owner' | 'expat_investor',
                              )
                            }
                            className="ios-inset mt-1 w-full rounded-xl px-2.5 py-2 text-xs"
                          >
                            <option value="salaried">Salaried ({mtgTenorYears}y)</option>
                            <option value="business_owner">Business Owner</option>
                            <option value="expat_investor">Expat Investor</option>
                          </select>
                        </div>
                        <div className="col-span-2 flex items-end sm:col-span-1">
                          <button
                            type="submit"
                            disabled={quotingMortgage}
                            className="w-full rounded-full bg-[#141517] px-4 py-2 text-xs font-semibold text-white hover:bg-[#23252A] disabled:opacity-50"
                          >
                            {quotingMortgage ? 'Evaluating…' : 'Get Bank Quotes'}
                          </button>
                        </div>
                      </form>

                      <div className="flex items-center gap-2 text-[11px] text-[#686C74]">
                        <span>Tenor:</span>
                        {[10, 15, 20].map((yrs) => (
                          <button
                            key={yrs}
                            type="button"
                            onClick={() => setMtgTenorYears(yrs)}
                            className={`rounded-full px-2.5 py-0.5 font-semibold ${
                              mtgTenorYears === yrs
                                ? 'bg-[#141517] text-white'
                                : 'bg-[#F4F2ED] text-[#4E525A]'
                            }`}
                          >
                            {yrs} yrs
                          </button>
                        ))}
                      </div>

                      {mortgageQuotes.length > 0 && (
                        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                          {mortgageQuotes.map((q) => (
                            <div
                              key={q.bankCode}
                              className="flex flex-col justify-between rounded-2xl bg-[#FAF9F6] p-3.5 ring-1 ring-black/[0.06]"
                            >
                              <div>
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-xs font-semibold text-[#141517]">
                                    {q.bankName}
                                  </span>
                                  {q.shariaCompliant && (
                                    <span className="rounded-full bg-[#0E8A5F]/10 px-2 py-0.5 text-[10px] font-semibold text-[#0B6E4B]">
                                      Islamic
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1.5 text-lg font-semibold tabular-nums text-[#141517]">
                                  {formatMoney(q.maxPropertyBudget, q.currency)}
                                </div>
                                <div className="text-[11px] text-[#686C74] tabular-nums">
                                  {q.rateAprPct}% APR · {q.ltvPct}% LTV ·{' '}
                                  {formatMoney(q.monthlyPayment, q.currency)}/mo
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={acceptingBankCode !== null}
                                onClick={() => void handleAcceptMortgage(q.bankCode)}
                                className="mt-3 w-full rounded-full bg-[#0E8A5F] py-1.5 text-[11px] font-semibold text-white hover:bg-[#0B734F] disabled:opacity-50"
                              >
                                {acceptingBankCode === q.bankCode
                                  ? 'Activating…'
                                  : 'Accept & Unlock Gold'}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {showGoldDrawer && (
                  <motion.div
                    initial={{ opacity: 0, height: 0, y: -6 }}
                    animate={{ opacity: 1, height: 'auto', y: 0 }}
                    exit={{ opacity: 0, height: 0, y: -6 }}
                    transition={{ duration: 0.25, ease: EASE_IOS }}
                    className="overflow-hidden"
                  >
                    <div className="ios-card flex flex-wrap items-end gap-3 rounded-[22px] p-4">
                      <div className="min-w-[130px] flex-1">
                        <label
                          htmlFor="gold-min"
                          className="block text-[11px] font-medium text-[#686C74]"
                        >
                          Band Min ({currency})
                        </label>
                        <input
                          id="gold-min"
                          type="number"
                          value={goldBandMin}
                          onChange={(e) =>
                            setGoldBandMin(Number(e.target.value))
                          }
                          className="ios-inset mt-1 w-full rounded-xl px-3 py-2 text-sm font-medium tabular-nums text-[#141517] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B68938]/35"
                        />
                      </div>
                      <div className="min-w-[130px] flex-1">
                        <label
                          htmlFor="gold-max"
                          className="block text-[11px] font-medium text-[#686C74]"
                        >
                          Band Max ({currency})
                        </label>
                        <input
                          id="gold-max"
                          type="number"
                          value={goldBandMax}
                          onChange={(e) =>
                            setGoldBandMax(Number(e.target.value))
                          }
                          className="ios-inset mt-1 w-full rounded-xl px-3 py-2 text-sm font-medium tabular-nums text-[#141517] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B68938]/35"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={bpiBusy !== null}
                        onClick={() => void handleVerifyBpi('gold')}
                        className="rounded-full bg-gradient-to-b from-[#C79A45] to-[#A67929] px-5 py-2.5 text-xs font-semibold text-white shadow-ios-sm transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-50"
                      >
                        {bpiBusy === 'gold'
                          ? 'Attesting...'
                          : buyer.intentTier === 'gold'
                            ? 'Update Band'
                            : 'Attest Band'}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {bpiMessage && (
                <p className="text-xs font-medium text-[#0B6E4B]">
                  {bpiMessage}
                </p>
              )}
            </div>
          )}

          {workspaceError && (
            <div className="rounded-2xl bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] ring-1 ring-[#D92D20]/20">
              {workspaceError}
            </div>
          )}
        </div>

        {/* Right Sculpted 3D Privacy Pass Card */}
        <div className="lg:col-span-5">
          {buyer ? (
            <div className="space-y-2.5">
              <PrivacyPassCard key={buyer.blindBuyerId} buyer={buyer} />
              <p className="text-center text-[11px] text-[#686C74]">
                Move cursor to tilt or tap card to inspect Vault Shield &amp;
                Quiet Hours
              </p>
            </div>
          ) : (
            <div className="ios-card flex h-[228px] items-center justify-center rounded-[26px] text-sm text-[#686C74]">
              {loadingWorkspace
                ? 'Loading Privacy Pass...'
                : 'Privacy Pass unavailable'}
            </div>
          )}
        </div>
      </section>

      {/* FLOATING iOS STEP SWITCHER (4 Calm, Focused Views) */}
      <div className="flex justify-center">
        <nav
          aria-label="Buyer workspace stages"
          className="ios-glass inline-flex max-w-full flex-wrap items-center justify-center gap-1 rounded-full p-1.5"
        >
          {STAGE_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = stage === item.key;
            const badgeCount =
              item.key === 'offers' && proposals.length > 0
                ? proposals.length
                : item.key === 'private-line' && sessions.length > 0
                  ? sessions.length
                  : item.key === 'viewing-deed' && viewings.length > 0
                    ? viewings.length
                    : null;

            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setStage(item.key)}
                className={`relative inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-colors sm:px-5 sm:text-[13px] ${
                  active
                    ? 'text-[#141517]'
                    : 'text-[#686C74] hover:text-[#141517]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="buyerStagePill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full bg-white shadow-ios-sm"
                  />
                )}
                <Icon
                  className={`relative z-10 h-3.5 w-3.5 ${
                    active ? 'text-[#0E8A5F]' : ''
                  }`}
                />
                <span className="relative z-10">{item.label}</span>
                {badgeCount !== null && (
                  <span
                    className={`relative z-10 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums leading-none ${
                      active
                        ? 'bg-[#141517] text-white'
                        : 'bg-black/[0.06] text-[#575B63]'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* FOCUSED ACTIVE WORKSPACE STAGE */}
      <AnimatePresence mode="wait">
        {/* ============================================================
            STAGE 1: CLAUDE-STYLE CONCIERGE
           ============================================================ */}
        {stage === 'concierge' && (
          <motion.section
            key="stage-concierge"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.28, ease: EASE_IOS }}
            className="mx-auto max-w-3xl space-y-6"
          >
            <div className="text-center">
              <div className="mb-3 inline-flex rounded-full bg-[#141517]/[0.05] p-1 text-xs">
                {(
                  [
                    { key: 'buy', label: 'Buy Residence' },
                    { key: 'rent', label: 'Luxury Rent' },
                    { key: 'commercial', label: 'Commercial Office' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setDraftTransactionType(t.key)}
                    className={`rounded-full px-3.5 py-1 font-semibold transition-all ${
                      draftTransactionType === t.key
                        ? 'bg-white text-[#141517] shadow-ios-sm'
                        : 'text-[#686C74] hover:text-[#141517]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <h2 className="font-editorial text-2xl font-medium tracking-tight text-[#141517] sm:text-3xl">
                Describe the property you are searching for
              </h2>
              <p className="mt-1.5 text-sm text-[#686C74]">
                Write naturally in English or Arabic. We structure your
                requirements privately and invite top verified advisors to
                compete.
              </p>
            </div>

            {/* Claude-Style Centered Conversational Composer */}
            <div className="ios-card rounded-[28px] p-4 sm:p-5">
              <label htmlFor="concierge-prompt" className="sr-only">
                Describe your property brief in English or Arabic
              </label>
              <textarea
                id="concierge-prompt"
                rows={4}
                dir="auto"
                value={conciergeInput}
                onChange={(e) => setConciergeInput(e.target.value)}
                placeholder="Describe neighborhood, bedrooms, budget, down payment, and timeline in English or Arabic..."
                className={`w-full resize-none rounded-2xl bg-transparent p-2.5 text-[15px] leading-relaxed text-[#141517] placeholder:text-[#8E939C] focus:outline-none ${
                  containsArabic(conciergeInput) ? 'font-arabic text-base' : ''
                }`}
              />

              <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] pt-3.5">
                <span className="text-xs text-[#686C74]">
                  Egyptian Arabic, Gulf Arabic, and English supported
                </span>
                <button
                  type="button"
                  disabled={parsingConcierge || !conciergeInput.trim()}
                  onClick={() => void handleParseConcierge()}
                  className="inline-flex items-center gap-2 rounded-full bg-[#141517] px-5 py-2.5 text-xs font-semibold text-white shadow-ios-sm transition-all hover:bg-[#25272D] active:scale-[0.98] disabled:opacity-45"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#34D399]" />
                  {parsingConcierge
                    ? 'Analyzing Brief...'
                    : 'Analyze with Concierge'}
                </button>
              </div>
            </div>

            {/* Bilingual Quick-Tap Chips */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              {CONCIERGE_PRESETS[activeMarket].map((preset) => {
                const isSelected = conciergeInput.trim() === preset.text.trim();
                return (
                  <button
                    key={preset.label}
                    type="button"
                    dir={preset.lang === 'AR' ? 'rtl' : 'ltr'}
                    onClick={() => setConciergeInput(preset.text)}
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs transition-all ${
                      preset.lang === 'AR' ? 'font-arabic' : ''
                    } ${
                      isSelected
                        ? 'bg-[#141517] text-white shadow-ios-sm'
                        : 'bg-white/85 text-[#464A52] shadow-ios-sm ring-1 ring-black/[0.05] hover:bg-white hover:text-[#141517]'
                    }`}
                  >
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                        isSelected
                          ? 'bg-white/15 text-[#6EE7B7]'
                          : 'bg-[#0E8A5F]/10 text-[#0B6E4B]'
                      }`}
                    >
                      {preset.lang}
                    </span>
                    <span className="max-w-[280px] truncate sm:max-w-md">
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Smooth Reveal of Parsed Brief + Animated Circular Clarity Ring */}
            <AnimatePresence>
              {conciergeResult && (
                <motion.div
                  initial={{ opacity: 0, y: 14, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.36, ease: EASE_IOS }}
                  className="ios-card space-y-6 rounded-[28px] p-6"
                >
                  {/* Clarity Ring + Advice */}
                  <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
                    <ClarityRing score={conciergeResult.clarityScore} />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-[#141517]">
                          Structured Private Brief Ready
                        </h3>
                        <span className="rounded-full bg-[#B68938]/12 px-2.5 py-0.5 text-xs font-semibold capitalize text-[#8A631D]">
                          Suggested: {conciergeResult.suggestedTier}
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed text-[#575B63]">
                        {conciergeResult.advice}
                      </p>
                      {conciergeResult.missingFields.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="text-xs text-[#686C74]">
                            Optional details to sharpen quotes:
                          </span>
                          {conciergeResult.missingFields.map((field) => (
                            <span
                              key={field}
                              className="rounded-full bg-[#B68938]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#8A631D]"
                            >
                              {field}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Editable Structured Fields */}
                  <form
                    onSubmit={handlePublishBrief}
                    className="space-y-5 border-t border-black/[0.06] pt-5"
                  >
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="draft-district"
                          className="block text-xs font-medium text-[#575B63]"
                        >
                          District
                        </label>
                        <input
                          id="draft-district"
                          required
                          value={draftDistrict}
                          onChange={(e) => setDraftDistrict(e.target.value)}
                          className="ios-inset mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-sm text-[#141517] transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0E8A5F]/30"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="draft-unit"
                          className="block text-xs font-medium text-[#575B63]"
                        >
                          Property Type
                        </label>
                        <input
                          id="draft-unit"
                          required
                          value={draftUnitType}
                          onChange={(e) => setDraftUnitType(e.target.value)}
                          className="ios-inset mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-sm text-[#141517] transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0E8A5F]/30"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="draft-min"
                          className="block text-xs font-medium text-[#575B63]"
                        >
                          Budget Min ({currency})
                        </label>
                        <input
                          id="draft-min"
                          type="number"
                          required
                          value={draftBudgetMin}
                          onChange={(e) =>
                            setDraftBudgetMin(Number(e.target.value))
                          }
                          className="ios-inset mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-sm font-medium tabular-nums text-[#141517] transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0E8A5F]/30"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="draft-max"
                          className="block text-xs font-medium text-[#575B63]"
                        >
                          Budget Max ({currency})
                        </label>
                        <input
                          id="draft-max"
                          type="number"
                          required
                          value={draftBudgetMax}
                          onChange={(e) =>
                            setDraftBudgetMax(Number(e.target.value))
                          }
                          className="ios-inset mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-sm font-medium tabular-nums text-[#141517] transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0E8A5F]/30"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="draft-dp"
                          className="block text-xs font-medium text-[#575B63]"
                        >
                          Down Payment ({currency})
                        </label>
                        <input
                          id="draft-dp"
                          type="number"
                          required
                          value={draftDownPayment}
                          onChange={(e) =>
                            setDraftDownPayment(Number(e.target.value))
                          }
                          className="ios-inset mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-sm font-medium tabular-nums text-[#141517] transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0E8A5F]/30"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="draft-paymode"
                            className="block text-xs font-medium text-[#575B63]"
                          >
                            Payment
                          </label>
                          <select
                            id="draft-paymode"
                            value={draftPaymentMode}
                            onChange={(e) =>
                              setDraftPaymentMode(e.target.value as PaymentMode)
                            }
                            className="ios-inset mt-1.5 w-full rounded-2xl px-3 py-2.5 text-sm text-[#141517] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0E8A5F]/30"
                          >
                            <option value="installments">Installments</option>
                            <option value="cash">Cash</option>
                            <option value="mortgage">Mortgage</option>
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="draft-timeline"
                            className="block text-xs font-medium text-[#575B63]"
                          >
                            Timeline (Days)
                          </label>
                          <input
                            id="draft-timeline"
                            type="number"
                            min={7}
                            value={draftTimelineDays}
                            onChange={(e) =>
                              setDraftTimelineDays(Number(e.target.value))
                            }
                            className="ios-inset mt-1.5 w-full rounded-2xl px-3 py-2.5 text-sm font-medium tabular-nums text-[#141517] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0E8A5F]/30"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#686C74]">
                        <Lock className="h-3.5 w-3.5 text-[#0E8A5F]" />
                        Published anonymously as{' '}
                        <strong className="font-semibold tabular-nums text-[#141517]">
                          {buyer?.blindBuyerId ?? activeBuyerId}
                        </strong>
                      </span>
                      <button
                        type="submit"
                        disabled={publishingBrief || !buyer}
                        className="inline-flex items-center gap-2 rounded-full bg-[#141517] px-6 py-3 text-sm font-semibold text-white shadow-ios-md transition-all hover:bg-[#23252A] active:scale-[0.98] disabled:opacity-50"
                      >
                        <ShieldCheck className="h-4 w-4 text-[#34D399]" />
                        {publishingBrief
                          ? 'Matching Advisors...'
                          : 'Match Top 3 Advisors Privately'}
                      </button>
                    </div>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Matched Top 3 Advisors Confirmation */}
            <AnimatePresence>
              {publishedMatch && (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.32, ease: EASE_IOS }}
                  className="ios-card rounded-[28px] p-6 ring-1 ring-[#0E8A5F]/20"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-[#141517]">
                        Matched with Top {publishedMatch.matchedBrokers.length}{' '}
                        Verified Advisors
                      </h3>
                      <p className="mt-0.5 text-xs text-[#686C74]">
                        Brief {publishedMatch.brief.id} shared with zero phone
                        number or legal identity disclosed.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedBriefId(publishedMatch.brief.id);
                        setStage('offers');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#0E8A5F] px-4 py-2 text-xs font-semibold text-white shadow-ios-sm transition-all hover:bg-[#0B744F]"
                    >
                      View Offers Room
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {publishedMatch.matchedBrokers.map((b) => (
                      <div
                        key={b.id}
                        className="ios-inset rounded-2xl p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-[#141517]">
                            {b.name}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-xs text-[#686C74]">
                          {b.agencyName}
                        </div>
                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <BrokerTierBadge tier={b.tier} />
                          <span className="text-xs font-semibold tabular-nums text-[#0B6E4B]">
                            {b.meritScore}/100
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Quiet Active Briefs Quick Jump */}
            {briefs.length > 0 && (
              <div className="space-y-2.5 pt-2">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-xs font-semibold text-[#686C74]">
                    Your Active Private Briefs
                  </h3>
                  <span className="text-xs tabular-nums text-[#686C74]">
                    {briefs.length} active
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {briefs.map((brief) => (
                    <button
                      key={brief.id}
                      type="button"
                      onClick={() => {
                        setSelectedBriefId(brief.id);
                        setStage('offers');
                      }}
                      className="ios-card group flex items-center justify-between gap-3 rounded-2xl p-4 text-left transition-all hover:-translate-y-0.5 hover:bg-white"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-[#141517]">
                          {brief.unitType} in {brief.district}
                        </div>
                        <div className="mt-1 text-xs tabular-nums text-[#686C74]">
                          {formatMoney(brief.budgetMin, brief.currency)} –{' '}
                          {formatMoney(brief.budgetMax, brief.currency)}
                        </div>
                      </div>
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#141517]/[0.05] text-[#141517] transition-colors group-hover:bg-[#141517] group-hover:text-white">
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </motion.section>
        )}

        {/* ============================================================
            STAGE 2: EDITORIAL OFFERS GALLERY
           ============================================================ */}
        {stage === 'offers' && (
          <motion.section
            key="stage-offers"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.28, ease: EASE_IOS }}
            className="space-y-6"
          >
            {/* Header & Brief Selector */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-editorial text-2xl font-medium tracking-tight text-[#141517] sm:text-3xl">
                  Curated &amp; AI-Audited Offers
                </h2>
                <p className="mt-1 text-sm text-[#686C74]">
                  Normalized for maintenance fees and benchmarked against live
                  district median price per sqm.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {briefs.length > 0 && (
                  <select
                    aria-label="Select brief to inspect offers"
                    value={selectedBriefId ?? ''}
                    onChange={(e) => setSelectedBriefId(e.target.value)}
                    className="ios-glass rounded-full px-4 py-2 text-xs font-semibold text-[#141517] focus:outline-none focus:ring-2 focus:ring-[#0E8A5F]/30"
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
                  onClick={() =>
                    selectedBriefId && void loadProposals(selectedBriefId)
                  }
                  disabled={loadingProposals || !selectedBriefId}
                  aria-label="Refresh offers"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[#686C74] shadow-ios-sm ring-1 ring-black/[0.06] transition-colors hover:text-[#141517] disabled:opacity-45"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingProposals ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>
            </div>

            {/* Active Brief Summary Bar */}
            {selectedBrief && (
              <div className="ios-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3.5 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0E8A5F]/10 text-[#0E8A5F]">
                    <FileCheck2 className="h-3.5 w-3.5" />
                  </span>
                  <span className="font-semibold text-[#141517]">
                    {selectedBrief.unitType} in {selectedBrief.district}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-5 tabular-nums text-[#575B63]">
                  <span>
                    Budget{' '}
                    <strong className="font-semibold text-[#141517]">
                      {formatMoney(
                        selectedBrief.budgetMin,
                        selectedBrief.currency,
                      )}{' '}
                      –{' '}
                      {formatMoney(
                        selectedBrief.budgetMax,
                        selectedBrief.currency,
                      )}
                    </strong>
                  </span>
                  <span>
                    Down{' '}
                    <strong className="font-semibold text-[#141517]">
                      {formatMoney(
                        selectedBrief.downPayment,
                        selectedBrief.currency,
                      )}
                    </strong>
                  </span>
                  <span>{formatPaymentMode(selectedBrief.paymentMode)}</span>
                </div>
              </div>
            )}

            {/* Offers Grid */}
            {loadingProposals ? (
              <div className="ios-card rounded-[28px] p-12 text-center text-sm text-[#686C74]">
                Auditing advisor offers against district benchmarks...
              </div>
            ) : proposals.length === 0 ? (
              <div className="ios-card rounded-[28px] p-12 text-center">
                <Building2 className="mx-auto h-8 w-8 text-[#9CA0A8]" />
                <h3 className="mt-3 text-base font-semibold text-[#141517]">
                  No offers submitted for this brief yet
                </h3>
                <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#686C74]">
                  Switch to the Advisor tab to submit a structured blind
                  proposal (or test a suspicious bait price) and inspect it live
                  here.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Side-by-Side Apples-to-Apples Blind Comparison Table (when >= 2 offers) */}
                {proposals.length >= 2 && (
                  <div className="ios-card overflow-x-auto rounded-[24px] p-5">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#141517]">
                        Side-by-Side Blind Comparison Matrix
                      </h3>
                      <span className="text-[11px] font-medium text-[#686C74]">
                        Apples-to-apples AI-normalized outlay
                      </span>
                    </div>
                    <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-black/[0.06] text-[#686C74]">
                          <th className="py-2 pr-4 font-medium">Project &amp; Advisor</th>
                          <th className="py-2 pr-4 font-medium">Total Outlay</th>
                          <th className="py-2 pr-4 font-medium">Price / sqm</th>
                          <th className="py-2 pr-4 font-medium">Down / Monthly</th>
                          <th className="py-2 pr-4 font-medium">Delivery</th>
                          <th className="py-2 font-medium">AI Verdict</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/[0.05] tabular-nums">
                        {proposals.map((p) => (
                          <tr
                            key={`cmp-${p.id}`}
                            className={p.status === 'rejected' ? 'opacity-50' : ''}
                          >
                            <td className="py-2.5 pr-4">
                              <div className="font-semibold text-[#141517]">{p.projectName}</div>
                              <div className="text-[11px] text-[#686C74]">
                                {p.brokerName} · {p.status}
                              </div>
                            </td>
                            <td className="py-2.5 pr-4 font-semibold text-[#141517]">
                              {formatMoney(p.aiAudit.effectiveTotalOutlay, currency)}
                            </td>
                            <td className="py-2.5 pr-4 text-[#4E525A]">
                              {formatExactMoney(p.aiAudit.pricePerSqm, currency)}
                            </td>
                            <td className="py-2.5 pr-4 text-[#4E525A]">
                              {formatMoney(p.downPayment, currency)} ·{' '}
                              {formatMoney(p.monthlyInstallment, currency)}/mo
                            </td>
                            <td className="py-2.5 pr-4 text-[#4E525A]">{p.deliveryYear}</td>
                            <td className="py-2.5">
                              {p.aiAudit.baitPriceFlag ? (
                                <span className="rounded-full bg-[#FEF2F2] px-2.5 py-0.5 font-semibold text-[#B42318]">
                                  Bait Flag
                                </span>
                              ) : (
                                <span className="rounded-full bg-[#0E8A5F]/10 px-2.5 py-0.5 font-semibold text-[#0B6E4B]">
                                  Fair Market
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {proposals.map((prop) => {
                  const existingSess = sessions.find(
                    (s) =>
                      s.briefId === prop.briefId &&
                      s.brokerId === prop.brokerId,
                  );
                  const deltaPct =
                    prop.aiAudit.marketMedianPerSqm > 0
                      ? Math.round(
                          ((prop.aiAudit.pricePerSqm -
                            prop.aiAudit.marketMedianPerSqm) /
                            prop.aiAudit.marketMedianPerSqm) *
                            100,
                        )
                      : 0;
                  const downPct =
                    prop.totalPrice > 0
                      ? Math.min(
                          100,
                          Math.max(
                            6,
                            Math.round(
                              (prop.downPayment / prop.totalPrice) * 100,
                            ),
                          ),
                        )
                      : 15;

                  return (
                    <motion.article
                      key={prop.id}
                      whileHover={{ y: -3 }}
                      transition={{ duration: 0.25, ease: EASE_IOS }}
                      className={`ios-card flex flex-col justify-between overflow-hidden rounded-[28px] ${
                        prop.aiAudit.baitPriceFlag
                          ? 'ring-1 ring-[#D92D20]/30'
                          : ''
                      }`}
                    >
                      <div>
                        {/* Real Architectural Photography + Soft Frosted Price/sqm Overlay */}
                        <div className="relative h-56 w-full overflow-hidden bg-[#ECE8DF]">
                          <img
                            src={propertyHeroImage}
                            alt={`${prop.projectName} in ${prop.district}`}
                            className="h-full w-full object-cover transition-transform duration-700 hover:scale-[1.03]"
                          />
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#141517]/55 via-[#141517]/10 to-transparent" />

                          {/* Top Status Pill */}
                          <div className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between gap-2">
                            {prop.aiAudit.baitPriceFlag ? (
                              <div className="rounded-full bg-white/92 px-1 py-0.5 backdrop-blur-md shadow-ios-sm">
                                <BaitFlagBadge />
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/92 px-3 py-1 text-xs font-semibold text-[#0B6E4B] shadow-ios-sm backdrop-blur-md">
                                <CheckCircle2 className="h-3.5 w-3.5 text-[#0E8A5F]" />
                                AI Verified Price
                              </span>
                            )}

                            <span className="rounded-full bg-white/88 px-3 py-1 text-xs font-medium tabular-nums text-[#141517] shadow-ios-sm backdrop-blur-md">
                              {prop.areaSqm} sqm
                            </span>
                          </div>

                          {/* Bottom Frosted Glass Price / sqm Pill */}
                          <div className="absolute inset-x-3.5 bottom-3.5 flex items-center justify-between gap-3 rounded-2xl bg-white/90 px-4 py-2.5 shadow-ios-md backdrop-blur-xl">
                            <div>
                              <div className="text-[11px] font-medium text-[#686C74]">
                                Quoted Price
                              </div>
                              <div className="text-lg font-semibold leading-tight tabular-nums text-[#141517]">
                                {formatMoney(prop.totalPrice, currency)}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-xs font-semibold tabular-nums text-[#141517]">
                                {formatExactMoney(
                                  prop.aiAudit.pricePerSqm,
                                  currency,
                                )}
                                <span className="font-normal text-[#686C74]">
                                  /sqm
                                </span>
                              </div>
                              <div
                                className={`mt-0.5 text-[11px] font-semibold tabular-nums ${
                                  deltaPct < -18
                                    ? 'text-[#D92D20]'
                                    : deltaPct <= 5
                                      ? 'text-[#0E8A5F]'
                                      : 'text-[#8A631D]'
                                }`}
                              >
                                {deltaPct >= 0 ? `+${deltaPct}%` : `${deltaPct}%`}{' '}
                                vs district median
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Card Body */}
                        <div className="space-y-4 p-5 sm:p-6">
                          {/* Crimson Apple-Style Warning Sheet for Bait Pricing */}
                          {prop.aiAudit.baitPriceFlag && (
                            <div className="rounded-2xl bg-[#FEF2F2] p-4 ring-1 ring-inset ring-[#D92D20]/20">
                              <div className="flex items-start gap-2.5">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D92D20]" />
                                <div className="space-y-1">
                                  <div className="text-xs font-semibold text-[#991B1B]">
                                    AI Auditor Triggered Bait-Price Warning
                                  </div>
                                  <ul className="space-y-1 text-xs leading-relaxed text-[#7F1D1D]">
                                    {prop.aiAudit.warnings.map((w, idx) => (
                                      <li key={idx}>{w}</li>
                                    ))}
                                  </ul>
                                </div>
                              </div>
                            </div>
                          )}

                          <div>
                            <h3 className="font-editorial text-2xl font-medium tracking-tight text-[#141517]">
                              {prop.projectName}
                            </h3>
                            <p className="mt-1 text-xs text-[#686C74]">
                              {prop.district} — {prop.unitType}, delivery{' '}
                              {prop.deliveryYear}
                            </p>
                          </div>

                          {/* Advisor Identity Pill */}
                          <div className="ios-inset flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs">
                            <div className="min-w-0">
                              <span className="font-semibold text-[#141517]">
                                {prop.brokerName}
                              </span>
                              <span className="ml-2 text-[#686C74]">
                                {prop.agencyName}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <BrokerTierBadge tier={prop.brokerTier} />
                              <span className="font-semibold tabular-nums text-[#575B63]">
                                {prop.brokerMeritScore}
                              </span>
                            </div>
                          </div>

                          {/* Clean Visual Payment Breakdown */}
                          <div className="space-y-2.5 rounded-2xl bg-[#FAF9F6] p-4 ring-1 ring-black/[0.045]">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-xs text-[#686C74]">
                                Effective Total Outlay (incl.{' '}
                                {prop.maintenanceFeePct}% maintenance)
                              </span>
                              <span className="text-sm font-semibold tabular-nums text-[#8A631D]">
                                {formatMoney(
                                  prop.aiAudit.effectiveTotalOutlay,
                                  currency,
                                )}
                              </span>
                            </div>

                            {/* Segmented Down Payment vs Installments Bar */}
                            <div className="flex h-2 w-full overflow-hidden rounded-full bg-black/[0.06]">
                              <div
                                className="h-full rounded-l-full bg-[#141517]"
                                style={{ width: `${downPct}%` }}
                              />
                              <div className="h-full flex-1 bg-[#0E8A5F]/45" />
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                              <span className="text-[#141517]">
                                <strong>
                                  {formatMoney(prop.downPayment, currency)}
                                </strong>{' '}
                                <span className="text-[#686C74]">
                                  down ({downPct}%)
                                </span>
                              </span>
                              <span className="text-[#575B63]">
                                {prop.installmentYears} yrs at{' '}
                                <strong className="text-[#141517]">
                                  {formatMoney(
                                    prop.monthlyInstallment,
                                    currency,
                                  )}
                                  /mo
                                </strong>
                              </span>
                            </div>
                          </div>

                          {/* AI Audit Insight */}
                          <p className="text-xs leading-relaxed text-[#575B63]">
                            <strong className="font-semibold text-[#141517]">
                              AI Audit:{' '}
                            </strong>
                            {prop.aiAudit.summary}
                          </p>

                          {!prop.aiAudit.baitPriceFlag &&
                            prop.aiAudit.warnings.length > 0 && (
                              <div className="rounded-xl bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#8A631D] ring-1 ring-[#B68938]/20">
                                {prop.aiAudit.warnings.join(' ')}
                              </div>
                            )}

                          {prop.notes && (
                            <p
                              dir="auto"
                              className="border-l-2 border-black/[0.09] pl-3 text-xs italic leading-relaxed text-[#686C74]"
                            >
                              {prop.notes}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Tactile Primary Action + Phase 2 Shortlist / Polite Dismiss */}
                      <div className="space-y-2.5 px-5 pb-5 sm:px-6 sm:pb-6">
                        <button
                          type="button"
                          disabled={openingSessionBrokerId === prop.brokerId}
                          onClick={() =>
                            void handleOpenMaskedSession(
                              prop.briefId,
                              prop.brokerId,
                            )
                          }
                          className={`flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold shadow-ios-sm transition-all active:scale-[0.98] disabled:opacity-50 ${
                            existingSess?.status === 'burned'
                              ? 'bg-[#FEF2F2] text-[#B42318] ring-1 ring-[#D92D20]/25 hover:bg-[#FEE4E2]'
                              : 'bg-[#141517] text-white hover:bg-[#24262C]'
                          }`}
                        >
                          <ShieldCheck
                            className={`h-4 w-4 ${
                              existingSess?.status === 'burned'
                                ? 'text-[#D92D20]'
                                : 'text-[#34D399]'
                            }`}
                          />
                          {openingSessionBrokerId === prop.brokerId
                            ? 'Allocating Private Line...'
                            : existingSess
                              ? existingSess.status === 'burned'
                                ? 'Inspect Burned Channel'
                                : 'Resume Private Channel'
                              : 'Open Private Channel'}
                        </button>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={
                              decidingProposalId === prop.id ||
                              prop.status === 'shortlisted'
                            }
                            onClick={() =>
                              void handleProposalDecision(prop.id, 'shortlisted')
                            }
                            className={`rounded-full px-3 py-2 text-xs font-semibold transition-all disabled:opacity-60 ${
                              prop.status === 'shortlisted'
                                ? 'bg-[#0E8A5F]/12 text-[#0B6E4B] ring-1 ring-[#0E8A5F]/25'
                                : 'bg-[#F4F2ED] text-[#141517] ring-1 ring-black/[0.06] hover:bg-white'
                            }`}
                          >
                            {prop.status === 'shortlisted'
                              ? 'Shortlisted'
                              : 'Shortlist Offer'}
                          </button>

                          <button
                            type="button"
                            disabled={
                              decidingProposalId === prop.id ||
                              prop.status === 'rejected'
                            }
                            onClick={() =>
                              void handleProposalDecision(prop.id, 'rejected')
                            }
                            className={`rounded-full px-3 py-2 text-xs font-semibold transition-all disabled:opacity-60 ${
                              prop.status === 'rejected'
                                ? 'bg-[#FEF2F2] text-[#B42318] ring-1 ring-[#D92D20]/20'
                                : 'bg-[#F4F2ED] text-[#686C74] ring-1 ring-black/[0.06] hover:bg-[#FEF2F2] hover:text-[#B42318]'
                            }`}
                          >
                            {prop.status === 'rejected'
                              ? 'Dismissed'
                              : 'Polite Dismiss'}
                          </button>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
                </div>
              </div>
            )}
          </motion.section>
        )}

        {/* ============================================================
            STAGE 3: PRIVATE LINE (iMessage Chat + Call + Burn Bridge)
           ============================================================ */}
        {stage === 'private-line' && (
          <motion.section
            key="stage-private-line"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.28, ease: EASE_IOS }}
            className="space-y-5"
          >
            {/* Advisor Channel Switcher Strip */}
            {sessions.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {sessions.map((sess) => {
                  const isSelected = sess.id === selectedSessionId;
                  return (
                    <button
                      key={sess.id}
                      type="button"
                      onClick={() => setSelectedSessionId(sess.id)}
                      className={`inline-flex items-center gap-2.5 rounded-full px-4 py-2 text-xs font-semibold transition-all ${
                        isSelected
                          ? 'bg-[#141517] text-white shadow-ios-sm'
                          : 'bg-white/90 text-[#141517] shadow-ios-sm ring-1 ring-black/[0.06] hover:bg-white'
                      }`}
                    >
                      <span>{sess.brokerName}</span>
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          sess.status === 'burned'
                            ? 'bg-[#D92D20]'
                            : sess.status === 'revealed'
                              ? 'bg-[#DFBA69]'
                              : 'bg-[#34D399]'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            )}

            {!activeSession ? (
              <div className="ios-card mx-auto max-w-xl rounded-[28px] p-12 text-center">
                <Shield className="mx-auto h-9 w-9 text-[#9CA0A8]" />
                <h3 className="mt-3 font-editorial text-2xl font-medium text-[#141517]">
                  No Private Line Open Yet
                </h3>
                <p className="mt-1.5 text-sm text-[#686C74]">
                  Select any AI-audited offer to open an encrypted chat and
                  disposable switchboard number with that advisor.
                </p>
                <button
                  type="button"
                  onClick={() => setStage('offers')}
                  className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#141517] px-5 py-2.5 text-xs font-semibold text-white shadow-ios-sm hover:bg-[#24262C]"
                >
                  Explore Offers
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* LEFT: iMessage-Inspired Shielded Chat */}
                <div className="ios-card flex flex-col overflow-hidden rounded-[28px] lg:col-span-8">
                  {/* Top Frosted Glass Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] bg-white/75 px-5 py-4 backdrop-blur-md">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-base font-semibold text-[#141517]">
                          {activeSession.brokerName}
                        </h2>
                        <SessionStatusBadge status={activeSession.status} />
                      </div>
                      <div className="mt-0.5 text-xs text-[#686C74]">
                        {activeSession.agencyName} — Proxy{' '}
                        <span className="font-medium tabular-nums text-[#141517]">
                          {activeSession.proxyDid}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void loadSessionDetail(activeSession.id)}
                        disabled={loadingSessionDetail}
                        aria-label="Refresh conversation"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F2ED] text-[#575B63] transition-colors hover:bg-[#EAE7DF] hover:text-[#141517]"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            loadingSessionDetail ? 'animate-spin' : ''
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => void handlePlaceMaskedCall()}
                        disabled={calling}
                        className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold shadow-ios-sm transition-all active:scale-[0.97] disabled:opacity-50 ${
                          activeSession.status === 'burned'
                            ? 'bg-[#FEF2F2] text-[#B42318] ring-1 ring-[#D92D20]/25 hover:bg-[#FEE4E2]'
                            : 'bg-[#0E8A5F] text-white hover:bg-[#0B744F]'
                        }`}
                      >
                        <PhoneCall className="h-3.5 w-3.5" />
                        {calling
                          ? 'Connecting...'
                          : activeSession.status === 'burned'
                            ? 'Test Redial (410)'
                            : 'Call Privately'}
                      </button>
                    </div>
                  </div>

                  {/* Conversation Canvas */}
                  <div className="flex-1 space-y-3 overflow-y-auto bg-[#F7F5F0]/70 px-5 py-5 max-h-[430px] min-h-[320px]">
                    {activeSession.messages.length === 0 ? (
                      <div className="flex h-full min-h-[240px] flex-col items-center justify-center text-center">
                        <Lock className="h-6 w-6 text-[#0E8A5F]" />
                        <p className="mt-2.5 text-sm font-medium text-[#141517]">
                          End-to-end shielded chat ready
                        </p>
                        <p className="mt-1 max-w-xs text-xs text-[#686C74]">
                          Phone numbers and WhatsApp invites in English or
                          Arabic are automatically scrubbed before reveal.
                        </p>
                      </div>
                    ) : (
                      activeSession.messages.map((msg) => {
                        const isBuyer = msg.senderRole === 'buyer';
                        const isSystem = msg.senderRole === 'system';

                        if (isSystem) {
                          return (
                            <div
                              key={msg.id}
                              className="flex justify-center py-1"
                            >
                              <span className="rounded-full bg-black/[0.045] px-3.5 py-1 text-[11px] font-medium text-[#686C74]">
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
                            transition={{ duration: 0.22, ease: EASE_IOS }}
                            className={`flex flex-col ${
                              isBuyer ? 'items-end' : 'items-start'
                            }`}
                          >
                            <div
                              className={`max-w-[82%] rounded-[22px] px-4 py-3 text-sm shadow-ios-sm ${
                                isBuyer
                                  ? 'rounded-br-[6px] bg-[#141517] text-[#FAF8F4]'
                                  : 'rounded-bl-[6px] bg-white text-[#141517]'
                              } ${
                                msg.redacted
                                  ? 'ring-2 ring-[#D92D20]/35'
                                  : ''
                              }`}
                            >
                              <p
                                dir="auto"
                                className={`leading-relaxed ${
                                  containsArabic(msg.body) ? 'font-arabic' : ''
                                }`}
                              >
                                {msg.body}
                              </p>

                              {msg.redacted && (
                                <div className="mt-2.5 flex items-start gap-2 rounded-xl bg-[#FEF2F2] px-3 py-2 text-[11px] font-medium text-[#991B1B] ring-1 ring-[#D92D20]/20">
                                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D92D20]" />
                                  <span>
                                    Privacy Shield Redacted:{' '}
                                    {msg.redactionReason ??
                                      'Off-platform contact blocked before Smart Reveal'}
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="mt-1 flex items-center gap-2 px-1.5 text-[10px] text-[#7A7E87]">
                              <span>{msg.senderLabel}</span>
                              <span className="tabular-nums">
                                {formatTimestamp(msg.createdAt)}
                              </span>
                            </div>
                          </motion.div>
                        );
                      })
                    )}
                  </div>

                  {/* iMessage Pill Composer */}
                  <form
                    onSubmit={handleSendMessage}
                    className="flex items-center gap-2.5 border-t border-black/[0.06] bg-white/90 px-4 py-3.5"
                  >
                    <input
                      type="text"
                      dir="auto"
                      disabled={
                        activeSession.status === 'burned' || sendingChat
                      }
                      value={chatText}
                      onChange={(e) => setChatText(e.target.value)}
                      placeholder={
                        activeSession.status === 'burned'
                          ? 'Bridge severed — conversation permanently closed'
                          : 'Message advisor privately (phone numbers & WhatsApp auto-scrubbed)...'
                      }
                      className="ios-inset flex-1 rounded-full px-4 py-2.5 text-sm text-[#141517] placeholder:text-[#8A8E97] transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0E8A5F]/25 disabled:opacity-55"
                    />
                    <button
                      type="submit"
                      disabled={
                        activeSession.status === 'burned' ||
                        sendingChat ||
                        !chatText.trim()
                      }
                      aria-label="Send private message"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#141517] text-white shadow-ios-sm transition-all hover:bg-[#25272D] active:scale-95 disabled:opacity-35"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                  </form>
                </div>

                {/* RIGHT: Sleek Privacy Control & Burn the Bridge Card */}
                <aside className="space-y-5 lg:col-span-4">
                  <div className="ios-card space-y-5 rounded-[28px] p-5">
                    <div>
                      <h3 className="text-base font-semibold text-[#141517]">
                        Privacy Control
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#686C74]">
                        Your personal phone number never leaves the Vault. You
                        hold full control over this switchboard route.
                      </p>
                    </div>

                    {/* Clean Telemetry Stack */}
                    <dl className="space-y-2.5 text-xs">
                      <div className="ios-inset flex items-center justify-between rounded-2xl px-3.5 py-2.5">
                        <dt className="text-[#686C74]">Bridge Number</dt>
                        <dd className="font-semibold tabular-nums text-[#141517]">
                          {activeSession.proxyDid}
                        </dd>
                      </div>
                      <div className="ios-inset flex items-center justify-between rounded-2xl px-3.5 py-2.5">
                        <dt className="text-[#686C74]">Visible Identity</dt>
                        <dd className="font-semibold tabular-nums text-[#141517]">
                          {activeSession.blindBuyerId}
                        </dd>
                      </div>
                      <div className="ios-inset flex items-center justify-between rounded-2xl px-3.5 py-2.5">
                        <dt className="text-[#686C74]">
                          {activeSession.status === 'burned'
                            ? 'Teardown Speed'
                            : 'Route Expiry'}
                        </dt>
                        <dd className="font-semibold tabular-nums text-[#0B6E4B]">
                          {activeSession.status === 'burned' ? (
                            <span className="text-[#B42318]">
                              {activeSession.burnLatencyMs !== null
                                ? `${activeSession.burnLatencyMs.toFixed(2)} ms`
                                : 'Destroyed'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" />
                              {formatRelativeTtl(activeSession.ttlExpiresAt)}
                            </span>
                          )}
                        </dd>
                      </div>
                    </dl>

                    {/* Burn the Bridge Control or Deal Protected Notice */}
                    {activeSession.status === 'revealed' ? (
                      <div className="rounded-2xl bg-[#B68938]/10 p-4 text-xs text-[#7D5817] ring-1 ring-[#B68938]/25">
                        <div className="flex items-center gap-2 font-semibold">
                          <Lock className="h-4 w-4 text-[#B68938]" />
                          Deal Protected via Smart Reveal
                        </div>
                        <p className="mt-1 leading-relaxed text-[#7D5817]/85">
                          Master Client Protection Deed{' '}
                          <span className="font-semibold tabular-nums">
                            {activeSession.clientProtectionCertId}
                          </span>{' '}
                          is locked for this session.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3 border-t border-black/[0.06] pt-4">
                        {activeSession.status === 'active' && (
                          <div>
                            <label
                              htmlFor="burn-reason"
                              className="block text-xs font-medium text-[#575B63]"
                            >
                              Reason (optional audit record)
                            </label>
                            <select
                              id="burn-reason"
                              value={burnReason}
                              onChange={(e) => setBurnReason(e.target.value)}
                              className="ios-inset mt-1.5 w-full rounded-xl px-3 py-2 text-xs text-[#141517] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D92D20]/25"
                            >
                              {BURN_REASONS.map((reason) => (
                                <option key={reason} value={reason}>
                                  {reason}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <BurnBridgeSlider
                          key={activeSession.id}
                          isBurned={activeSession.status === 'burned'}
                          burnLatencyMs={activeSession.burnLatencyMs}
                          burnReason={activeSession.burnReason}
                          loading={burning}
                          disabled={activeSession.status !== 'active'}
                          onBurn={() => void handleBurnBridge()}
                        />

                        {activeSession.status === 'burned' && (
                          <button
                            type="button"
                            onClick={() => void handlePlaceMaskedCall()}
                            disabled={calling}
                            className="w-full rounded-full bg-white py-2.5 text-xs font-semibold text-[#B42318] shadow-ios-sm ring-1 ring-[#D92D20]/20 transition-colors hover:bg-[#FEF2F2]"
                          >
                            Simulate Advisor Redial (HTTP 410)
                          </button>
                        )}
                      </div>
                    )}

                    {/* Smooth handoff to Viewing & Deed */}
                    <button
                      type="button"
                      onClick={() => setStage('viewing-deed')}
                      className="flex w-full items-center justify-between rounded-2xl bg-[#FAF9F6] px-4 py-3 text-xs font-semibold text-[#141517] ring-1 ring-black/[0.05] transition-colors hover:bg-white"
                    >
                      <span className="inline-flex items-center gap-2">
                        <QrCode className="h-4 w-4 text-[#0E8A5F]" />
                        Schedule QR Viewing or Smart Reveal
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-[#686C74]" />
                    </button>
                  </div>
                </aside>
              </div>
            )}
          </motion.section>
        )}

        {/* ============================================================
            STAGE 4: VIEWING PASS, SMART REVEAL DEED & DOUBLE-BLIND REVIEW
           ============================================================ */}
        {stage === 'viewing-deed' && (
          <motion.section
            key="stage-viewing-deed"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.28, ease: EASE_IOS }}
            className="space-y-6"
          >
            {/* Advisor Session Switcher */}
            {sessions.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {sessions.map((sess) => {
                    const isSelected = sess.id === selectedSessionId;
                    return (
                      <button
                        key={sess.id}
                        type="button"
                        onClick={() => setSelectedSessionId(sess.id)}
                        className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-all ${
                          isSelected
                            ? 'bg-[#141517] text-white shadow-ios-sm'
                            : 'bg-white/90 text-[#141517] shadow-ios-sm ring-1 ring-black/[0.06] hover:bg-white'
                        }`}
                      >
                        <span>{sess.brokerName}</span>
                        <span className="text-[11px] opacity-65">
                          {sess.agencyName}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {activeSession && (
                  <SessionStatusBadge status={activeSession.status} />
                )}
              </div>
            )}

            {!activeSession ? (
              <div className="ios-card mx-auto max-w-xl rounded-[28px] p-12 text-center">
                <KeyRound className="mx-auto h-9 w-9 text-[#B68938]" />
                <h3 className="mt-3 font-editorial text-2xl font-medium text-[#141517]">
                  Select a Private Line First
                </h3>
                <p className="mt-1.5 text-sm text-[#686C74]">
                  Open a private advisor channel from Offers to book a verified
                  QR site tour, unlock Smart Reveal, and issue your Master
                  Client Protection Deed.
                </p>
                <button
                  type="button"
                  onClick={() => setStage('offers')}
                  className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#141517] px-5 py-2.5 text-xs font-semibold text-white shadow-ios-sm hover:bg-[#24262C]"
                >
                  Open Offers
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  {/* CARD 1: QR VIEWING PASS */}
                  <div className="ios-card flex flex-col justify-between rounded-[28px] p-6">
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h2 className="font-editorial text-2xl font-medium text-[#141517]">
                            QR Viewing Pass
                          </h2>
                          <p className="mt-1 text-xs leading-relaxed text-[#686C74]">
                            Verify arrival on-site, confirm the quoted unit
                            price is real, and automatically release your
                            refundable Silver hold.
                          </p>
                        </div>
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#0E8A5F]/10 text-[#0E8A5F]">
                          <QrCode className="h-5 w-5" />
                        </span>
                      </div>

                      {!sessionViewing ? (
                        <form
                          onSubmit={handleScheduleViewing}
                          className="space-y-4 pt-1"
                        >
                          <div>
                            <label
                              htmlFor="viewing-project"
                              className="block text-xs font-medium text-[#575B63]"
                            >
                              Project or Compound
                            </label>
                            <input
                              id="viewing-project"
                              required
                              disabled={activeSession.status === 'burned'}
                              value={viewingProject}
                              onChange={(e) =>
                                setViewingProject(e.target.value)
                              }
                              placeholder="e.g. Mountain View iCity"
                              className="ios-inset mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm text-[#141517] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0E8A5F]/30 disabled:opacity-50"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="viewing-dt"
                              className="block text-xs font-medium text-[#575B63]"
                            >
                              Preferred Tour Date &amp; Time
                            </label>
                            <input
                              id="viewing-dt"
                              type="datetime-local"
                              required
                              disabled={activeSession.status === 'burned'}
                              value={viewingDateTime}
                              onChange={(e) =>
                                setViewingDateTime(e.target.value)
                              }
                              className="ios-inset mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm tabular-nums text-[#141517] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0E8A5F]/30 disabled:opacity-50"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={
                              schedulingViewing ||
                              activeSession.status === 'burned'
                            }
                            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#141517] px-5 py-3 text-sm font-semibold text-white shadow-ios-sm transition-all hover:bg-[#23252A] active:scale-[0.98] disabled:opacity-45"
                          >
                            <Plus className="h-4 w-4 text-[#34D399]" />
                            {schedulingViewing
                              ? 'Issuing Viewing Pass...'
                              : 'Issue QR Viewing Pass'}
                          </button>
                        </form>
                      ) : (
                        <div className="space-y-4">
                          {/* Apple-Wallet Ticket Card */}
                          <div className="ios-inset flex flex-col gap-4 rounded-[22px] p-4 sm:flex-row sm:items-center">
                            <QrVisualMatrix token={sessionViewing.qrToken} />
                            <div className="min-w-0 flex-1 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="truncate text-base font-semibold text-[#141517]">
                                  {sessionViewing.projectName}
                                </span>
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                                    sessionViewing.status === 'completed'
                                      ? 'bg-[#0E8A5F]/12 text-[#0B6E4B]'
                                      : 'bg-black/[0.06] text-[#575B63]'
                                  }`}
                                >
                                  {sessionViewing.status}
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5 text-xs text-[#686C74]">
                                <Calendar className="h-3.5 w-3.5" />
                                <span className="tabular-nums">
                                  {formatTimestamp(sessionViewing.scheduledAt)}
                                </span>
                              </div>

                              <div className="inline-flex items-center gap-2 rounded-xl bg-white px-3 py-1.5 text-xs shadow-ios-sm">
                                <span className="text-[#686C74]">Pass</span>
                                <span className="font-semibold tracking-wider tabular-nums text-[#141517]">
                                  {sessionViewing.qrToken}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Check-In Status Pills */}
                          <div className="grid grid-cols-2 gap-3 text-xs">
                            <div
                              className={`flex items-center justify-between rounded-2xl px-3.5 py-2.5 ${
                                sessionViewing.checkedInBuyer
                                  ? 'bg-[#0E8A5F]/10 text-[#0B6E4B] ring-1 ring-[#0E8A5F]/20'
                                  : 'ios-inset text-[#575B63]'
                              }`}
                            >
                              <span>Your Check-In</span>
                              <strong className="font-semibold">
                                {sessionViewing.checkedInBuyer
                                  ? 'Verified'
                                  : 'Pending'}
                              </strong>
                            </div>
                            <div
                              className={`flex items-center justify-between rounded-2xl px-3.5 py-2.5 ${
                                sessionViewing.checkedInBroker
                                  ? 'bg-[#0E8A5F]/10 text-[#0B6E4B] ring-1 ring-[#0E8A5F]/20'
                                  : 'ios-inset text-[#575B63]'
                              }`}
                            >
                              <span>Advisor Check-In</span>
                              <strong className="font-semibold">
                                {sessionViewing.checkedInBroker
                                  ? 'Verified'
                                  : 'Pending'}
                              </strong>
                            </div>
                          </div>

                          {/* Arrival + Honest Price Confirmation */}
                          {!sessionViewing.checkedInBuyer && (
                            <div className="space-y-3 rounded-2xl bg-[#FAF9F6] p-4 ring-1 ring-black/[0.05]">
                              <div className="text-xs font-semibold text-[#141517]">
                                Was the quoted unit real at the exact quoted
                                price?
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPriceAccuracyConfirmed(true)
                                  }
                                  className={`rounded-xl px-3 py-2 text-xs font-semibold transition-all ${
                                    priceAccuracyConfirmed
                                      ? 'bg-[#0E8A5F] text-white shadow-ios-sm'
                                      : 'bg-white text-[#575B63] ring-1 ring-black/[0.06]'
                                  }`}
                                >
                                  Yes, Price Accurate
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPriceAccuracyConfirmed(false)
                                  }
                                  className={`rounded-xl px-3 py-2 text-xs font-semibold transition-all ${
                                    !priceAccuracyConfirmed
                                      ? 'bg-[#D92D20] text-white shadow-ios-sm'
                                      : 'bg-white text-[#575B63] ring-1 ring-black/[0.06]'
                                  }`}
                                >
                                  Report Bait Price
                                </button>
                              </div>

                              <button
                                type="button"
                                disabled={checkingIn}
                                onClick={() => void handleBuyerCheckin()}
                                className="w-full rounded-full bg-[#141517] px-5 py-2.5 text-xs font-semibold text-white shadow-ios-sm transition-all hover:bg-[#24262C] active:scale-[0.98] disabled:opacity-50"
                              >
                                {checkingIn
                                  ? 'Verifying QR Check-In...'
                                  : 'Confirm Arrival & Submit Check-In'}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* CARD 2: SMART REVEAL & GOLD-FOIL MASTER CLIENT PROTECTION DEED */}
                  <div className="flex flex-col">
                    {activeSession.status === 'revealed' || certIdDisplay ? (
                      <motion.div
                        key={`deed-${activeSession.id}`}
                        initial={{ opacity: 0, scale: 0.96, y: 12 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{ duration: 0.48, ease: EASE_IOS }}
                        className="foil-sweep relative flex flex-1 flex-col justify-between overflow-hidden rounded-[28px] bg-gradient-to-br from-[#FFFDF8] via-[#FBF1D7] to-[#F1DDA9] p-6 shadow-ios-lg ring-1 ring-inset ring-[#B68938]/40"
                      >
                        <div className="relative z-10 space-y-4">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#141517] px-3 py-1 text-[11px] font-semibold text-[#F6E3B4]">
                                <Award className="h-3.5 w-3.5 text-[#DFBA69]" />
                                Deal Protected
                              </span>
                              <h2 className="mt-3 font-editorial text-2xl font-medium tracking-tight text-[#141517]">
                                Master Client Protection Deed
                              </h2>
                            </div>
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#141517] text-[#DFBA69] shadow-ios-md">
                              <Lock className="h-5 w-5" />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/75 px-4 py-3 backdrop-blur-sm ring-1 ring-[#B68938]/25">
                            <span className="text-xs font-medium text-[#7D5817]">
                              Certificate ID
                            </span>
                            <span className="text-sm font-semibold tracking-wide tabular-nums text-[#141517]">
                              {certIdDisplay ?? 'CERT-VEIL-ISSUED'}
                            </span>
                          </div>

                          <p className="text-xs leading-relaxed text-[#5D451B]">
                            Legal KYC sealed strictly inside our AES-256-GCM
                            Privacy Vault. Commission attribution is locked to
                            protect your closing from broker disputes.
                          </p>

                          {/* Commission Split Transparency */}
                          {sessionCertificate && (
                            <dl className="grid grid-cols-2 gap-2.5 text-xs">
                              {sessionCertificate.unitCode && (
                                <div className="rounded-2xl bg-white/70 px-3.5 py-2.5 ring-1 ring-[#B68938]/20">
                                  <dt className="text-[#7D5817]">Unit Code</dt>
                                  <dd className="mt-0.5 font-semibold tabular-nums text-[#141517]">
                                    {String(sessionCertificate.unitCode)}
                                  </dd>
                                </div>
                              )}
                              {typeof sessionCertificate.agreedPrice ===
                                'number' && (
                                <div className="rounded-2xl bg-white/70 px-3.5 py-2.5 ring-1 ring-[#B68938]/20">
                                  <dt className="text-[#7D5817]">
                                    Agreed Price
                                  </dt>
                                  <dd className="mt-0.5 font-semibold tabular-nums text-[#141517]">
                                    {formatMoney(
                                      sessionCertificate.agreedPrice,
                                      currency,
                                    )}
                                  </dd>
                                </div>
                              )}
                              {typeof platformFeeDisplay === 'number' && (
                                <div className="rounded-2xl bg-white/70 px-3.5 py-2.5 ring-1 ring-[#B68938]/20">
                                  <dt className="text-[#7D5817]">
                                    BeitEznak Fee
                                  </dt>
                                  <dd className="mt-0.5 font-semibold tabular-nums text-[#0B6E4B]">
                                    {formatMoney(platformFeeDisplay, currency)}
                                  </dd>
                                </div>
                              )}
                              {typeof brokerPayoutDisplay === 'number' && (
                                <div className="rounded-2xl bg-white/70 px-3.5 py-2.5 ring-1 ring-[#B68938]/20">
                                  <dt className="text-[#7D5817]">
                                    Advisor Share
                                  </dt>
                                  <dd className="mt-0.5 font-semibold tabular-nums text-[#141517]">
                                    {formatMoney(brokerPayoutDisplay, currency)}
                                  </dd>
                                </div>
                              )}
                              {typeof grossCommissionDisplay === 'number' &&
                                typeof platformFeeDisplay !== 'number' && (
                                  <div className="col-span-2 rounded-2xl bg-white/70 px-3.5 py-2.5 ring-1 ring-[#B68938]/20">
                                    <dt className="text-[#7D5817]">
                                      Developer Commission Pool
                                    </dt>
                                    <dd className="mt-0.5 font-semibold tabular-nums text-[#141517]">
                                      {formatMoney(
                                        grossCommissionDisplay,
                                        currency,
                                      )}
                                    </dd>
                                  </div>
                                )}
                            </dl>
                          )}

                          {/* Unlocked Closing Perks */}
                          <div className="rounded-2xl bg-white/75 p-4 ring-1 ring-[#B68938]/20">
                            <div className="text-xs font-semibold text-[#7D5817]">
                              Unlocked Buyer Closing Perks
                            </div>
                            <ul className="mt-2 space-y-1.5 text-xs text-[#141517]">
                              {certPerksList.map((perk, idx) => (
                                <li
                                  key={idx}
                                  className="flex items-center gap-2 font-medium"
                                >
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0E8A5F]" />
                                  <span>{perk}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          {/* Phase 3: Protected Escrow EOI Reservation Rail & Snagging Voucher */}
                          <div className="rounded-2xl bg-white/85 p-4 ring-1 ring-[#141517]/10">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#141517]">
                                Protected Escrow EOI &amp; Closing Wallet
                              </span>
                              {sessionEscrowEoi && (
                                <span className="rounded-full bg-[#0E8A5F]/12 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-[#0B6E4B]">
                                  {sessionEscrowEoi.status.replace(/_/g, ' ')}
                                </span>
                              )}
                            </div>

                            {sessionEscrowEoi ? (
                              <div className="mt-2.5 space-y-2 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[#4E525A] tabular-nums">
                                  <span>EOI Reference: {sessionEscrowEoi.id}</span>
                                  <strong className="text-[#141517]">
                                    {formatMoney(
                                      sessionEscrowEoi.reservationAmount,
                                      sessionEscrowEoi.currency,
                                    )}{' '}
                                    Escrowed
                                  </strong>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FAF9F6] px-3 py-2 font-mono text-[11px] text-[#0B6E4B]">
                                  <span>Snagging Voucher</span>
                                  <strong>{sessionEscrowEoi.snaggingVoucherCode}</strong>
                                </div>
                                {sessionEscrowEoi.status !== 'developer_allocated' && (
                                  <button
                                    type="button"
                                    disabled={lockingEoi}
                                    onClick={() => void handleAdvanceEoiAllocation()}
                                    className="w-full rounded-full bg-[#141517] py-2 text-xs font-semibold text-white hover:bg-[#23252A] disabled:opacity-50"
                                  >
                                    {lockingEoi
                                      ? 'Confirming…'
                                      : 'Confirm Developer Unit Allocation'}
                                  </button>
                                )}
                              </div>
                            ) : (
                              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                <input
                                  type="number"
                                  min={1000}
                                  value={eoiAmount}
                                  onChange={(e) => setEoiAmount(Number(e.target.value))}
                                  aria-label="Escrow EOI reservation deposit"
                                  className="ios-inset w-36 rounded-xl px-3 py-1.5 text-xs tabular-nums text-[#141517]"
                                />
                                <button
                                  type="button"
                                  disabled={lockingEoi}
                                  onClick={() => void handleLockEscrowEoi()}
                                  className="flex-1 rounded-full bg-[#141517] px-4 py-2 text-xs font-semibold text-white hover:bg-[#23252A] disabled:opacity-50"
                                >
                                  {lockingEoi
                                    ? 'Locking Escrow…'
                                    : `Lock Protected EOI (${currency})`}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </motion.div>
                    ) : (
                      <div className="ios-card flex flex-1 flex-col justify-between rounded-[28px] p-6">
                        <div className="space-y-4">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <h2 className="font-editorial text-2xl font-medium text-[#141517]">
                                Smart Reveal &amp; Deal Lock
                              </h2>
                              <p className="mt-1 text-xs leading-relaxed text-[#686C74]">
                                Stay anonymous right up until you decide to
                                reserve a unit. Reveal once to seal your
                                reservation under a Master Client Protection
                                Deed.
                              </p>
                            </div>
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#B68938]/12 text-[#B68938]">
                              <KeyRound className="h-5 w-5" />
                            </span>
                          </div>

                          <div className="space-y-2.5 rounded-2xl bg-[#FAF9F6] p-4 text-xs text-[#575B63] ring-1 ring-black/[0.045]">
                            <div className="flex items-center gap-2.5">
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0E8A5F]" />
                              <span>
                                Legal KYC encrypted strictly in Vault (never
                                written to Core DB)
                              </span>
                            </div>
                            <div className="flex items-center gap-2.5">
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0E8A5F]" />
                              <span>
                                Transparent developer commission split &amp;
                                anti-poaching timestamp
                              </span>
                            </div>
                            <div className="flex items-center gap-2.5">
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0E8A5F]" />
                              <span>
                                Unlocks Free Legal Contract Audit &amp; Handover
                                Snagging Credit
                              </span>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={activeSession.status === 'burned'}
                          onClick={() => setShowRevealModal(true)}
                          className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#C79A45] to-[#A67929] px-5 py-3 text-sm font-semibold text-white shadow-ios-md transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-45"
                        >
                          <Lock className="h-4 w-4" />
                          Unlock Smart Reveal
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* DOUBLE-BLIND STAR REVIEW CARD */}
                <section className="ios-card rounded-[28px] p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-editorial text-2xl font-medium text-[#141517]">
                        Double-Blind Review
                      </h3>
                      <p className="mt-1 text-xs text-[#686C74]">
                        Both ratings stay cryptographically sealed until both
                        parties submit — eliminating retaliatory scores.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {sessionReview && (
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${
                            sessionReview.revealed
                              ? 'bg-[#0E8A5F]/10 text-[#0B6E4B] ring-1 ring-[#0E8A5F]/20'
                              : 'bg-[#B68938]/12 text-[#8A631D] ring-1 ring-[#B68938]/25'
                          }`}
                        >
                          {sessionReview.revealed
                            ? 'Mutually Revealed'
                            : sessionReview.buyerSubmitted
                              ? 'Sealed — Awaiting Advisor'
                              : 'Awaiting Your Rating'}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowDisputeForm((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF2F2] px-3.5 py-1.5 text-xs font-semibold text-[#B42318] ring-1 ring-[#D92D20]/20 hover:bg-[#FEE4E2]"
                      >
                        <Flag className="h-3.5 w-3.5" />
                        <span>
                          {showDisputeForm ? 'Cancel Report' : 'Report Bait / Poaching Dispute'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {showDisputeForm && (
                    <form
                      onSubmit={handleOpenDispute}
                      className="mt-4 space-y-3 rounded-2xl bg-[#FEF2F2]/70 p-4 ring-1 ring-[#D92D20]/20"
                    >
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <select
                          value={disputeCategory}
                          onChange={(e) =>
                            setDisputeCategory(e.target.value as DisputeCategory)
                          }
                          className="rounded-xl bg-white px-3 py-2 text-xs text-[#141517] ring-1 ring-black/10"
                        >
                          <option value="bait_pricing">Bait-and-Switch Pricing</option>
                          <option value="off_platform_poaching">Off-Platform Poaching Attempt</option>
                          <option value="viewing_no_show">Advisor Viewing No-Show</option>
                          <option value="commission_dispute">Commission / Perk Dispute</option>
                        </select>
                        <input
                          type="text"
                          required
                          value={disputeSummary}
                          onChange={(e) => setDisputeSummary(e.target.value)}
                          placeholder="Describe what happened (routed to Ops Arbitration Desk)..."
                          className="rounded-xl bg-white px-3 py-2 text-xs text-[#141517] ring-1 ring-black/10 sm:col-span-2"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={submittingDispute}
                          className="rounded-full bg-[#D92D20] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#B42318] disabled:opacity-50"
                        >
                          {submittingDispute ? 'Escalating…' : 'Submit to Ops Arbitration Desk'}
                        </button>
                      </div>
                    </form>
                  )}

                  {sessionDisputes.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {sessionDisputes.map((d) => (
                        <span
                          key={d.id}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFBEB] px-3 py-1 text-[11px] font-semibold text-[#8A631D] ring-1 ring-[#B68938]/25"
                        >
                          <Flag className="h-3 w-3" />
                          {d.id} ({d.category.replace(/_/g, ' ')}) — {d.status.replace(/_/g, ' ')}
                        </span>
                      ))}
                    </div>
                  )}

                  {sessionReview?.revealed ? (
                    <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="ios-inset rounded-2xl p-4">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#141517]">
                            Your Review
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-[#8A631D]">
                            <Star className="h-3.5 w-3.5 fill-[#B68938] text-[#B68938]" />
                            {sessionReview.buyerRating?.score ?? '—'}/5
                          </span>
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-[#464A52]">
                          &ldquo;{sessionReview.buyerRating?.comment}&rdquo;
                        </p>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {sessionReview.buyerRating?.accuratePricing && (
                            <span className="rounded-full bg-[#0E8A5F]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#0B6E4B]">
                              Accurate pricing
                            </span>
                          )}
                          {sessionReview.buyerRating?.zeroPushiness && (
                            <span className="rounded-full bg-[#0E8A5F]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#0B6E4B]">
                              Zero pushiness
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="ios-inset rounded-2xl p-4">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#141517]">
                            Advisor Review of You
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-[#8A631D]">
                            <Star className="h-3.5 w-3.5 fill-[#B68938] text-[#B68938]" />
                            {sessionReview.brokerRating?.score ?? '—'}/5
                          </span>
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-[#464A52]">
                          &ldquo;{sessionReview.brokerRating?.comment}&rdquo;
                        </p>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {sessionReview.brokerRating?.clearRequirements && (
                            <span className="rounded-full bg-[#0E8A5F]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#0B6E4B]">
                              Clear requirements
                            </span>
                          )}
                          {sessionReview.brokerRating?.respectful && (
                            <span className="rounded-full bg-[#0E8A5F]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#0B6E4B]">
                              Respectful
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : sessionReview?.buyerSubmitted ? (
                    <div className="mt-5 rounded-2xl bg-[#FFFBEB] p-4 text-xs leading-relaxed text-[#8A631D] ring-1 ring-[#B68938]/20">
                      Your review is cryptographically sealed. Switch to the
                      Advisor tab and submit the advisor&apos;s rating for
                      session{' '}
                      <strong className="font-semibold tabular-nums text-[#141517]">
                        {activeSession.id}
                      </strong>{' '}
                      to reveal both simultaneously.
                    </div>
                  ) : (
                    <form
                      onSubmit={handleSubmitBuyerReview}
                      className="mt-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-1 rounded-full bg-[#F4F2ED] px-3 py-1.5">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <motion.button
                              key={star}
                              type="button"
                              whileTap={{ scale: 0.85 }}
                              onClick={() => setReviewScore(star)}
                              aria-label={`Rate ${star} out of 5`}
                              className="rounded-full p-1 transition-colors hover:bg-white"
                            >
                              <Star
                                className={`h-5 w-5 ${
                                  star <= reviewScore
                                    ? 'fill-[#B68938] text-[#B68938]'
                                    : 'text-[#C6C9CF]'
                                }`}
                              />
                            </motion.button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setReviewAccuratePricing((v) => !v)
                          }
                          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-all ${
                            reviewAccuratePricing
                              ? 'bg-[#0E8A5F]/12 text-[#0B6E4B] ring-1 ring-[#0E8A5F]/25'
                              : 'bg-[#F4F2ED] text-[#686C74]'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                          Accurate Pricing
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setReviewZeroPushiness((v) => !v)
                          }
                          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-all ${
                            reviewZeroPushiness
                              ? 'bg-[#0E8A5F]/12 text-[#0B6E4B] ring-1 ring-[#0E8A5F]/25'
                              : 'bg-[#F4F2ED] text-[#686C74]'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                          Zero Pushiness
                        </button>
                      </div>

                      <div className="flex flex-col gap-2.5 sm:flex-row">
                        <input
                          type="text"
                          dir="auto"
                          value={reviewComment}
                          onChange={(e) => setReviewComment(e.target.value)}
                          placeholder="Share calm, factual feedback on pricing honesty and professionalism..."
                          className="ios-inset flex-1 rounded-full px-4 py-2.5 text-sm text-[#141517] placeholder:text-[#8A8E97] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0E8A5F]/25"
                        />
                        <button
                          type="submit"
                          disabled={submittingReview}
                          className="rounded-full bg-[#141517] px-6 py-2.5 text-xs font-semibold text-white shadow-ios-sm transition-all hover:bg-[#24262C] active:scale-[0.98] disabled:opacity-50"
                        >
                          {submittingReview
                            ? 'Sealing...'
                            : 'Seal Blind Review'}
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              </>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {/* SMART REVEAL KYC iOS MODAL SHEET */}
      <AnimatePresence>
        {showRevealModal && activeSession && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="smart-reveal-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowRevealModal(false)}
            className="fixed inset-0 z-50 flex items-end justify-center bg-[#141517]/35 p-4 backdrop-blur-md sm:items-center"
          >
            <motion.div
              initial={{ opacity: 0, y: 32, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-[32px] bg-white/95 p-6 shadow-ios-lg ring-1 ring-black/[0.08] backdrop-blur-2xl sm:p-7"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2
                    id="smart-reveal-title"
                    className="font-editorial text-2xl font-medium text-[#141517]"
                  >
                    Unlock Smart Reveal
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#686C74]">
                    Legal reservation details are encrypted with AES-256-GCM
                    inside the Privacy Vault only and never written to the Core
                    brokerage database.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRevealModal(false)}
                  aria-label="Close Smart Reveal modal"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.05] text-[#575B63] transition-colors hover:bg-black/[0.1] hover:text-[#141517]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSmartReveal} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="reveal-name"
                    className="block text-xs font-medium text-[#575B63]"
                  >
                    Legal Full Name (for Developer Reservation Contract)
                  </label>
                  <input
                    id="reveal-name"
                    required
                    value={revealLegalName}
                    onChange={(e) => setRevealLegalName(e.target.value)}
                    className="ios-inset mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm text-[#141517] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B68938]/35"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reveal-id"
                    className="block text-xs font-medium text-[#575B63]"
                  >
                    National ID or Passport Number
                  </label>
                  <input
                    id="reveal-id"
                    required
                    value={revealNationalId}
                    onChange={(e) => setRevealNationalId(e.target.value)}
                    className="ios-inset mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm tabular-nums text-[#141517] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B68938]/35"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="reveal-unit"
                      className="block text-xs font-medium text-[#575B63]"
                    >
                      Reserved Unit Code
                    </label>
                    <input
                      id="reveal-unit"
                      required
                      value={revealUnitCode}
                      onChange={(e) => setRevealUnitCode(e.target.value)}
                      className="ios-inset mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm tabular-nums text-[#141517] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B68938]/35"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reveal-price"
                      className="block text-xs font-medium text-[#575B63]"
                    >
                      Agreed Price ({currency})
                    </label>
                    <input
                      id="reveal-price"
                      type="number"
                      required
                      value={revealAgreedPrice}
                      onChange={(e) =>
                        setRevealAgreedPrice(Number(e.target.value))
                      }
                      className="ios-inset mt-1.5 w-full rounded-2xl px-4 py-2.5 text-sm font-medium tabular-nums text-[#141517] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B68938]/35"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowRevealModal(false)}
                    className="rounded-full px-4 py-2.5 text-xs font-semibold text-[#686C74] transition-colors hover:bg-black/[0.04] hover:text-[#141517]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={revealing}
                    className="inline-flex items-center gap-2 rounded-full bg-gradient-to-b from-[#C79A45] to-[#A67929] px-5 py-2.5 text-xs font-semibold text-white shadow-ios-md transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-50"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    {revealing
                      ? 'Issuing Protection Deed...'
                      : 'Confirm Smart Reveal'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ANIMATED iOS MASKED CALL SHEET (Live Waveform & 410 Intercept) */}
      <MaskedCallSheet call={callSheet} onClose={() => setCallSheet(null)} />
    </div>
  );
}
