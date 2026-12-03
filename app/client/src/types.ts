export type Market = 'cairo' | 'dubai' | 'riyadh';
export type Currency = 'EGP' | 'AED' | 'SAR';
export type TransactionType = 'buy' | 'rent' | 'commercial';
export type IntentTier = 'explorer' | 'silver' | 'gold';
export type BrokerTier = 'standard' | 'pro' | 'elite';
export type LicenseAuthority = 'GOEIC' | 'DLD_RERA' | 'REGA_FAL';
export type PaymentMode = 'cash' | 'installments' | 'mortgage';
export type AuthRole = 'public' | 'buyer' | 'broker' | 'developer' | 'ops';
export type BuyerAuthMode = 'ghost_key' | 'vault_phone';
export type BrokerPlanKey = 'standard' | 'pro_compliance' | 'elite_desk';

export interface OpsOfficerProfile {
  id: string;
  name: string;
  clearance: string;
}

export interface DeveloperPartnerProfile {
  id: string;
  name: string;
  market: Market;
  tier: string;
}

export interface AuthMeResponse {
  authenticated: boolean;
  role: AuthRole;
  actorId: string | null;
  profile: BuyerProfile | Broker | DeveloperPartnerProfile | OpsOfficerProfile | null;
  demoMode: boolean;
}

export interface BuyerProfile {
  blindBuyerId: string; // e.g. "BUY-4821"
  market: Market;
  intentTier: IntentTier;
  trustScore: number; // 0-100
  showUpRate: number; // 0-100
  holdStatus: 'none' | 'pre_authorized' | 'released' | 'forfeited';
  holdAmountDisplay: string | null;
  financialBadge: string | null; // e.g. "Budget Band Verified: EGP 12M-16M"
  quietHours: { start: string; end: string };
  ghostMode: boolean;
  authMode?: BuyerAuthMode;
  pausedHunt?: boolean;
  referralCode?: string;
  referredByCode?: string | null;
  referralBonusCredit?: string | null;
  createdAt: string;
}

export interface BuyerReferralResponse {
  referralCode: string;
  referralsCount: number;
  referredByCode: string | null;
  bonusCredit: string | null;
  rewardSummary: string;
}

export interface BrokerSubscription {
  brokerId: string;
  planKey: BrokerPlanKey;
  planLabel: string;
  monthlyFee: number;
  currency: Currency;
  maskedMinutesIncluded: number;
  status: 'active';
  updatedAt: string;
}

export interface BrokerPlanOption {
  planKey: BrokerPlanKey;
  planLabel: string;
  monthlyFee: number;
  currency: Currency;
  maskedMinutesIncluded: number;
  features: string[];
}

export interface CommissionAdvance {
  id: string;
  certId: string;
  brokerId: string;
  market: Market;
  currency: Currency;
  grossBrokerPayout: number;
  advancePct: number;
  advanceAmount: number;
  factoringFeeAmount: number;
  netDisbursementAmount: number;
  status: 'approved_48h';
  requestedAt: string;
}

export interface BrokerBillingResponse {
  broker: Broker;
  subscription: BrokerSubscription;
  availablePlans: BrokerPlanOption[];
  certificates: ClientProtectionCertificate[];
  advances: CommissionAdvance[];
  totals: {
    currency: Currency;
    protectedGrossPayout: number;
    advancedTotal: number;
    eligibleForAdvanceCount: number;
  };
}

export interface DeveloperInventoryItem {
  id: string;
  developerName: string;
  projectName: string;
  market: Market;
  district: string;
  unitType: string;
  areaSqm: number;
  officialPrice: number;
  currency: Currency;
  minDownPaymentPct: number;
  maxInstallmentYears: number;
  deliveryYear: number;
  unitsAvailable: number;
  verifiedAt: string;
}

export interface DemandHeatmapCluster {
  market: Market;
  district: string;
  unitType: string;
  currency: Currency;
  activeBriefsCount: number;
  goldCount: number;
  silverCount: number;
  explorerCount: number;
  avgBudgetMin: number;
  avgBudgetMax: number;
  totalBuyingPower: number;
  dominantPaymentMode: PaymentMode;
  avgTimelineDays: number;
  avgClarityScore: number;
  zeroPhoneSharePct: number;
}

export interface DeveloperHeatmapResponse {
  market: Market | 'all';
  zeroPiiVerified: boolean;
  summary: {
    totalActiveBriefs: number;
    goldSharePct: number;
    verifiedIntentSharePct: number;
    zeroPhoneAdoptionPct: number;
    clustersCount: number;
  };
  clusters: DemandHeatmapCluster[];
}

