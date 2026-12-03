# 03. Technical, Telecom & Privacy Engineering Architecture

> **Engineering Mandate:** Deliver mathematically enforced identity separation ("Split-Brain Ephemeral Privacy"), carrier-legal voice masking across restricted MENA and global markets, and real-time anti-circumvention detection—at sustainable unit economics.

---

## 1. High-Level System Architecture

```mermaid
flowchart LR
    subgraph Clients["Client Layer"]
        BApp["Buyer App (iOS / Android / Web)"]
        AgApp["Broker App & Agency Console"]
        DevWeb["Developer & Internal Ops Portals"]
    end

    subgraph Edge["API Gateway & Zero-Trust Edge"]
        WAF["WAF + Rate Limiter + Passkey/JWT Auth"]
    end

    subgraph Core["Core Marketplace Plane (ZERO BUYER PII)"]
        Match["Matching & Merit Routing Engine"]
        Brief["Demand Brief & Proposal Service"]
        Rep["Double-Blind Reputation Service"]
        Leak["AI Anti-Leakage & NLP Scrubber"]
        Escrow["Commitment Hold & Commission Ledger"]
        CoreDB[("Core PostgreSQL (Pseudonymous UUIDs Only)")]
    end

    subgraph Vault["Isolated Identity Vault (HSM / KMS Encrypted)"]
        VaultSvc["Ephemeral Token & Mapping Service"]
        VaultRedis[("Redis TTL Ephemeral Store")]
        KYCSvc["Deal-Lock KYC / AML Adapter (Sumsub/Onfido)"]
    end

    subgraph Comms["Hybrid Communications Plane"]
        Chat["Encrypted In-App Chat (WebSocket)"]
        MENA["MENA Carrier PSTN Masking (Cequens / Unifonic / Local SIP)"]
        Global["Global WebRTC + PSTN (LiveKit / Telnyx / Twilio)"]
    end

    BApp --> WAF
    AgApp --> WAF
    DevWeb --> WAF
    WAF --> Match & Brief & Rep & Chat
    Match & Brief & Rep --> CoreDB
    Chat --> Leak
    Brief --> Escrow
    WAF -. "Blind Session Token" .-> VaultSvc
    VaultSvc --> VaultRedis
    VaultSvc --> MENA & Global
    Escrow -. "Explicit Buyer Reveal Only" .-> KYCSvc
```

---

## 2. The "Split-Brain" Ephemeral Privacy Vault (Solving the Zero-DB Requirement Honestly)

The founder's instinct—*"don't put anything related to the client in the database unless they want to complete the deal"*—is a killer consumer value proposition. However, **naive zero-database storage breaks three hard realities**:
1. You must prevent duplicate fake accounts & spam abuse.
2. You must persist a buyer's earned **Trust Score** across sessions so good buyers unlock Elite brokers.
3. National telecom & AML laws require carrier CDR retention and deal-stage KYC.

### The Production Solution: Cryptographic Two-Plane Separation
1. **Plane 1 — Core Marketplace Database (Zero PII Forever):**
   * Stores `blind_buyer_id` (random UUIDv7), `intent_tier` (Explorer/Silver/Gold), `trust_score`, demand brief parameters, anonymized proposals, and double-blind ratings.
   * Even if Plane 1 were fully breached—or if a rogue insider exported the entire database—it contains **zero names, zero phone numbers, zero emails, and zero National IDs**.
2. **Plane 2 — Hardware-Isolated Ephemeral Privacy Vault:**
   * Lives in a separate VPC/account with envelope encryption (AWS KMS / HSM) and **zero direct access from sales, ops, or broker services**.
   * Stores a one-way salted cryptographic hash of the phone number (for anti-abuse deduplication) + an **encrypted TTL mapping** `(blind_buyer_id <-> encrypted_msisdn <-> active_proxy_did)` with strict auto-expiration (e.g., 30 days of inactivity).
   * **Instant "Burn the Bridge" Execution:** Deleting a `session_route_id` in Redis immediately tears down the SIP/CPaaS routing rule in <200ms. If the broker redials the proxy number, the carrier plays *"This session has expired"* and drops the call.
3. **Plane 3 — Regulated Deal-Lock KYC Vault (Triggered ONLY at Reservation):**
   * Remains **empty** for 100% of browsing/consulting users.
   * Only populated when the buyer explicitly signs a biometric **"Smart Reveal & Reservation Consent"** payload.
   * Integrates with certified KYC/AML providers (e.g., **Sumsub**, **Valify** for Egyptian National ID OCR/liveness, **UAE Pass** for UAE residents, **Persona/Stripe Identity** for US) with encrypted 5-year statutory AML retention isolated strictly for legal compliance.

