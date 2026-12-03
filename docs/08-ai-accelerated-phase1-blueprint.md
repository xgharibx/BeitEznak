# 08. AI-Accelerated Phase-1 Engineering Blueprint & Production AI Agent Specs

> **Operating Mandate:** Compress Project VEIL's Phase-1 Closed-Beta engineering build from **12–16 weeks (USD 35k–65k)** down to **6–10 weeks (USD 18k–35k)** by pairing **1 Principal / Senior Systems Architect** with AI coding agents—while enforcing an uncompromising **80/20 Human-vs-AI Security Boundary** on cryptography, escrow holds, Deal-Lock KYC, and MENA carrier SIP routing.

---

## 1. Executive Compression Model: Traditional Build vs. AI-Accelerated Phase 1

In `docs/06` and `docs/07`, a conventional Phase-1 seed engineering squad requires 4–5 engineers plus design/QA over 12–16 weeks. Because **~80% of Phase-1 surface area** consists of typed CRUD workflows, UI portals, validation schemas, automated tests, and boilerplate glue, an AI-native delivery model cuts calendar time by ~40% and cash burn by ~50% **without sacrificing Split-Brain privacy guarantees**.

### 1.1 Timeline & Budget Comparison (Closed-Beta MVP — Cairo or Dubai Beachhead)

| Cost / Delivery Dimension | Traditional Lean Build (4–5 People) | AI-Accelerated Build (1 Senior Architect + AI Agents) | Delta / Leverage Mechanism |
| :--- | :---: | :---: | :--- |
| **Calendar Duration to Closed Beta** | **12 – 16 Weeks** | **6 – 10 Weeks** *(6 wks sandbox; 10 wks carrier SIP + pen-test live)* | Parallel AI codegen for UI/CRUD/tests + parallel legal/SIP onboarding |
| **Core Engineering Labor** | USD 26,000 – 48,000 *(4–5 contractors/FTEs)* | **USD 11,000 – 20,000** *(1 Senior Full-Stack/Security Architect, 8–10 wks)* | 1 architect reviews every PR & owns critical security planes |
| **Fractional Telecom / Pen-Test Specialists** | USD 4,000 – 7,000 | **USD 4,000 – 7,500** *(non-negotiable: external pen-test + SIP hardening)* | **Zero corner-cutting** on HSM/KMS audit & Cequens/Unifonic SIP |
| **AI Tooling, API Tokens & Dev Infra** | USD 1,500 – 3,000 | **USD 1,500 – 3,500** *(AI IDE/agents, LLM evals, staging cloud, 50-DID pool)* | High-ROI token spend replaces 3 junior/mid dev seats |
| **External Compliance / KYC Sandbox Setup** | USD 3,500 – 7,000 | **USD 1,500 – 4,000** *(Valify / UAE Pass / Paymob / Stripe pre-auth setup)* | Standardized webhook adapters & pre-built SDK wrappers |
| **TOTAL LEAN PHASE-1 BUILD COST** | **USD 35,000 – 65,000** | **USD 18,000 – 35,000** | **46% – 49% lower cash burn** prior to Pre-Seed scale |

> [!NOTE]
> **Separate Non-Engineering Capital:** Master Brokerage licensing fees (GOEIC Register in Egypt or Dubai DED + RERA ORN), corporate formation, and initial Phase-1 paid acquisition budget remain outside the USD 18k–35k software build line and run on the parallel Legal/Supply track (Section 4).

### 1.2 Why 6–10 Weeks Is the Hard Floor (Even with Infinite Coding Speed)
Code generation is **no longer the critical path** in MENA PropTech. The actual critical path is external regulatory and carrier provisioning:
1. **Master Brokerage Umbrella / Licensing** (GOEIC registration or friendly licensed brokerage umbrella for Day-1 legality; Dubai DED/RERA ORN).
2. **Carrier SIP Trunk & Local 50-DID Pool Provisioning** (Cequens/Unifonic + Vodafone/Orange/e& Egypt or e&/du UAE corporate KYB + caller-ID registration).
3. **Payment Pre-Auth Merchant Approval** (Paymob Egypt / Stripe or Checkout.com UAE card hold authorization without immediate settlement).
4. **External Penetration Test & Vault Audit** (mandatory before onboarding the first live buyer phone number).

---

## 2. The 80/20 Human-vs-AI Security Boundary Matrix