export interface DemandBrief {
  id: string;
  blindBuyerId: string;
  market: Market;
  transactionType?: TransactionType;
  district: string;
  unitType: string;
  budgetMin: number;
  budgetMax: number;
  currency: Currency;
  paymentMode: PaymentMode;
  downPayment: number;
  timelineDays: number;
  notes: string;
  clarityScore: number; // 0-100 from AI Concierge
  intentTier: IntentTier;
  buyerTrustScore: number;
  financialBadge: string | null;
  status: 'open' | 'matched' | 'viewing' | 'revealed' | 'closed';
  matchedBrokerIds: string[];
  createdAt: string;
}

export interface Broker {
  id: string;
  name: string;
  agencyName: string;
  market: Market;
  districts: string[];
  licenseAuthority: LicenseAuthority;
  licenseNumber: string;
  licenseVerified: boolean;
  tier: BrokerTier;
  meritScore: number; // 0-100
  responseSlaMinutes: number;
  accuracyRate: number; // 0-100
  closedDeals: number;
  complianceStrikes: number;
  suspended: boolean;
}

export interface ProposalAiAudit {
  pricePerSqm: number;
  marketMedianPerSqm: number;
  effectiveTotalOutlay: number;
  baitPriceFlag: boolean;
  warnings: string[];
  summary: string;
}

export interface Proposal {
  id: string;
  briefId: string;
  brokerId: string;
  brokerName: string;
  agencyName: string;
  brokerTier: BrokerTier;
  brokerMeritScore: number;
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
  aiAudit: ProposalAiAudit;
  status: 'submitted' | 'shortlisted' | 'rejected' | 'accepted';
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  senderRole: 'buyer' | 'broker' | 'system';
  senderLabel: string;
  body: string;
  redacted: boolean;
  redactionReason: string | null;
  createdAt: string;
}

export interface MaskedSession {
  id: string;
  briefId: string;
  blindBuyerId: string;
  brokerId: string;
  brokerName: string;
  agencyName: string;
  proxyDid: string;
  status: 'active' | 'burned' | 'revealed';
  ttlExpiresAt: string;
  burnedAt: string | null;
  burnReason: string | null;
  burnLatencyMs: number | null;
  revealedAt: string | null;
  clientProtectionCertId: string | null;
  messages: ChatMessage[];
}

export interface Viewing {
  id: string;
  sessionId: string;
  briefId: string;
  blindBuyerId: string;
  brokerId: string;
  projectName: string;
  scheduledAt: string;
  qrToken: string;
  checkedInBuyer: boolean;
  checkedInBroker: boolean;
  priceAccuracyConfirmed: boolean | null;
  status: 'scheduled' | 'completed' | 'no_show';
}

export interface BuyerReviewRating {
  score: number;
  accuratePricing: boolean;
  zeroPushiness: boolean;
  comment: string;
}

export interface BrokerReviewRating {
  score: number;
  clearRequirements: boolean;
  respectful: boolean;
  comment: string;
}

export interface DoubleBlindReview {
  id: string;
  sessionId: string;
  buyerSubmitted: boolean;
  brokerSubmitted: boolean;
  revealed: boolean;
  buyerRating?: BuyerReviewRating;
  brokerRating?: BrokerReviewRating;
}

// REST Response & Request DTOs

export interface HealthResponse {
  ok: boolean;
  splitBrainActive: boolean;
  markets: Market[];
}

export interface PublicStatsResponse {
  spamCallsBlocked: number;
  bridgesBurned: number;
  activeVerifiedBrokers: number;
  baitFlagsCaught: number;
  zeroPiiGuarantee: boolean;
  leaderboard: Broker[];
}

export interface BuyerWorkspaceResponse {
  buyer: BuyerProfile;
  briefs: DemandBrief[];
  sessions: MaskedSession[];
  viewings: Viewing[];
}

export interface ParsedConciergeBrief {
  market?: Market;
  district: string | null;
  unitType: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  currency?: Currency;
  paymentMode: PaymentMode | null;
  downPayment: number | null;
  timelineDays: number | null;
  notes: string;
}

export interface ConciergeParseResponse {
  parsedBrief: ParsedConciergeBrief;
  clarityScore: number;
  missingFields: string[];
  advice: string;
  suggestedTier: IntentTier;
  engine?: 'deterministic' | 'llm_hybrid';
}

export interface CreateBriefResponse {
  brief: DemandBrief;
  matchedBrokers: Broker[];
}

export interface BrokerFeedResponse {
  broker?: Broker;
  briefs: DemandBrief[];
  sessions: MaskedSession[];
  proposals: Proposal[];
}

export interface SessionDetailResponse {
  session: MaskedSession;
  viewing: Viewing | null;
  review: DoubleBlindReview | null;
  escrowEoi?: EscrowEoiReservation | null;
  disputes?: DisputeCase[];
}

export interface SendMessageResponse {
  message: ChatMessage;
  session: MaskedSession;
  complianceStrike: boolean;
}

