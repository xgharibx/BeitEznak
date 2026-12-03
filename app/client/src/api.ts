import type {
  Broker,
  BrokerFeedResponse,
  BurnSessionResponse,
  BuyerProfile,
  BuyerWorkspaceResponse,
  ConciergeParseResponse,
  CreateBriefResponse,
  DoubleBlindReview,
  HealthResponse,
  IntentTier,
  LicenseAuthority,
  Market,
  MaskedCallResponse,
  MaskedSession,
  OpsOverviewResponse,
  PaymentMode,
  Proposal,
  PublicStatsResponse,
  SendMessageResponse,
  SessionDetailResponse,
  SmartRevealResponse,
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

interface RequestOptions extends RequestInit {
  demoActor?: string;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { demoActor, headers, ...rest } = options;

  const mergedHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string> | undefined),
  };

  if (demoActor) {
    mergedHeaders['X-Demo-Actor'] = demoActor;
  }

  let res: Response;
  try {
    res = await fetch(path, {
      credentials: 'include',
      ...rest,
      headers: mergedHeaders,
    });
  } catch {
    throw new ApiError(
      'Unable to reach the VEIL API server at localhost:4000. Verify the backend is running.',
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
      { demoActor: `buyer:${blindBuyerId}` },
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
        demoActor: `buyer:${blindBuyerId}`,
      },
    );
  },

  createBuyerBrief(
    blindBuyerId: string,
    body: {
      market?: Market;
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
        demoActor: `buyer:${blindBuyerId}`,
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
      { demoActor: `broker:${brokerId}` },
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
      demoActor: `broker:${body.brokerId}`,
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
    return request<OpsOverviewResponse>('/api/ops/overview', {
      demoActor: 'ops:admin',
    });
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
        demoActor: 'ops:admin',
      },
    );
  },
};