AI coding agents accelerate velocity by 4x–6x on deterministic application code, **but AI agents must NEVER have autonomous commit authority over cryptographic boundaries, money movement, PII vaults, or regulated carrier routers.**

### 2.1 Ownership & Sign-Off Governance

| Layer / Module | Share of Codebase | Primary Builder | Mandatory Human / External Gate | Explicit Security Rule |
| :--- | :---: | :---: | :--- | :--- |
| **1. Public Landing, Buyer & Broker UI Portals** *(Brief wizard, Blind Proposal comparison table, QR pass UI, dashboards, RTL Arabic/English layouts)* | ~35% | **AI Coding Agents** | Senior Architect PR review (XSS/CSRF/a11y/RTL check) | Zero direct vault calls; client only handles `blindBuyerId` (`BUY-XXXX`) & httpOnly session cookies |
| **2. Core Zero-PII CRUD APIs & Schema** *(Demand briefs, proposals, double-blind reviews, merit scoring math, analytics views)* | ~25% | **AI Coding Agents** | Senior Architect schema & SQL/ORM audit | Static CI check + schema linter **fails build** if any column matches PII patterns (`phone`, `msisdn`, `email`, `national_id`, `full_name`) in `core_zero_pii` |
| **3. Automated Test Suites & Synthetic Fixtures** *(Unit tests, Zod contract tests, E2E Playwright flows, Arabic/English anti-leakage red-team fixtures)* | ~20% | **AI Coding Agents** | Senior Architect coverage & adversarial edge-case review | Must assert HTTP `410` on post-burn calls, zero PII in Core DB snapshots, and 3-strike broker auto-suspension |
| **4. Split-Brain KMS/HSM Privacy Vault** *(Envelope encryption, AES-256-GCM key rotation, isolated VPC/IAM policies, salted MSISDN hashing, Redis TTL & <200ms Burn-the-Bridge revocation)* | **~7%** | **Senior Human Architect ONLY** | **External Pen-Tester Sign-Off** (Black-box + White-box Vault audit) | Zero bulk-export endpoints; dual-key break-glass KMS policy; immutable access logs; zero plaintext PII in stdout/APM/Sentry logs |
| **5. Escrow / Refundable Viewing Holds & Commission Ledger** *(Paymob/Stripe pre-auth holds, idempotency keys, webhook signature verification, no-show 50/50 split accounting, escrow segregation)* | **~5%** | **Senior Human Architect ONLY** | **External Pen-Tester + Finance/Legal Reconciliation Test** | Strict webhook HMAC validation, database-level idempotency keys, ACID ledger entries, zero co-mingling of holds with operating accounts |
| **6. Deal-Lock KYC / AML & Smart Reveal Gate** *(Biometric consent payload signing, Valify / UAE Pass / Sumsub adapters, Master Client Protection Certificate hashing, 5-year DNFBP/AML archive)* | **~4%** | **Senior Human Architect ONLY** | **DPO / Local Legal Counsel + Pen-Tester Sign-Off** | KYC Vault remains 100% empty until explicit buyer Smart Reveal consent; immutable cryptographic timestamp for GOEIC/DLD Form I attribution |
| **7. Carrier SIP / Combinatorial DID Masking Router** *(Cequens/Unifonic SIP webhooks, `(Caller_ID, Proxy_DID)` pairwise routing, UAE 9 AM–6 PM / NTRA quiet hours, 1/day & 2/week frequency caps, call whisper)* | **~4%** | **Senior Human Architect + Fractional Telecom Engineer** | **Live Carrier UAT (Vodafone/e&/du SIM test) + Regulatory Check** | Fail-closed routing: if Redis TTL lookup errors or session is burned, SIP router MUST return immediate disconnect (never fail-open or expose raw MSISDN) |

### 2.2 Mandatory CI/CD Anti-AI-Drift Guardrails
Every pull request—whether human or AI-authored—must pass four automated gates before merge:
1. **Zero-PII Core DB Linter:** Blocks any migration introducing PII column names or raw MSISDN regex matches in core seed/test fixtures.
2. **Secret & Log Hygiene Scanner:** Fails build if `console.log`, structured loggers, or error handlers serialize request bodies containing `phone`, `nationalId`, `passport`, or `authorization` headers.
3. **Contract & Security Regression Suite:** Runs automated tests verifying Zod validation on every write endpoint, rate limiting, Helmet headers, double-blind review withholding until both sides submit, and `<200ms` Burn-the-Bridge proxy teardown.
4. **Human-Only CODEOWNERS Lock:** Git `CODEOWNERS` enforces Senior Architect manual approval on `/vault/`, `/telecom/`, `/payments/`, `/kyc/`, and `/infra/iam/`.

