import type {
  AgencyComplianceSummary,
  AuthMeResponse,
  Broker,
  BrokerBillingResponse,
  BrokerFeedResponse,
  BrokerPlanKey,
  BrokerSubscription,
  BrokerTier,
  BurnSessionResponse,
  BuyerProfile,
  BuyerReferralResponse,
  BuyerWorkspaceResponse,
  CommissionAdvance,
  ConciergeParseResponse,
  CreateBriefResponse,
  DeveloperHeatmapResponse,
  DeveloperInventoryItem,
  DisputeCase,
  DisputeCategory,
  DisputeStatus,
  DoubleBlindReview,
  EscrowEoiReservation,
  HealthResponse,
  IntentTier,
  LicenseAuthority,
  Market,
  MaskedCallResponse,
  MaskedSession,
  MortgageOfferQuote,
  MortgagePreApproval,
  OpsOverviewResponse,
  PaymentMode,
  Proposal,
  PublicStatsResponse,
  SendMessageResponse,
  SessionDetailResponse,
  SmartRevealResponse,
  TransactionType,
  Viewing,
} from './types';

export class ApiError extends Error {
  status: number;
  code?: string;
  payload?: unknown;

  constructor(message: string, status: number, code?: string, payload?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const { headers, ...rest } = options;

  const mergedHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string> | undefined),
  };

  let res: Response;
  try {
    res = await fetch(path, {
      credentials: 'include',
      ...rest,
      headers: mergedHeaders,
    });
  } catch {
    throw new ApiError(
      'Unable to reach the BeitEznak server. Please check your connection and try again.',
      0,
      'NETWORK_ERROR',
    );
  }

  const contentType = res.headers.get('content-type') ?? '';
  let data: unknown = null;
  if (contentType.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else {
    const text = await res.text();
    data = text ? { error: text } : null;
  }

  if (!res.ok) {
    const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    const msg =
      (typeof obj.error === 'string' && obj.error) ||
      (typeof obj.message === 'string' && obj.message) ||
      `Request failed with status ${res.status}`;
    const code = typeof obj.code === 'string' ? obj.code : undefined;
    throw new ApiError(msg, res.status, code, data);
  }

  return data as T;
}

