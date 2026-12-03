# Project VEIL — Phase-1 MVP Shared API Contract

Base URL (dev): `http://localhost:4000/api` (Vite client proxies `/api` -> `http://localhost:4000`)

## Architectural Rules (Strictly Enforced)
1. **Split-Brain Zero-PII Guarantee:** `core_zero_pii.db` NEVER stores phone numbers, real names, emails, or National IDs. Only `blindBuyerId` (`BUY-XXXX`), salted hashes, intent tiers, and behavioral scores live in Core DB.
2. **Encrypted Privacy Vault:** `privacy_vault_encrypted.db` stores AES-256-GCM encrypted MSISDN / Deal-Lock KYC blobs + ephemeral `proxy_routes` with strict TTL and instant `<200ms` Burn-the-Bridge deletion.
3. **Security Controls:** Zod input validation on every write route, Helmet security headers, API rate limiting (`express-rate-limit`), generic user-safe 500 errors, zero PII in logs, `httpOnly` signed role cookies + header demo persona switch only in dev mode (`X-Demo-Actor`).

---

## Core Data Shapes

```ts
export type Market = 'cairo' | 'dubai';
export type IntentTier = 'explorer' | 'silver' | 'gold';
export type BrokerTier = 'standard' | 'pro' | 'elite';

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
  createdAt: string;
}

export interface DemandBrief {
  id: string;
  blindBuyerId: string;
  market: Market;
  district: string;
  unitType: string; // "3BR Apartment", "Townhouse", etc.
  budgetMin: number;
  budgetMax: number;
  currency: 'EGP' | 'AED';
  paymentMode: 'cash' | 'installments' | 'mortgage';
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
  licenseAuthority: 'GOEIC' | 'DLD_RERA' | 'REGA_FAL';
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
  aiAudit: {
    pricePerSqm: number;
    marketMedianPerSqm: number;
    effectiveTotalOutlay: number;
    baitPriceFlag: boolean;
    warnings: string[];
    summary: string;
  };
  status: 'submitted' | 'shortlisted' | 'rejected' | 'accepted';
  createdAt: string;
}

export interface MaskedSession {
  id: string;
  briefId: string;
  blindBuyerId: string;
  brokerId: string;
  brokerName: string;
  agencyName: string;
  proxyDid: string; // e.g. "+20 2 2129 4410" or "+971 4 812 9041"
  status: 'active' | 'burned' | 'revealed';
  ttlExpiresAt: string;
  burnedAt: string | null;
  burnReason: string | null;
  burnLatencyMs: number | null;
  revealedAt: string | null;
  clientProtectionCertId: string | null;
  messages: ChatMessage[];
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

export interface DoubleBlindReview {
  id: string;
  sessionId: string;
  buyerSubmitted: boolean;
  brokerSubmitted: boolean;
  revealed: boolean;
  buyerRating?: { score: number; accuratePricing: boolean; zeroPushiness: boolean; comment: string };
  brokerRating?: { score: number; clearRequirements: boolean; respectful: boolean; comment: string };
}
```

---

## REST Endpoints

### Health & Public Transparency
- `GET /api/health` -> `{ ok: true, splitBrainActive: true, markets: ['cairo', 'dubai'] }`
- `GET /api/public/stats?market=cairo|dubai|all` -> `{ spamCallsBlocked, bridgesBurned, activeVerifiedBrokers, baitFlagsCaught, zeroPiiGuarantee: true, leaderboard: Broker[] }`

### Buyer Onboarding, AI Concierge & BPI
- `POST /api/buyers/onboard` -> body `{ phone, market, quietHours? }` -> stores encrypted phone ONLY in Vault DB, returns `{ buyer: BuyerProfile }` + sets httpOnly session cookie.
- `GET /api/buyers/:blindBuyerId` -> returns `{ buyer, briefs, sessions, viewings }`.
- `POST /api/ai/concierge/parse` -> body `{ message, market }` -> **AI Concierge Agent** parses English/Arabic text into `{ parsedBrief, clarityScore, missingFields, advice, suggestedTier }`.
- `POST /api/buyers/:blindBuyerId/verify-bpi` -> body `{ targetTier: 'silver' | 'gold', budgetBandMin?, budgetBandMax?, proofSource? }` -> simulates card pre-auth hold or zero-retention blind bank check, updates buyer tier & trust score, returns `{ buyer }`.
- `POST /api/buyers/:blindBuyerId/briefs` -> creates Demand Brief, runs **Merit Matcher Agent** to assign top 3 tier-matched brokers, returns `{ brief, matchedBrokers }`.