---

## 3. Specifications for the 4 Embedded Production AI Agents

Project VEIL embeds **four specialized, bounded production AI agents** directly into the brokerage workflow. None of these agents have raw write access to the Privacy Vault, payment settlement, or broker suspension without deterministic policy checks.

### System Architecture & Guardrail Overview

| Agent Name | Primary Trigger | Architecture Pattern | Target p95 Latency | Est. LLM COGS / Active Buyer | Fallback if LLM Degraded |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **1. Pre-Call Shield Buyer Concierge** | Buyer onboarding / Brief chat | Structured-Output LLM (Arabic/English) + Zod validator | `< 1.8s` | USD 0.03 – 0.06 | Deterministic 90-sec guided form wizard |
| **2. Proposal Fact-Checker & Comparator** | Broker submits Blind Proposal | Deterministic Math Engine + Inventory Comps DB + LLM Explainer | `< 2.5s` | USD 0.02 – 0.04 | Deterministic price/sqm & total-outlay audit table |
| **3. Real-Time Arabic/English Anti-Leakage Guardian** | Every chat msg, proposal note, voice note | **Tier-1 Deterministic Regex/Normalizer (<15ms)** + **Tier-2 Fast LLM Classifier (<250ms)** | `< 300ms` | USD 0.04 – 0.08 | Strict Tier-1 Regex blocks/redacts synchronously |
| **4. Merit Matcher & Ops Copilot** | New Brief / Broker KYC / Ops Triage | Deterministic Weighted Ranker (`docs/03` formula) + LLM Ops Summarizer | `< 500ms` (Match) / `< 3s` (Copilot) | USD 0.02 – 0.05 | Pure deterministic ranker + Ops manual queue |

*Total Production AI COGS per active verified buyer = **USD 0.11 – 0.23**—easily absorbed inside the existing USD 3.50 (Cairo) / USD 9.00 (Dubai) variable COGS budget from `docs/05`.*

---

