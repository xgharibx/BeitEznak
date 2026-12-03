export type Market = 'cairo' | 'dubai' | 'riyadh';
export type IntentTier = 'explorer' | 'silver' | 'gold';
export type BrokerTier = 'standard' | 'pro' | 'elite';
export type Currency = 'EGP' | 'AED' | 'SAR';
export type PaymentMode = 'cash' | 'installments' | 'mortgage';
export type TransactionType = 'buy' | 'rent' | 'commercial';
export type LicenseAuthority = 'GOEIC' | 'DLD_RERA' | 'REGA_FAL';
export type BuyerAuthMode = 'ghost_key' | 'vault_phone';
export type BrokerPlanKey = 'standard' | 'pro_compliance' | 'elite_desk';

export function currencyForMarket(market: Market): Currency {
  if (market === 'dubai') return 'AED';
  if (market === 'riyadh') return 'SAR';
  return 'EGP';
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

export interface ProposalAuditResult {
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
  aiAudit: ProposalAuditResult;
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

export type ComplianceEventType =
  | 'anti_leakage_redaction'
  | 'bridge_burned'
  | 'bait_price_flag'
  | 'bait_viewing_strike'
  | 'auto_suspension'
  | 'manual_suspension_toggle'
  | 'spam_call_blocked'
  | 'quiet_hours_blocked'
  | 'hold_forfeited';

export interface ComplianceEvent {
  id: string;
  eventType: ComplianceEventType;
  severity: 'low' | 'medium' | 'high' | 'critical';
  market: Market;
  brokerId: string | null;
  sessionId: string | null;
  blindBuyerId: string | null;
  summary: string;
  createdAt: string;
}

export interface ClientProtectionCertificate {
  certId: string;
  sessionId: string;
  briefId: string;
  blindBuyerId: string;
  brokerId: string;
  brokerName: string;
  agencyName: string;
  market: Market;
  unitCode: string;
  agreedPrice: number;
  currency: Currency;
  developerCommissionPct: number;
  developerCommissionAmount: number;
  veilPlatformFeeAmount: number;
  brokerPayoutAmount: number;
  buyerClosingPerks: string[];
  kycStoredInVaultOnly: true;
  retentionYears: number;
  certificateHash: string;
  issuedAt: string;
}

export interface EncryptedBlob {
  iv: string;
  tag: string;
  data: string;
}

export interface ParsedBriefDraft {
  market: Market;
  district: string | null;
  unitType: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  currency: Currency;
  paymentMode: PaymentMode | null;
  downPayment: number | null;
  timelineDays: number | null;
  notes: string;
}

export interface ConciergeParseResult {
  parsedBrief: ParsedBriefDraft;
  clarityScore: number;
  missingFields: string[];
  advice: string;
  suggestedTier: IntentTier;
  engine: 'deterministic' | 'llm_hybrid';
}

export interface AntiLeakageResult {
  cleanedBody: string;
  redacted: boolean;
  reason: string | null;
  severity: 'none' | 'medium' | 'high' | 'critical';
  matchedCategories: string[];
}

export interface LicenseValidationResult {
  valid: boolean;
  authority: LicenseAuthority;
  normalizedNumber: string;
  reason: string;
}

// Phase 3 Embedded Fintech, Closing Escrow/Perks Rail, Agency Radar & Disputes/AML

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