### Brokers & Blind Proposals
- `GET /api/brokers?market=cairo|dubai` -> returns `{ brokers: Broker[] }`.
- `POST /api/brokers/register` -> body `{ name, agencyName, market, districts, licenseAuthority, licenseNumber }` -> AI Ops Copilot verifies license format & registers broker.
- `GET /api/brokers/:brokerId/feed` -> returns tier-filtered anonymous Demand Briefs (ZERO buyer PII!) + broker's active sessions & proposals.
- `POST /api/proposals` -> body `{ briefId, brokerId, projectName, district, unitType, areaSqm, totalPrice, downPayment, installmentYears, maintenanceFeePct, deliveryYear, notes }` -> runs **AI Proposal Audit Agent** (calculates price/sqm, total outlay, bait-price flag) + **Anti-Leakage Scrubber** on notes, returns `{ proposal }`.
- `GET /api/briefs/:briefId/proposals` -> returns all audited proposals for a brief side-by-side.

### Masked Sessions, Anti-Leakage Chat & Burn the Bridge
- `POST /api/sessions` -> body `{ briefId, brokerId }` -> allocates local pooled proxy DID from Vault (`+20 2...` or `+971 4...`), returns `{ session }`.
- `GET /api/sessions/:sessionId` -> returns `{ session, viewing, review }`.
- `POST /api/sessions/:sessionId/messages` -> body `{ senderRole: 'buyer' | 'broker', body }` -> runs **Real-Time Arabic/English Anti-Leakage Guardian**; redacts contact/WhatsApp/digits before reveal and logs strike if broker violates; returns `{ message, session, complianceStrike }`.
- `POST /api/sessions/:sessionId/call` -> body `{ callerRole: 'buyer' | 'broker' }` -> checks Vault route & quiet hours! If burned, returns **HTTP 410** `{ error: 'This session has expired. Proxy route permanently destroyed.', code: 'BRIDGE_BURNED' }`. If active, returns `{ connected: true, proxyDid, whisper, latencyMs }`.
- `POST /api/sessions/:sessionId/burn` -> body `{ reason }` -> **Burn the Bridge**: permanently deletes proxy route in Vault DB in `<200ms`, locks session, applies broker compliance penalty if reason is abuse/pushy/bait, returns `{ session, burnLatencyMs }`.

### QR Viewing Pass, Smart Reveal (Deal Lock) & Double-Blind Reviews
- `POST /api/sessions/:sessionId/viewings` -> body `{ projectName, scheduledAt }` -> creates QR Viewing Pass.
- `POST /api/viewings/:viewingId/checkin` -> body `{ role: 'buyer' | 'broker', qrToken, priceAccuracyConfirmed? }` -> confirms arrival, releases Silver refundable hold on completion, updates show-up rate & broker accuracy (3 bait strikes -> auto-suspend!).
- `POST /api/sessions/:sessionId/smart-reveal` -> body `{ legalFullName, nationalIdOrPassport, unitCode, agreedPrice }` -> validates KYC input, stores encrypted KYC record ONLY in Vault DB (never Core DB!), issues timestamped **Master Client Protection Certificate** (`CERT-VEIL-...`), calculates developer commission split & unlocks Buyer Closing Perks (`Legal Contract Audit + Snagging Credit`), returns `{ session, certificate }`.
- `POST /api/sessions/:sessionId/reviews` -> body `{ role: 'buyer' | 'broker', score, flags, comment }` -> stores double-blind review; reveals BOTH reviews simultaneously ONLY once both sides submit!

### Internal Ops & Split-Brain Security Audit Console
- `GET /api/ops/overview` -> returns `{ metrics, complianceEvents, certificates, coreDbSample, vaultDbSample, splitBrainVerified: true }` where `coreDbSample` shows live rows proving ZERO PII in Core DB and `vaultDbSample` shows strictly AES-256-GCM ciphertext previews (never plaintext phone numbers!).
- `POST /api/ops/brokers/:brokerId/suspend` -> body `{ suspended: boolean, reason }` -> toggles broker suspension.