---

## 3. Hybrid Telecom & Number Masking Architecture (Crucial Regional Engineering!)

### Why Most Startups Get Burned on Voice Masking in MENA
Live primary research confirms two critical constraints:
1. **VoIP Restrictions:** Pure app-to-app internet VoIP calling faces regulatory blocks/throttling in **Egypt (NTRA)** and **UAE (TDRA)**. That is why **Uber uses locally routed cellular PSTN proxy bridging** via licensed telecom operators rather than pure open-internet VoIP in Egypt and UAE.
2. **Global CPaaS Pricing Shock in MENA:** Using US-centric CPaaS providers blindly in MENA destroys unit economics (e.g., **Plivo charges ~USD 150/month per UAE local DID** and ~USD 0.23–0.27/min outbound in UAE; inbound local Egypt DIDs aren't natively available on Plivo and outbound runs USD 0.14–0.19/min!).

### Recommended Dual-Rail Architecture & Cost Optimization

| Region | Primary Channel (70% of Comms) | Voice Masking Rail (30% of Comms) | Recommended Vendor Stack | Est. Unit Cost / 10-Min Session |
| :--- | :--- | :--- | :--- | :--- |
| **Egypt** | In-App Encrypted Chat + Voice Notes (Data) | **Local Carrier PSTN Masking** (Licensed local DID pool + SIP trunking registered with NTRA as user-initiated opt-in service) | **Cequens** (Cairo-HQ CPaaS) or **Unifonic** + direct **Vodafone / Orange / e& Egypt** enterprise SIP trunking | **EGP 4 – 12** (~USD 0.08 – 0.25) via local SIP pool vs. USD 3.50+ on foreign CPaaS! |
| **UAE / KSA** | In-App Encrypted Chat + Voice Notes (Data) | **TDRA / CST-Compliant Local PSTN Proxy** (Corporate registered DID pool; strict quiet-hours enforcement in code!) | **Unifonic / Infobip** + direct **e& (Etisalat) / du / STC** SIP trunking | **AED 1.50 – 4.00** (~USD 0.40 – 1.10) via local enterprise SIP |
| **US / UK / EU** | In-App Encrypted Chat + Voice Notes | **WebRTC App-to-App Audio First** (Zero carrier cost!) + PSTN Proxy Fallback | **LiveKit Cloud** (USD 0.0005/min) or **Agora** (USD 0.00099/min) + **Telnyx** PSTN (USD 0.005–0.007/min, DID USD 1/mo) | **USD 0.01** (WebRTC) to **USD 0.15** (PSTN fallback) |

### Dynamic Number Pooling Math (Why You Don't Need 1 DID per User!)
You NEVER assign a dedicated phone number to each user. Instead, you use **Combinatorial Pairwise Pooling**:
* A single virtual DID `D1` can simultaneously serve Buyer A ↔ Broker 1, Buyer B ↔ Broker 2, and Buyer C ↔ Broker 3, **because routing looks up the pair `(Caller_ID, Proxy_DID)`**!
* The number of DIDs required in a city equals only the **maximum number of concurrent active sessions held by a single broker** (typically 25–50 active buyers per busy broker).
* **Result:** A pool of just **100 local DIDs** can seamlessly power **10,000+ simultaneous masked buyer-broker conversations** across Cairo or Dubai!

### Hard-Coded Regulatory Guardrails Inside the Telecom Router
The Voice Router itself becomes a **compliance product feature** for brokerages:
* **Automated Quiet Hours:** Rejects broker outbound call triggers outside buyer-selected hours AND statutory hours (e.g., UAE 9 AM–6 PM; KSA 9 AM–10 PM).
* **Automated Frequency Caps:** Enforces max 1 call/day and 2 calls/week per unmatched session (UAE Res. 56 compliant out of the box).
* **Mandatory Call Whisper & Disclosure:** Before bridging audio, plays an automated 2-second whisper to the broker (*"Veil Buyer #4821, Gold Verified, New Cairo 3BR"*) and statutory recording/identification notice if required by local law.

---

## 4. AI & Anti-Circumvention Engineering Stack

1. **Pre-Reveal Contact Scrubber (Real-Time Chat & Voice Notes):**
   * Deterministic regex + lightweight LLM classifier catches direct phone numbers, spelled-out digits (*"zero one zero..."*, Arabic numerals `٠١٠...`), Instagram/WhatsApp handles, and email addresses sent before Smart Reveal.
   * Automatically redacts the contact string, alerts the buyer (*"For your spam protection, personal contacts remain shielded until you choose to unlock"*), and logs a silent strike against the broker's **Compliance Score**.
2. **AI Brief Normalizer & Spam Filter:**
   * Converts messy natural-language buyer wishes (*"Need a quiet 3-bed near AUC under 15M with 2M down"*) into clean structured JSON matched against verified inventory schemas.
   * Detects bot/competitor scraping patterns (velocity anomalies, identical briefs from recycled devices).
3. **Meritocratic Matching & Multi-Armed Bandit Routing:**
   * Matches briefs using hard filters (geography, asset class, budget tier, language) + weighted ranker:
     $$\text{MatchScore} = 0.35(\text{BrokerMerit}) + 0.25(\text{MicroAreaCloseRate}) + 0.20(\text{LiveInventoryFit}) + 0.10(\text{ResponseSLA}) + 0.10(\text{ExplorationBoost})$$
   * The `10% ExplorationBoost` solves the **new-broker cold start**, allowing vetted rising brokers to prove themselves on Explorer briefs before graduating to Pro/Gold tiers.

---

## 5. Recommended Tech Stack (Fast MVP → Enterprise Scale)

| Layer | Recommended Technology | Rationale |
| :--- | :--- | :--- |
| **Mobile Apps (Buyer & Broker)** | **Flutter** or **React Native (Expo)** | Single codebase for iOS/Android; native PushKit/CallKit integration for crisp masked incoming calls. |
| **Web Consoles (Agency / Dev / Ops)** | **Next.js (TypeScript) + Tailwind CSS** | Rapid B2B dashboard delivery, SEO-optimized public trust/leaderboard pages. |
| **Core Backend API** | **Node.js (NestJS / TypeScript)** or **Go** | Strong typing, real-time WebSocket support, fast microservice modularity. |
| **Databases & Caching** | **PostgreSQL** (Core) + **Redis** (Ephemeral TTL Vault & Rate Limits) | ACID integrity for commission ledgers + microsecond TTL eviction for masked sessions. |
| **Cloud & Data Residency** | **Region-Pinned Cloud** (AWS `me-central-1` UAE / `me-south-1` Bahrain / local Egypt cloud partner if strict Egypt residency required) | Satisfies UAE/KSA/Egypt PDPL data localization requirements. *(Note: confirm project's assigned AWS Region and local cloud compliance before provisioning.)* |
| **Voice & Masking** | **Cequens / Unifonic** (MENA PSTN) + **LiveKit / Telnyx** (Global WebRTC/PSTN) | Legal compliance in NTRA/TDRA/CST markets + ultra-low global unit cost. |
| **Payments & Holds** | **Paymob / Fawry** (Egypt), **Stripe / Checkout.com / Tap** (UAE/KSA/Global) | Native card pre-authorization holds (refunded automatically without settlement fees where supported). |
| **KYC / Identity (Deal-Lock Only)** | **Valify** (Egypt National ID), **UAE Pass / Sumsub** (UAE/Global) | Instant biometric liveness + AML/PEP screening only at transaction reveal. |

---

## 6. Security & Privacy Threat Model

| Threat Vector | Attack Scenario | Architectural Defense |
| :--- | :--- | :--- |
| **1. Broker Social Engineering** | Broker begs buyer on voice call to share WhatsApp "to send PDF brochures." | App natively supports high-res PDF/video brochures inside shielded chat + periodic voice-to-text compliance sampling + buyer prompt after call: *"Did this broker ask to move off-app?"* |
| **2. Competitor Scraping / Spying** | Rival brokerage creates fake buyer accounts to spy on broker pricing & tie up Elite brokers. | Device fingerprinting + salted phone hash dedup + Tier-2/3 briefs require card pre-auth / financial attestation (makes large-scale scraping financially painful). |
| **3. Insider Data Leak** | Disgruntled employee attempts to dump buyer phone database to sell to spam brokers. | **Impossible by architecture:** Core DB holds zero PII; Privacy Vault requires break-glass dual-key KMS approval with immutable audit logs and has zero bulk-export endpoints. |
| **4. Retaliatory Fake Reviews** | Broker or buyer leaves malicious 1-star rating after deal falls through. | Double-blind simultaneous reveal + 70% objective telemetry weighting + dispute review backed by chat/QR logs. |
| **5. Money Laundering via Anonymity** | Illicit buyer tries to purchase property anonymously through the app. | **Hard Legal Gate:** Zero transactions, contracts, or developer reservations can execute anonymously. Full statutory KYC/UBO/AML clearance is mandatory before Deal Lock. |