### Agent 1: `Pre-Call Shield Buyer Concierge`
* **Purpose:** Eliminate unstructured, low-quality briefs before any broker sees them—converting messy Arabic/Egyptian dialect, Gulf Arabic, or English messages into a structured, broker-ready JSON Demand Brief while preserving 100% anonymity.
* **Inputs:** Free-text buyer prompt (e.g., *"عايز شقة ٣ غرف في التجمع الخامس قريبة من الجامعة الأمريكية بحد أقصى ١٥ مليون ومقدم ٢ مليون تقسيط ٨ سنين"* or *"Looking for 2BR off-plan in Dubai Hills under 2.4M AED, handover 2027, mortgage"*), selected `market` (`cairo` | `dubai`).
* **Processing Pipeline:**
  1. **PII Pre-Strip:** If buyer accidentally pastes their own phone number or name in the brief text, strip it *before* LLM call and warn the buyer immediately.
  2. **Structured Extraction:** Extract `district`, `unitType`, `budgetMin/Max`, `currency`, `paymentMode`, `downPayment`, `installmentYears`, `timelineDays`, and `mustHaves` strictly against a Zod enum schema.
  3. **Market Reality Check:** Cross-check requested budget against live micro-zone price bands (e.g., flag if a buyer asks for a 3BR New Cairo villa for EGP 4M and gently recalibrate expectations *before* wasting a broker's time).
  4. **Clarity Scoring (0–100) & BPI Nudge:** Compute `clarityScore`; if `< 70`, ask max 2 concise follow-up questions; recommend **Silver (EGP 1,000 / AED 250 refundable hold)** or **Gold (Blind Bank/Mortgage Band)** tier with exact perk preview.
* **Outputs:** `{ parsedBrief, clarityScore, missingFields, marketSanityWarning, suggestedTier }`.
* **Strict Boundaries:** Never promises unit availability or legal/financial advice; never persists raw chat transcripts containing stripped PII.

---

### Agent 2: `Proposal Fact-Checker & Comparator`
* **Purpose:** Stop fake "bait" prices and hidden developer fees (maintenance deposits, club fees, DLD 4% transfer fees, balloon payments) so buyers compare up to 3 broker proposals apples-to-apples in silence.
* **Inputs:** Broker proposal payload (`projectName`, `district`, `unitType`, `areaSqm`, `totalPrice`, `downPayment`, `installmentYears`, `monthlyInstallment`, `maintenanceFeePct`, `deliveryYear`, `notes`) + internal **Verified Micro-Zone Comps & Developer Price Table** (refreshed `<24h`).
* **Processing Pipeline:**
  1. **Deterministic Financial Engine (Non-LLM — Zero Math Hallucinations):**
     * Computes `pricePerSqm = totalPrice / areaSqm`.
     * Computes `effectiveTotalOutlay` including maintenance fees (typically 7%–10% in Egypt), DLD 4% + Oqood/Admin fees (Dubai), and checks arithmetic consistency between `downPayment + (monthlyInstallment * 12 * installmentYears)` vs. `totalPrice` (flagging hidden balloon payments!).
     * Compares `pricePerSqm` against the verified district/project median (`marketMedianPerSqm`).
  2. **Bait-Price & Anomaly Rules:**
     * Triggers `baitPriceFlag = true` if quoted `pricePerSqm` is `> 22%` below verified project/district floor without an explicit documented resale distress reason, OR if payment math leaves an undisclosed gap `> 5%`.
  3. **Anti-Leakage Scan on Proposal Notes:** Pipes `notes` through Agent 3 before saving.
  4. **Side-by-Side Executive Summary (LLM):** Generates a crisp 2-sentence buyer comparison highlighting lowest effective cash outlay, earliest delivery, and any missing cost disclosures.
* **Outputs:** `{ pricePerSqm, marketMedianPerSqm, effectiveTotalOutlay, mathDiscrepancyPct, baitPriceFlag, warnings[], buyerComparisonSummary }`.
* **Operational Enforcement:** Proposals with `baitPriceFlag = true` display an amber verification badge to the buyer and trigger an automatic post-viewing accuracy prompt; 3 confirmed buyer bait-and-switch flags auto-suspend the broker.

---

### Agent 3: `Real-Time Arabic/English Anti-Leakage Guardian`
* **Purpose:** Prevent brokers from bypassing Project VEIL before Smart Reveal by dropping personal phone numbers, WhatsApp links, social handles, or coded digits in chat, proposal notes, or voice notes.
* **Target Languages & Adversarial Evasion Coverage:**
  * **English:** Raw digits (`+2010...`, `050...`), obfuscated digits (`0-1-0`, `zero five zero`, `o5o`), handles (`@broker_dubai`, `insta`, `wa.me`, `t.me`, email addresses).
  * **Arabic & Franco-Arab (Critical for Cairo/Dubai!):** Eastern Arabic numerals (`٠١٠١٢٣٤٥٦٧٨`, `٠٥٠...`), spelled-out Egyptian/Gulf numbers (`زيرو عشرة`, `صفر خمسة صفر`, `كلمني واتس`, `ابعتلي على الخاص`), Franco-Arab (`010`, `w@ts`, `3ala el whats`, `kalemny 3al mobile`), and split-message smuggling (sending 3 digits per message across 4 rapid messages!).
* **Two-Stage Architecture (Sub-300ms Inline Guard):**
  1. **Stage 1 — Deterministic Normalizer & Regex Engine (`<15ms`):**
     * Normalizes Unicode homoglyphs, strips zero-width joiners, converts Arabic-Indic digits `٠-٩` -> `0-9`, collapses whitespace/punctuation, and inspects a **sliding window of the broker's last 4 messages** in the session to defeat split-digit attacks.
  2. **Stage 2 — Fast Classifier LLM (`<250ms`, async or gated on medium-confidence triggers):**
     * Evaluates semantic poaching intent (e.g., *"Search my full name + agency on Google and call my office line"* or *"Let's meet outside the gate without scanning the QR code"*).
* **Enforcement Actions (Pre-Reveal Only):**
  * **Redacts offending payload** before delivery to buyer (`[REDACTED — Personal contact details remain shielded until you tap Smart Reveal]`).
  * Displays calm buyer shield notice + silently increments broker `complianceStrikes` (`Strike 1: Automated Warning`, `Strike 2: 7-Day Gold Feed Cooldown + Agency Manager Alert`, `Strike 3: Immediate Auto-Suspension + Trust Ops Review`).
  * **Voice-Note / Call Sampling:** Transcribes short voice notes via Whisper/ASR before delivery; post-call 1-tap buyer audit prompt (*"Did this broker ask to move to personal WhatsApp?"*) feeds directly into the broker's Compliance Score.
* **KPI Targets (aligned with `docs/06`):** Off-platform poaching recall `> 92%`; false-positive redaction rate `< 2%` (must NEVER mistakenly redact unit prices, square meters, or payment plan years like `"2028"` or `"12,500,000"`!).

---

### Agent 4: `Merit Matcher & Ops Copilot`
* **Purpose:** Split into two tightly scoped sub-modules: **(A) Real-Time Meritocratic Matching Engine** and **(B) Internal Ops / Compliance Copilot** so 1 Ops Specialist can manage the volume of 5.
* **Sub-Module A — Merit Matcher (Deterministic Core + Explainability):**
  * Hard Filters: Active verified license (`GOEIC` / `DLD_RERA` / `REGA_FAL`), `suspended === false`, active district coverage, language fit, and strict **Tier Gate** (`Explorer` -> Standard 60–79; `Silver` -> Pro 80–91; `Gold` -> Elite 92+).
  * Exact Ranking Equation (`docs/03`):
    $$\text{MatchScore} = 0.35(\text{BrokerMerit}) + 0.25(\text{MicroAreaCloseRate}) + 0.20(\text{LiveInventoryFit}) + 0.10(\text{ResponseSLA}) + 0.10(\text{ExplorationBoost})$$
  * Outputs top 2 (Explorer) or top 3 (Silver/Gold) brokers + human-readable match rationale for Ops audits (ensuring zero pay-to-play steering—critical for US RESPA Sec. 8 readiness later and broker trust Day 1).
* **Sub-Module B — Ops Copilot (Human-in-the-Loop Only):**
  * **License Verification Assist:** Extracts license number, expiry date, and entity name from uploaded GOEIC certificates / Dubai DLD BRN cards and cross-checks format/registry status, pre-filling the approval ticket for the Compliance Officer.
  * **SLA & Stalled-Brief Escalation:** Monitors the 4-hour pilot / 30-min Pro / 5-min Gold SLA clocks; drafts instant broker nudge messages or recommends auto-reassignment to Standby Broker #4 if no proposal arrives by `75%` of SLA window.
  * **Dispute & Poaching Triage Pack:** When a buyer flags bait-and-switch or viewing no-show, compiles redacted chat highlights, QR check-in timestamps, call metadata, and proposal price-delta into a 1-screen verdict brief for Trust & Safety (human clicks Approve/Suspend; AI never unilaterally confiscates holds or issues permanent bans without policy confirmation).

---

## 4. Week 1–10 AI-Accelerated Parallel Sprint Schedule

Engineering executes on **Track A** while Founders/Legal/Supply run **Track B** concurrently—eliminating idle waiting on GOEIC/ORN approvals and Cequens/Unifonic SIP trunks.

| Week | Track A: Engineering & AI Agents (1 Senior Architect + AI Agents) | Track B: Legal, Telecom Carrier & Supply Ops (Founders + Counsel) | Hard Gate / Deliverable |
| :---: | :--- | :--- | :--- |
| **Week 1** | Repo setup, CI Zero-PII linter, Core DB schema (`core_zero_pii`), **Human-built KMS/HSM Privacy Vault** (`privacy_vault_encrypted`) + Redis TTL skeleton. | Finalize umbrella Master Brokerage / GOEIC or Dubai DED/RERA ORN filing; submit **Cequens / Unifonic** corporate KYB & 50-DID local SIP order; recruit **Founding 15** brokers. | Split-Brain architecture passes internal PII-isolation check; SIP & license filings submitted. |
| **Week 2** | Buyer Auth (OTP isolated strictly to Vault), rotating pseudonyms (`BUY-XXXX`), **Agent 1 (Buyer Concierge)** bilingual EN/AR brief parser + Buyer Web/PWA onboarding UI. | Submit **Paymob (Egypt)** / **Stripe or Checkout.com (UAE)** card pre-auth merchant docs; onboard Valify / UAE Pass KYC sandbox; sign Founding 15 Pilot Agreements (`pilot-kit/`). | End-to-end anonymous brief creation working in staging (zero PII in Core DB). |
| **Week 3** | **Agent 4A (Merit Matcher)**, Broker Portal UI (license upload, tier-filtered Blind Demand Feed), **Agent 2 (Proposal Fact-Checker)** + developer price comps table. | Collect live price sheets from top 5–10 developers in target micro-zone (New Cairo / Zayed OR Dubai Hills / Marina); complete Cequens/Unifonic technical SIP kickoff. | Brokers submit audited Blind Proposals; buyers view side-by-side comparison room. |
| **Week 4** | Encrypted in-app WebSocket chat, **Agent 3 (Arabic/English Anti-Leakage Guardian)** Stage-1 regex + Stage-2 LLM classifier, 3-strike compliance engine + synthetic red-team suite (200+ AR/EN evasion cases). | Receive staging SIP credentials + test DIDs from Cequens/Unifonic; finalize Privacy Policy (honest NTRA/TDRA statutory CDR disclosure per `docs/04`) & appoint DPO. | Anti-leakage achieves `>92%` recall & `<2%` false positives on Cairo/Dubai dialects. |
| **Week 5** | **Human-built Payment Pre-Auth Holds** (Paymob/Stripe EGP 1,000 / AED 250 holds + instant auto-release), QR Viewing Pass generator, mutual check-in + post-viewing accuracy prompt. | Receive live merchant pre-auth approval; complete developer Client Protection Desk workflow alignment (or DLD Form I digital template approval). | Live card pre-auth hold + instant release verified on real test cards. |
| **Week 6** | **Human-built Carrier SIP Masking Router** (`(Caller_ID, Proxy_DID)` pairwise pooling, quiet hours, 1/day & 2/week caps, call whisper) + **`<200ms` Burn-the-Bridge teardown**. | Run real mobile SIM tests across Vodafone/Orange/e& Egypt or e&/du UAE; verify caller ID display, NTRA/Res-56 quiet-hour enforcement, and call-drop message after burn. | **Milestone 1 (Week 6 Sandbox Complete):** Real masked PSTN call connects & dies in `<200ms` on burn! |
| **Week 7** | **Human-built Deal-Lock Smart Reveal Gate** (biometric consent log, Valify / UAE Pass / Sumsub KYC Vault storage, cryptographic Master Client Protection Certificate, Closing Perks Wallet). | Finalize legal audit partner & handover snagging partner SLAs (Cairo perks) or DLD closing credit workflow (Dubai); confirm DNFBP/AML 5-year archive procedure with DPO. | Smart Reveal issues verifiable `CERT-VEIL-*` certificate; KYC stays empty pre-reveal. |
| **Week 8** | Double-Blind Simultaneous Review engine, **Agent 4B (Ops Copilot)** dashboard, Internal Split-Brain Security Audit Console, RTL Arabic/English polish & mobile performance tuning. | Train Founding 15–30 brokers on Proposal Builder, QR Check-In, and Anti-Poaching rules; verify 100% live GOEIC/BRN licenses inside Broker Portal. | Feature-complete Closed Beta candidate deployed to Region-Pinned staging cloud. |
| **Week 9** | **External Third-Party Penetration Test** (focus: Privacy Vault isolation, JWT/cookie auth, payment webhooks, SIP router bypass, prompt injection on Agents 1–3) + remediation sprint. | Soft-launch Closed Beta with Founding 15 brokers + first 50 invite-only verified buyers (concierge-monitored); tune paid ad funnels using Phase-0 winning creatives. | **Zero Critical / High CVEs** open; Pen-Test sign-off letter issued. |
| **Week 10** | Production telemetry hardening (Sentry PII scrubbing, DID pool utilization alerts, automated Vault TTL purge monitoring), load test (1,000 concurrent sessions), Production Cutover. | Scale supply from Founding 15 -> **50–80 vetted brokers** across 3 adjacent micro-zones; publish live Public Spam-Blocked Counter & Zero-Data-Sale Charter. | **Phase-1 Production Closed Beta LIVE** (Target: 500 briefs, 120 QR viewings, 20 closed deals, `<12%` leakage). |

---

## 5. Readiness Checklist Before Spending Dollar #1 on Phase-1 Build

Do **NOT** kick off Week 1 engineering until the Phase-0 30-Day Concierge Pilot (`pilot-kit/day30-go-kill-scorecard.md`) clears **GREEN** on:
1. Paid CPL `< USD 15` (Cairo) or `< USD 60` (Dubai).
2. Buyer BPI conversion `> 25%` (proving buyers will verify seriousness for spam-free access).
3. Broker `< 4h` proposal SLA `> 80%` and `>= 2` on-platform reservations/EOIs with `< 15%` poaching.
4. Signed legal memo confirming your launch entity structure (GOEIC Master Brokerage / umbrella in Egypt OR RERA ORN / Form I framework in Dubai) and region-pinned cloud residency.