export interface MaskedCallResponse {
  connected: boolean;
  proxyDid: string;
  channelMode?: 'in_app_webrtc' | 'carrier_pstn_masked';
  whisper: string;
  latencyMs: number;
  error?: string;
  code?: string;
}

export interface BurnSessionResponse {
  session: MaskedSession;
  burnLatencyMs: number;
}

export interface ClientProtectionCertificate {
  certId?: string;
  id?: string;
  certificateId?: string;
  sessionId?: string;
  briefId?: string;
  blindBuyerId?: string;
  brokerId?: string;
  brokerName?: string;
  agencyName?: string;
  market?: Market;
  unitCode?: string;
  projectName?: string;
  agreedPrice?: number;
  currency?: Currency;
  developerCommissionPct?: number;
  developerCommissionAmount?: number;
  veilPlatformFeeAmount?: number;
  brokerPayoutAmount?: number;
  grossCommission?: number;
  platformShare?: number;
  platformNetCommission?: number;
  brokerShare?: number;
  buyerClosingPerks?: string[];
  buyerPerks?: string[] | string;
  perks?: string[] | string;
  kycStoredInVaultOnly?: boolean;
  retentionYears?: number;
  certificateHash?: string;
  issuedAt?: string;
  createdAt?: string;
  kycVaultRef?: string;
  [key: string]: unknown;
}

export interface SmartRevealResponse {
  session: MaskedSession;
  certificate: ClientProtectionCertificate;
}

export interface ComplianceEventRecord {
  id?: string;
  type?: string;
  eventType?: string;
  severity?: string;
  market?: Market;
  sessionId?: string | null;
  brokerId?: string | null;
  brokerName?: string | null;
  blindBuyerId?: string | null;
  summary?: string;
  reason?: string;
  details?: string;
  description?: string;
  createdAt?: string;
  timestamp?: string;
  [key: string]: unknown;
}

export interface OpsOverviewResponse {
  metrics: Record<string, number | string | boolean>;
  complianceEvents: ComplianceEventRecord[];
  certificates: ClientProtectionCertificate[];
  disputes?: DisputeCase[];
  amlQueue?: AmlScreeningRecord[];
  coreDbSample: unknown;
  vaultDbSample: unknown;
  splitBrainVerified: boolean;
}

export interface MortgageOfferQuote {
  bankCode: string;
  bankName: string;
  productName: string;
  currency: Currency;
  maxLoanAmount: number;
  maxPropertyBudget: number;
  rateAprPct: number;
  monthlyPayment: number;
  tenorYears: number;
  ltvPct: number;
  originationCommissionEstimate: number;
  shariaCompliant: boolean;
}

export interface MortgagePreApproval {
  id: string;
  blindBuyerId: string;
  market: Market;
  currency: Currency;
  bankCode: string;
  bankName: string;
  productName: string;
  maxApprovedBudget: number;
  monthlyPaymentEstimate: number;
  rateAprPct: number;
  tenorYears: number;
  originationCommissionEstimate: number;
  badgeLabel: string;
  status: 'active';
  issuedAt: string;
}

export interface EscrowEoiReservation {
  id: string;
  certId: string;
  sessionId: string;
  blindBuyerId: string;
  brokerId: string;
  market: Market;
  currency: Currency;
  unitCode: string;
  reservationAmount: number;
  status: 'escrow_locked' | 'legal_audit_active' | 'developer_allocated';
  legalAuditRequested: boolean;
  snaggingVoucherCode: string;
  createdAt: string;
  updatedAt: string;
}

export type DisputeCategory =
  | 'bait_pricing'
  | 'off_platform_poaching'
  | 'viewing_no_show'
  | 'commission_dispute';

export type DisputeStatus =
  | 'open'
  | 'resolved_buyer_favor'
  | 'resolved_broker_favor'
  | 'penalty_applied';

export interface DisputeCase {
  id: string;
  sessionId: string;
  market: Market;
  openedByRole: 'buyer' | 'broker';
  blindBuyerId: string;
  brokerId: string;
  category: DisputeCategory;
  summary: string;
  status: DisputeStatus;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface AmlScreeningRecord {
  certId: string;
  sessionId: string;
  blindBuyerId: string;
  market: Market;
  agreedPrice: number;
  currency: Currency;
  pepStatus: 'cleared';
  sanctionsStatus: 'cleared';
  regulatorFiling: 'Egypt FRA / EMLCU' | 'UAE GoAML DNFBP' | 'KSA SAFIU / REGA';
  retentionYears: number;
  screenedAt: string;
}

export interface AgencyComplianceSummary {
  agencyName: string;
  market: Market;
  regulatorName: string;
  activeAdvisorsCount: number;
  avgMeritScore: number;
  avgAccuracyRate: number;
  avgResponseSlaMinutes: number;
  totalAgencyStrikes: number;
  fineRiskGrade: 'LOW' | 'ELEVATED' | 'CRITICAL';
  totalClosedDeals: number;
}