export const api = {
  // Authentication & Role Sessions (Signed httpOnly Cookies)
  getMe(): Promise<AuthMeResponse> {
    return request<AuthMeResponse>('/api/auth/me');
  },

  requestBuyerOtp(body: {
    phone: string;
    market: Market;
  }): Promise<{ ok: boolean; expiresInSeconds: number; demoOtpHint?: string }> {
    return request<{ ok: boolean; expiresInSeconds: number; demoOtpHint?: string }>(
      '/api/auth/buyer/request-otp',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  verifyBuyerOtp(body: {
    phone: string;
    market: Market;
    otp: string;
    quietHours?: { start: string; end: string };
  }): Promise<AuthMeResponse & { buyer: BuyerProfile; isNew: boolean }> {
    return request<AuthMeResponse & { buyer: BuyerProfile; isNew: boolean }>(
      '/api/auth/buyer/verify-otp',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  ghostMintBuyer(body: {
    market: Market;
    quietHours?: { start: string; end: string };
    referralCode?: string;
  }): Promise<
    AuthMeResponse & {
      buyer: BuyerProfile;
      recoveryKey: string;
      zeroPhoneGuarantee: boolean;
      isNew: boolean;
    }
  > {
    return request<
      AuthMeResponse & {
        buyer: BuyerProfile;
        recoveryKey: string;
        zeroPhoneGuarantee: boolean;
        isNew: boolean;
      }
    >('/api/auth/buyer/ghost-mint', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  ghostLoginBuyer(body: {
    recoveryKey: string;
  }): Promise<AuthMeResponse & { buyer: BuyerProfile; zeroPhoneGuarantee: boolean }> {
    return request<AuthMeResponse & { buyer: BuyerProfile; zeroPhoneGuarantee: boolean }>(
      '/api/auth/buyer/ghost-login',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  demoBuyerLogin(
    market: Market,
    mode?: 'phone' | 'ghost',
  ): Promise<AuthMeResponse & { buyer: BuyerProfile }> {
    return request<AuthMeResponse & { buyer: BuyerProfile }>('/api/auth/buyer/demo', {
      method: 'POST',
      body: JSON.stringify({ market, ...(mode ? { mode } : {}) }),
    });
  },

  developerLogin(body: { partnerCode: string }): Promise<AuthMeResponse> {
    return request<AuthMeResponse>('/api/auth/developer/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  demoDeveloperLogin(market: Market): Promise<AuthMeResponse> {
    return request<AuthMeResponse>('/api/auth/developer/demo', {
      method: 'POST',
      body: JSON.stringify({ market }),
    });
  },

  brokerLogin(body: {
    licenseNumber: string;
    passcode?: string;
  }): Promise<AuthMeResponse & { broker: Broker }> {
    return request<AuthMeResponse & { broker: Broker }>('/api/auth/broker/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  demoBrokerLogin(
    market: Market,
    tier?: BrokerTier,
  ): Promise<AuthMeResponse & { broker: Broker }> {
    return request<AuthMeResponse & { broker: Broker }>('/api/auth/broker/demo', {
      method: 'POST',
      body: JSON.stringify({ market, ...(tier ? { tier } : {}) }),
    });
  },

  opsLogin(body: { passkey: string }): Promise<AuthMeResponse> {
    return request<AuthMeResponse>('/api/auth/ops/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  logout(): Promise<{ ok: boolean; authenticated: false; role: 'public' }> {
    return request<{ ok: boolean; authenticated: false; role: 'public' }>('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  // Health & Public Transparency
  getHealth(): Promise<HealthResponse> {
    return request<HealthResponse>('/api/health');
  },

  getPublicStats(market: Market | 'all' = 'all'): Promise<PublicStatsResponse> {
    return request<PublicStatsResponse>(`/api/public/stats?market=${encodeURIComponent(market)}`);
  },

  // Buyer Onboarding, AI Concierge & BPI
  onboardBuyer(body: {
    phone: string;
    market: Market;
    quietHours?: { start: string; end: string };
  }): Promise<{ buyer: BuyerProfile }> {
    return request<{ buyer: BuyerProfile }>('/api/buyers/onboard', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  getBuyerWorkspace(blindBuyerId: string): Promise<BuyerWorkspaceResponse> {
    return request<BuyerWorkspaceResponse>(
      `/api/buyers/${encodeURIComponent(blindBuyerId)}`,
    );
  },

  parseConciergeBrief(body: { message: string; market: Market }): Promise<ConciergeParseResponse> {
    return request<ConciergeParseResponse>('/api/ai/concierge/parse', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  verifyBuyerBpi(
    blindBuyerId: string,
    body: {
      targetTier: Exclude<IntentTier, 'explorer'>;
      budgetBandMin?: number;
      budgetBandMax?: number;
      proofSource?: string;
    },
  ): Promise<{ buyer: BuyerProfile }> {
    return request<{ buyer: BuyerProfile }>(
      `/api/buyers/${encodeURIComponent(blindBuyerId)}/verify-bpi`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  createBuyerBrief(
    blindBuyerId: string,
    body: {
      market?: Market;
      transactionType?: TransactionType;
      district: string;
      unitType: string;
      budgetMin: number;
      budgetMax: number;
      paymentMode: PaymentMode;
      downPayment: number;
      timelineDays: number;
      notes: string;
      clarityScore?: number;
    },
  ): Promise<CreateBriefResponse> {
    return request<CreateBriefResponse>(
      `/api/buyers/${encodeURIComponent(blindBuyerId)}/briefs`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  // Brokers & Blind Proposals
  getBrokers(market?: Market): Promise<{ brokers: Broker[] }> {
    const qs = market ? `?market=${encodeURIComponent(market)}` : '';
    return request<{ brokers: Broker[] }>(`/api/brokers${qs}`);
  },

  registerBroker(body: {
    name: string;
    agencyName: string;
    market: Market;
    districts: string[];
    licenseAuthority: LicenseAuthority;
    licenseNumber: string;
  }): Promise<{ broker: Broker }> {
    return request<{ broker: Broker }>('/api/brokers/register', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  async getBrokerFeed(brokerId: string): Promise<BrokerFeedResponse> {
    const raw = await request<Record<string, unknown>>(
      `/api/brokers/${encodeURIComponent(brokerId)}/feed`,
    );
    return {
      broker: raw.broker as Broker | undefined,
      briefs: (raw.briefs ?? raw.feed ?? []) as BrokerFeedResponse['briefs'],
      sessions: (raw.sessions ?? []) as BrokerFeedResponse['sessions'],
      proposals: (raw.proposals ?? []) as BrokerFeedResponse['proposals'],
    };
  },

  submitProposal(body: {
    briefId: string;
    brokerId: string;
    projectName: string;
    district: string;
    unitType: string;
    areaSqm: number;
    totalPrice: number;
    downPayment: number;
    installmentYears: number;
    maintenanceFeePct: number;
    deliveryYear: number;
    notes: string;
  }): Promise<{ proposal: Proposal; notesRedacted?: boolean; complianceStrike?: boolean }> {
    return request<{ proposal: Proposal; notesRedacted?: boolean; complianceStrike?: boolean }>('/api/proposals', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  async getBriefProposals(briefId: string): Promise<Proposal[]> {
    const raw = await request<Proposal[] | { proposals: Proposal[] }>(
      `/api/briefs/${encodeURIComponent(briefId)}/proposals`,
    );
    if (Array.isArray(raw)) return raw;
    return raw.proposals ?? [];
  },

  // Masked Sessions, Anti-Leakage Chat & Burn the Bridge
  createSession(body: { briefId: string; brokerId: string }): Promise<{ session: MaskedSession }> {
    return request<{ session: MaskedSession }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  getSessionDetail(sessionId: string): Promise<SessionDetailResponse> {
    return request<SessionDetailResponse>(`/api/sessions/${encodeURIComponent(sessionId)}`);
  },

  sendSessionMessage(
    sessionId: string,
    body: { senderRole: 'buyer' | 'broker'; body: string },
  ): Promise<SendMessageResponse> {
    return request<SendMessageResponse>(
      `/api/sessions/${encodeURIComponent(sessionId)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  placeMaskedCall(
    sessionId: string,
    body: { callerRole: 'buyer' | 'broker' },
  ): Promise<MaskedCallResponse> {
    return request<MaskedCallResponse>(
      `/api/sessions/${encodeURIComponent(sessionId)}/call`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  burnSession(sessionId: string, body: { reason: string }): Promise<BurnSessionResponse> {
    return request<BurnSessionResponse>(
      `/api/sessions/${encodeURIComponent(sessionId)}/burn`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  // QR Viewing Pass, Smart Reveal & Double-Blind Reviews
  scheduleViewing(
    sessionId: string,
    body: { projectName: string; scheduledAt: string },
  ): Promise<{ viewing: Viewing }> {
    return request<{ viewing: Viewing }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/viewings`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  checkinViewing(
    viewingId: string,
    body: { role: 'buyer' | 'broker'; qrToken: string; priceAccuracyConfirmed?: boolean },
  ): Promise<{
    viewing: Viewing;
    buyer?: BuyerProfile | null;
    broker?: Broker | null;
    holdReleased?: boolean;
    brokerAutoSuspended?: boolean;
  }> {
    return request<{
      viewing: Viewing;
      buyer?: BuyerProfile | null;
      broker?: Broker | null;
      holdReleased?: boolean;
      brokerAutoSuspended?: boolean;
    }>(
      `/api/viewings/${encodeURIComponent(viewingId)}/checkin`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  smartReveal(
    sessionId: string,
    body: {
      legalFullName: string;
      nationalIdOrPassport: string;
      unitCode: string;
      agreedPrice: number;
    },
  ): Promise<SmartRevealResponse> {
    return request<SmartRevealResponse>(
      `/api/sessions/${encodeURIComponent(sessionId)}/smart-reveal`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  submitReview(
    sessionId: string,
    body: {
      role: 'buyer' | 'broker';
      score: number;
      flags: Record<string, boolean>;
      comment: string;
    },
  ): Promise<{ review: DoubleBlindReview }> {
    return request<{ review: DoubleBlindReview }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/reviews`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  // Ops & Split-Brain Audit Console
  getOpsOverview(): Promise<OpsOverviewResponse> {
    return request<OpsOverviewResponse>('/api/ops/overview');
  },

  toggleBrokerSuspension(
    brokerId: string,
    body: { suspended: boolean; reason: string },
  ): Promise<{ broker: Broker }> {
    return request<{ broker: Broker }>(
      `/api/ops/brokers/${encodeURIComponent(brokerId)}/suspend`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  // Phase 2: Buyer Privacy, Optional Phone Linking, Referrals & Proposal Decisions
  updateBuyerPrivacy(
    blindBuyerId: string,
    body: { pausedHunt?: boolean; quietHours?: { start: string; end: string } },
  ): Promise<{ buyer: BuyerProfile }> {
    return request<{ buyer: BuyerProfile }>(
      `/api/buyers/${encodeURIComponent(blindBuyerId)}/privacy`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    );
  },

  linkBuyerPhone(
    blindBuyerId: string,
    body: { phone: string },
  ): Promise<{ buyer: BuyerProfile; carrierPstnReady: boolean }> {
    return request<{ buyer: BuyerProfile; carrierPstnReady: boolean }>(
      `/api/buyers/${encodeURIComponent(blindBuyerId)}/link-phone`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  getBuyerReferrals(blindBuyerId: string): Promise<BuyerReferralResponse> {
    return request<BuyerReferralResponse>(
      `/api/buyers/${encodeURIComponent(blindBuyerId)}/referrals`,
    );
  },

  redeemBuyerReferral(
    blindBuyerId: string,
    body: { code: string },
  ): Promise<{ buyer: BuyerProfile; bonusCredit: string }> {
    return request<{ buyer: BuyerProfile; bonusCredit: string }>(
      `/api/buyers/${encodeURIComponent(blindBuyerId)}/referrals/redeem`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  decideProposal(
    proposalId: string,
    body: { decision: 'shortlisted' | 'rejected'; burnSessionIfOpen?: boolean },
  ): Promise<{ proposal: Proposal; burnedSessionId: string | null }> {
    return request<{ proposal: Proposal; burnedSessionId: string | null }>(
      `/api/proposals/${encodeURIComponent(proposalId)}/decision`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  // Phase 2: Broker Compliance SaaS Billing & 48h Commission Advance Wallet
  getBrokerBilling(brokerId: string): Promise<BrokerBillingResponse> {
    return request<BrokerBillingResponse>(
      `/api/brokers/${encodeURIComponent(brokerId)}/billing`,
    );
  },

  updateBrokerPlan(
    brokerId: string,
    body: { planKey: BrokerPlanKey },
  ): Promise<{ subscription: BrokerSubscription }> {
    return request<{ subscription: BrokerSubscription }>(
      `/api/brokers/${encodeURIComponent(brokerId)}/billing/plan`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  requestCommissionAdvance(
    brokerId: string,
    certId: string,
  ): Promise<{ advance: CommissionAdvance }> {
    return request<{ advance: CommissionAdvance }>(
      `/api/brokers/${encodeURIComponent(brokerId)}/payouts/${encodeURIComponent(certId)}/advance`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    );
  },

  // Phase 2: Zero-PII Developer Demand Intelligence Heatmap & Primary Inventory
  getDeveloperHeatmap(market: Market | 'all' = 'all'): Promise<DeveloperHeatmapResponse> {
    return request<DeveloperHeatmapResponse>(
      `/api/developer/demand-heatmap?market=${encodeURIComponent(market)}`,
    );
  },

  getDeveloperInventory(
    market: Market | 'all' = 'all',
  ): Promise<{ inventory: DeveloperInventoryItem[] }> {
    return request<{ inventory: DeveloperInventoryItem[] }>(
      `/api/developer/inventory?market=${encodeURIComponent(market)}`,
    );
  },

  publishDeveloperInventory(body: {
    developerName: string;
    projectName: string;
    market: Market;
    district: string;
    unitType: string;
    areaSqm: number;
    officialPrice: number;
    minDownPaymentPct: number;
    maxInstallmentYears: number;
    deliveryYear: number;
    unitsAvailable: number;
  }): Promise<{ item: DeveloperInventoryItem }> {
    return request<{ item: DeveloperInventoryItem }>('/api/developer/inventory', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  // Phase 3: Embedded Blind Mortgage Pre-Qualification (Auto-Gold)
  quoteBlindMortgage(
    blindBuyerId: string,
    body: {
      monthlyIncome: number;
      monthlyDebt: number;
      downPayment: number;
      tenorYears: number;
      employmentType: 'salaried' | 'business_owner' | 'expat_investor';
    },
  ): Promise<{
    market: Market;
    currency: 'EGP' | 'AED' | 'SAR';
    zeroPiiAttestation: true;
    quotes: MortgageOfferQuote[];
    existingPreApprovals: MortgagePreApproval[];
  }> {
    return request(`/api/buyers/${encodeURIComponent(blindBuyerId)}/mortgage/quote`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  acceptBlindMortgage(
    blindBuyerId: string,
    body: {
      monthlyIncome: number;
      monthlyDebt: number;
      downPayment: number;
      tenorYears: number;
      employmentType: 'salaried' | 'business_owner' | 'expat_investor';
      bankCode: string;
    },
  ): Promise<{ preApproval: MortgagePreApproval; buyer: BuyerProfile }> {
    return request(`/api/buyers/${encodeURIComponent(blindBuyerId)}/mortgage/accept`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  // Phase 3: Protected Escrow EOI Reservation & Buyer Closing Perks Wallet
  createEscrowEoi(
    sessionId: string,
    body: { reservationAmount: number; requestLegalAudit?: boolean },
  ): Promise<{ escrowEoi: EscrowEoiReservation }> {
    return request(`/api/sessions/${encodeURIComponent(sessionId)}/escrow-eoi`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  updateEscrowEoi(
    sessionId: string,
    body: {
      status?: 'escrow_locked' | 'legal_audit_active' | 'developer_allocated';
      legalAuditRequested?: boolean;
    },
  ): Promise<{ escrowEoi: EscrowEoiReservation }> {
    return request(`/api/sessions/${encodeURIComponent(sessionId)}/escrow-eoi`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  // Phase 3: Disputes Escalation & Ops Arbitration
  openSessionDispute(
    sessionId: string,
    body: { category: DisputeCategory; summary: string },
  ): Promise<{ dispute: DisputeCase }> {
    return request(`/api/sessions/${encodeURIComponent(sessionId)}/disputes`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  resolveOpsDispute(
    disputeId: string,
    body: { status: Exclude<DisputeStatus, 'open'>; resolutionNote: string },
  ): Promise<{ dispute: DisputeCase }> {
    return request(`/api/ops/disputes/${encodeURIComponent(disputeId)}/resolve`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  // Phase 3: Broker 1-Click Developer Inventory Oracle Pull & Agency Compliance Radar
  getBrokerOracleInventory(
    brokerId: string,
  ): Promise<{ market: Market; inventory: DeveloperInventoryItem[] }> {
    return request(`/api/brokers/${encodeURIComponent(brokerId)}/oracle-inventory`);
  },

  getBrokerAgencyRadar(brokerId: string): Promise<{ agencyRadar: AgencyComplianceSummary }> {
    return request(`/api/brokers/${encodeURIComponent(brokerId)}/agency-radar`);
  },
};
