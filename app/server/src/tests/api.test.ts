import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, it } from 'node:test';
import {
  computeWebhookSignature,
  createKycAdapter,
  createPaymentAdapter,
  createTelecomAdapter,
  verifyWebhookSignature,
} from '../adapters/index.js';
import { scanAndScrubLeakage } from '../agents/antiLeakageAgent.js';
import { validateBrokerLicense } from '../agents/meritMatcherAgent.js';
import { auditProposal } from '../agents/proposalAuditAgent.js';
import { createApp, type VeilAppInstance } from '../app.js';
import { loadEnvConfig } from '../config/env.js';

interface JsonResponse<T = Record<string, unknown>> {
  status: number;
  headers: Headers;
  body: T;
}

describe('Project VEIL Phase-1 MVP Backend — Full Split-Brain, AI Agents & Lifecycle Suite', () => {
  let tempDir: string;
  let coreDbPath: string;
  let vaultDbPath: string;
  let instance: VeilAppInstance;
  let server: http.Server;
  let baseUrl: string;

  async function api<T = Record<string, unknown>>(
    method: string,
    urlPath: string,
    payload?: unknown,
    extraHeaders?: Record<string, string>
  ): Promise<JsonResponse<T>> {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(extraHeaders ?? {}),
      },
      body: payload !== undefined ? JSON.stringify(payload) : undefined,
    });
    const body = (await res.json()) as T;
    return { status: res.status, headers: res.headers, body };
  }

  function cookieFrom(res: JsonResponse<unknown>): string {
    const raw = res.headers.get('set-cookie') ?? '';
    const match = raw.match(/veil_session=[^;]+/);
    assert.ok(match, `Expected veil_session cookie in Set-Cookie header: ${raw}`);
    return match[0];
  }

  async function loginBuyerDemo(market: 'cairo' | 'dubai'): Promise<string> {
    const res = await api('POST', '/api/auth/buyer/demo', { market });
    assert.equal(res.status, 200);
    return cookieFrom(res);
  }

  async function loginBrokerLicense(licenseNumber: string): Promise<string> {
    const res = await api('POST', '/api/auth/broker/login', {
      licenseNumber,
      passcode: 'BEITEZNAK-2026',
    });
    assert.equal(res.status, 200);
    return cookieFrom(res);
  }

  async function loginOpsDemo(): Promise<string> {
    const res = await api('POST', '/api/auth/ops/login', { passkey: 'BEITEZNAK-OPS' });
    assert.equal(res.status, 200);
    return cookieFrom(res);
  }

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'veil-mvp-test-'));
    coreDbPath = path.join(tempDir, 'core_zero_pii.db');
    vaultDbPath = path.join(tempDir, 'privacy_vault_encrypted.db');

    const testMasterKey = crypto.randomBytes(32).toString('hex');
    instance = createApp({
      coreDbPath,
      vaultDbPath,
      vaultMasterKeyHex: testMasterKey,
      seed: true,
      silentLogs: true,
      rateLimitMax: 2000,
      // Deterministic daytime hour (14:00) so tests never flake if run overnight
      currentHourProvider: () => 14,
    });

    server = instance.app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    instance.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('1. Health, Security Headers, Public Stats & Seeded Cairo/Dubai Ecosystems', async () => {
    const health = await api<{ ok: boolean; splitBrainActive: boolean; markets: string[] }>(
      'GET',
      '/api/health'
    );
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);
    assert.equal(health.body.splitBrainActive, true);
    assert.deepEqual(health.body.markets, ['cairo', 'dubai', 'riyadh']);
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.headers.get('x-frame-options'), 'DENY');
    assert.equal(health.headers.get('x-powered-by'), null);

    const statsAll = await api<{
      activeVerifiedBrokers: number;
      zeroPiiGuarantee: boolean;
      leaderboard: Array<{ id: string }>;
    }>('GET', '/api/public/stats?market=all');
    assert.equal(statsAll.status, 200);
    assert.equal(statsAll.body.activeVerifiedBrokers, 15);
    assert.equal(statsAll.body.zeroPiiGuarantee, true);
    assert.ok(statsAll.body.leaderboard.length >= 6);

    // Verify seeded Gold Cairo buyer BUY-4821 and Silver Dubai buyer BUY-7104 (authenticated with signed cookies)
    const cairoBuyerCookie = await loginBuyerDemo('cairo');
    const cairoBuyer = await api<{
      buyer: { blindBuyerId: string; intentTier: string };
      briefs: Array<{ id: string }>;
      sessions: Array<{ id: string; proxyDid: string }>;
    }>('GET', '/api/buyers/BUY-4821', undefined, { Cookie: cairoBuyerCookie });
    assert.equal(cairoBuyer.status, 200);
    assert.equal(cairoBuyer.body.buyer.intentTier, 'gold');
    assert.ok(cairoBuyer.body.briefs.length >= 1);
    assert.ok(cairoBuyer.body.sessions.length >= 1);

    const dubaiBuyerCookie = await loginBuyerDemo('dubai');
    const dubaiBuyer = await api<{
      buyer: { blindBuyerId: string; intentTier: string; holdStatus: string };
      briefs: Array<{ id: string }>;
    }>('GET', '/api/buyers/BUY-7104', undefined, { Cookie: dubaiBuyerCookie });
    assert.equal(dubaiBuyer.status, 200);
    assert.equal(dubaiBuyer.body.buyer.intentTier, 'silver');
    assert.equal(dubaiBuyer.body.buyer.holdStatus, 'pre_authorized');
    assert.ok(dubaiBuyer.body.briefs.length >= 1);
  });

  it('2. Onboarding + Split-Brain Zero-PII Isolation & AES-256-GCM Vault Verification', async () => {
    const rawPhone = '+201055588991';
    const rawPhoneDigits = '01055588991';

    // Invalid input rejected by Zod
    const badRes = await api('POST', '/api/buyers/onboard', { phone: '123', market: 'cairo' });
    assert.equal(badRes.status, 400);

    const res = await api<{ buyer: { blindBuyerId: string; market: string; intentTier: string } }>(
      'POST',
      '/api/buyers/onboard',
      { phone: rawPhone, market: 'cairo' }
    );
    assert.equal(res.status, 201);
    const blindId = res.body.buyer.blindBuyerId;
    assert.match(blindId, /^BUY-/);
    assert.equal(res.body.buyer.intentTier, 'explorer');
    assert.equal('phone' in res.body.buyer, false);

    // Verify httpOnly + SameSite=Strict cookie issued
    const setCookie = res.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /veil_session=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Strict/i);

    // Direct inspection of physical core_zero_pii.db
    const coreReader = new DatabaseSync(coreDbPath, { readOnly: true });
    try {
      const cols = (coreReader.prepare('PRAGMA table_info(buyers)').all() as Array<{ name: string }>).map(
        (c) => c.name
      );
      for (const forbidden of ['phone', 'phone_number', 'email', 'real_name', 'national_id']) {
        assert.equal(cols.includes(forbidden), false, `Core DB must NOT have column ${forbidden}`);
      }
      const coreRow = coreReader
        .prepare('SELECT * FROM buyers WHERE blind_buyer_id = ?')
        .get(blindId);
      assert.ok(coreRow);
      assert.equal(JSON.stringify(coreRow).includes(rawPhoneDigits), false);
    } finally {
      coreReader.close();
    }

    // Raw binary scan of core_zero_pii.db on disk confirms ZERO plaintext phone bytes
    const coreBytes = fs.readFileSync(coreDbPath);
    assert.equal(coreBytes.includes(Buffer.from(rawPhoneDigits)), false);
    assert.equal(coreBytes.includes(Buffer.from(rawPhone)), false);

    // Direct inspection of physical privacy_vault_encrypted.db confirms AES-256-GCM ciphertext ONLY
    const vaultReader = new DatabaseSync(vaultDbPath, { readOnly: true });
    try {
      const vaultRow = vaultReader
        .prepare('SELECT blind_buyer_id, phone_hash, encrypted_phone FROM vault_identities WHERE blind_buyer_id = ?')
        .get(blindId) as { blind_buyer_id: string; phone_hash: string; encrypted_phone: string };
      assert.ok(vaultRow);
      assert.equal(vaultRow.encrypted_phone.includes(rawPhoneDigits), false);
      assert.equal(vaultRow.phone_hash.includes(rawPhoneDigits), false);
      const parsedBlob = JSON.parse(vaultRow.encrypted_phone) as { iv: string; tag: string; data: string };
      assert.equal(parsedBlob.iv.length, 24); // 12 random bytes hex
      assert.equal(parsedBlob.tag.length, 32); // 16-byte GCM auth tag hex
      assert.ok(parsedBlob.data.length >= 16);
      // Confirm decryption round-trips cleanly with Vault Crypto
      assert.equal(instance.vaultCrypto.decrypt(vaultRow.encrypted_phone), rawPhone);
    } finally {
      vaultReader.close();
    }
  });

  it('3. AI Concierge Agent — Deterministic English & Arabic Brief Parsing', async () => {
    const buyerCookie = await loginBuyerDemo('cairo');
    const enRes = await api<{
      parsedBrief: {
        market: string;
        district: string;
        unitType: string;
        budgetMin: number;
        budgetMax: number;
        currency: string;
        paymentMode: string;
        downPayment: number;
        timelineDays: number;
      };
      clarityScore: number;
      missingFields: string[];
      suggestedTier: string;
    }>(
      'POST',
      '/api/ai/concierge/parse',
      {
        market: 'dubai',
        message:
          'Looking for a 3BR apartment in Dubai Hills budget 2.8M to 3.6M AED with 20% down payment on mortgage within 2 months',
      },
      { Cookie: buyerCookie }
    );
    assert.equal(enRes.status, 200);
    assert.equal(enRes.body.parsedBrief.district, 'Dubai Hills');
    assert.equal(enRes.body.parsedBrief.unitType, '3BR Apartment');
    assert.equal(enRes.body.parsedBrief.budgetMin, 2_800_000);
    assert.equal(enRes.body.parsedBrief.budgetMax, 3_600_000);
    assert.equal(enRes.body.parsedBrief.currency, 'AED');
    assert.equal(enRes.body.parsedBrief.paymentMode, 'mortgage');
    assert.equal(enRes.body.parsedBrief.downPayment, 720_000);
    assert.equal(enRes.body.parsedBrief.timelineDays, 60);
    assert.equal(enRes.body.clarityScore, 100);
    assert.deepEqual(enRes.body.missingFields, []);
    assert.equal(enRes.body.suggestedTier, 'gold');

    const arRes = await api<{
      parsedBrief: {
        market: string;
        district: string;
        unitType: string;
        budgetMin: number;
        budgetMax: number;
        currency: string;
        paymentMode: string;
        downPayment: number;
        timelineDays: number;
      };
      clarityScore: number;
      missingFields: string[];
    }>(
      'POST',
      '/api/ai/concierge/parse',
      {
        market: 'cairo',
        message:
          'عايز شقة 3 غرف في التجمع الخامس من ١٢ إلى ١٥ مليون بمقدم ٢ مليون تقسيط على ٨ سنين خلال شهرين',
      },
      { Cookie: buyerCookie }
    );
    assert.equal(arRes.status, 200);
    assert.equal(arRes.body.parsedBrief.district, 'Fifth Settlement');
    assert.equal(arRes.body.parsedBrief.unitType, '3BR Apartment');
    assert.equal(arRes.body.parsedBrief.budgetMin, 12_000_000);
    assert.equal(arRes.body.parsedBrief.budgetMax, 15_000_000);
    assert.equal(arRes.body.parsedBrief.currency, 'EGP');
    assert.equal(arRes.body.parsedBrief.paymentMode, 'installments');
    assert.equal(arRes.body.parsedBrief.downPayment, 2_000_000);
    assert.equal(arRes.body.parsedBrief.timelineDays, 60);
    assert.equal(arRes.body.clarityScore, 100);
    assert.deepEqual(arRes.body.missingFields, []);
  });

  it('4. BPI Upgrades (explorer -> silver -> gold) & Merit Matcher Tier Routing', async () => {
    const onboard = await api<{ buyer: { blindBuyerId: string } }>('POST', '/api/buyers/onboard', {
      phone: '+201122334455',
      market: 'cairo',
    });
    const buyerId = onboard.body.buyer.blindBuyerId;
    const buyerCookie = cookieFrom(onboard);

    // Explorer brief -> strictly standard/pro brokers (NEVER elite)
    const expBrief = await api<{
      brief: { id: string; intentTier: string };
      matchedBrokers: Array<{ id: string; tier: string }>;
    }>(
      'POST',
      `/api/buyers/${buyerId}/briefs`,
      {
        district: 'New Cairo',
        unitType: '3BR Apartment',
        budgetMin: 11_000_000,
        budgetMax: 15_000_000,
        paymentMode: 'installments',
        downPayment: 1_500_000,
        timelineDays: 90,
        notes: 'Explorer brief in New Cairo',
      },
      { Cookie: buyerCookie }
    );
    assert.equal(expBrief.status, 201);
    assert.ok(expBrief.body.matchedBrokers.length > 0);
    assert.ok(
      expBrief.body.matchedBrokers.every((b) => b.tier === 'standard' || b.tier === 'pro'),
      'Explorer tier must only route to standard/pro brokers'
    );

    // Upgrade to Silver -> refundable hold pre-authorized, routes to pro/elite
    const silverRes = await api<{
      buyer: { intentTier: string; holdStatus: string; holdAmountDisplay: string; trustScore: number };
    }>('POST', `/api/buyers/${buyerId}/verify-bpi`, { targetTier: 'silver' }, { Cookie: buyerCookie });
    assert.equal(silverRes.status, 200);
    assert.equal(silverRes.body.buyer.intentTier, 'silver');
    assert.equal(silverRes.body.buyer.holdStatus, 'pre_authorized');
    assert.match(silverRes.body.buyer.holdAmountDisplay, /EGP 10,000/);

    const silverBrief = await api<{
      matchedBrokers: Array<{ id: string; tier: string }>;
    }>(
      'POST',
      `/api/buyers/${buyerId}/briefs`,
      {
        district: 'Fifth Settlement',
        unitType: '3BR Apartment',
        budgetMin: 12_000_000,
        budgetMax: 16_000_000,
        paymentMode: 'installments',
        downPayment: 2_000_000,
        timelineDays: 60,
      },
      { Cookie: buyerCookie }
    );
    assert.equal(silverBrief.status, 201);
    assert.ok(
      silverBrief.body.matchedBrokers.every((b) => b.tier === 'pro' || b.tier === 'elite'),
      'Silver tier must route to pro/elite brokers'
    );

    // Upgrade to Gold -> budget band badge verified, routes to top elite brokers
    const goldRes = await api<{
      buyer: { intentTier: string; financialBadge: string; trustScore: number };
    }>(
      'POST',
      `/api/buyers/${buyerId}/verify-bpi`,
      {
        targetTier: 'gold',
        budgetBandMin: 12_000_000,
        budgetBandMax: 16_000_000,
        proofSource: 'Zero-Retention Bank Band Check',
      },
      { Cookie: buyerCookie }
    );
    assert.equal(goldRes.status, 200);
    assert.equal(goldRes.body.buyer.intentTier, 'gold');
    assert.equal(goldRes.body.buyer.financialBadge, 'Budget Band Verified: EGP 12M-16M');
    assert.ok(goldRes.body.buyer.trustScore >= 92);

    const goldBrief = await api<{
      matchedBrokers: Array<{ id: string; tier: string }>;
    }>(
      'POST',
      `/api/buyers/${buyerId}/briefs`,
      {
        district: 'New Cairo',
        unitType: '4BR Villa',
        budgetMin: 14_000_000,
        budgetMax: 18_000_000,
        paymentMode: 'cash',
        downPayment: 16_000_000,
        timelineDays: 30,
      },
      { Cookie: buyerCookie }
    );
    assert.equal(goldBrief.status, 201);
    assert.equal(goldBrief.body.matchedBrokers.length, 3);
    assert.ok(
      goldBrief.body.matchedBrokers.every((b) => b.tier === 'elite'),
      'Gold tier must route exclusively to top Elite brokers'
    );
  });

  it('5. Broker License Validation, Zero-PII Feed & AI Proposal Bait-Price Auditor', async () => {
    // Reject bad license format
    const invalidBroker = await api('POST', '/api/brokers/register', {
      name: 'Fake Broker',
      agencyName: 'Unlicensed Co',
      market: 'cairo',
      districts: ['New Cairo'],
      licenseAuthority: 'GOEIC',
      licenseNumber: 'INVALID-12',
    });
    assert.equal(invalidBroker.status, 400);

    // Accept valid GOEIC license
    const validBroker = await api<{ broker: { id: string; licenseVerified: boolean; tier: string } }>(
      'POST',
      '/api/brokers/register',
      {
        name: 'Youssef El-Masry',
        agencyName: 'Cairo Verified Estates',
        market: 'cairo',
        districts: ['New Cairo', 'Fifth Settlement'],
        licenseAuthority: 'GOEIC',
        licenseNumber: 'GOEIC-2026-9941',
      }
    );
    assert.equal(validBroker.status, 201);
    assert.equal(validBroker.body.broker.licenseVerified, true);
    const newBrokerId = validBroker.body.broker.id;
    const newBrokerCookie = cookieFrom(validBroker);

    // Broker feed has anonymous briefs with ZERO buyer phone numbers
    const feed = await api<{ briefs: Array<Record<string, unknown>> }>(
      'GET',
      `/api/brokers/${newBrokerId}/feed`,
      undefined,
      { Cookie: newBrokerCookie }
    );
    assert.equal(feed.status, 200);
    assert.equal(JSON.stringify(feed.body).includes('+2010'), false);

    // Submit a bait-and-switch low-price proposal + leaked WhatsApp in notes
    const baitProposal = await api<{
      proposal: {
        id: string;
        notes: string;
        aiAudit: {
          pricePerSqm: number;
          marketMedianPerSqm: number;
          baitPriceFlag: boolean;
          warnings: string[];
        };
      };
      notesRedacted: boolean;
      complianceStrike: boolean;
    }>(
      'POST',
      '/api/proposals',
      {
        briefId: 'BRF-CAI-4821',
        brokerId: newBrokerId,
        projectName: 'Mirage Flash Unit',
        district: 'Fifth Settlement',
        unitType: '3BR Apartment',
        areaSqm: 200,
        totalPrice: 7_400_000, // EGP 37,000/sqm — 50% below Fifth Settlement 74,000/sqm median!
        downPayment: 740_000,
        installmentYears: 10,
        maintenanceFeePct: 12,
        deliveryYear: 2028,
        notes: 'Super urgent deal! WhatsApp me on 01098765432 to reserve.',
      },
      { Cookie: newBrokerCookie }
    );
    assert.equal(baitProposal.status, 201);
    assert.equal(baitProposal.body.proposal.aiAudit.baitPriceFlag, true);
    assert.ok(baitProposal.body.proposal.aiAudit.warnings.length >= 2);
    assert.equal(baitProposal.body.notesRedacted, true);
    assert.equal(baitProposal.body.complianceStrike, true);
    assert.match(baitProposal.body.proposal.notes, /\[REDACTED BY VEIL SHIELD\]/);
    assert.equal(baitProposal.body.proposal.notes.includes('01098765432'), false);

    const cairoBuyerCookie = await loginBuyerDemo('cairo');
    const listProposals = await api<{ proposals: Array<{ id: string }> }>(
      'GET',
      '/api/briefs/BRF-CAI-4821/proposals',
      undefined,
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(listProposals.status, 200);
    assert.ok(listProposals.body.proposals.length >= 3);
  });

  it('6. Real-Time Anti-Leakage Guardian (English, Arabic-Indic & WhatsApp) + Quiet Hours + Burn the Bridge (410)', async () => {
    const buyerCookie = await loginBuyerDemo('cairo');
    const broker2Cookie = await loginBrokerLicense('GOEIC-2022-7731');

    // Open a dedicated masked session for testing anti-leakage + burn
    const sessRes = await api<{ session: { id: string; proxyDid: string; status: string } }>(
      'POST',
      '/api/sessions',
      { briefId: 'BRF-CAI-4821', brokerId: 'BRK-CAI-02' },
      { Cookie: buyerCookie }
    );
    assert.equal(sessRes.status, 201);
    const sessionId = sessRes.body.session.id;
    assert.match(sessRes.body.session.proxyDid, /^\+20 2 /);

    const brokerBefore = instance.coreDb.getBroker('BRK-CAI-02')!;
    const initialMerit = brokerBefore.meritScore;
    const initialStrikes = brokerBefore.complianceStrikes;

    // Legitimate real estate price message must NOT be falsely redacted
    const cleanMsg = await api<{ message: { redacted: boolean; body: string }; complianceStrike: boolean }>(
      'POST',
      `/api/sessions/${sessionId}/messages`,
      {
        senderRole: 'broker',
        body: 'Hyde Park 3BR is 14,950,000 EGP for 205 sqm with 10% down payment over 8 years.',
      },
      { Cookie: broker2Cookie }
    );
    assert.equal(cleanMsg.status, 201);
    assert.equal(cleanMsg.body.message.redacted, false);
    assert.equal(cleanMsg.body.complianceStrike, false);

    // 1) English phone leak
    const leakEn = await api<{ message: { redacted: boolean; body: string }; complianceStrike: boolean }>(
      'POST',
      `/api/sessions/${sessionId}/messages`,
      { senderRole: 'broker', body: 'Call me directly on 01012345678 for the floorplan.' },
      { Cookie: broker2Cookie }
    );
    assert.equal(leakEn.status, 201);
    assert.equal(leakEn.body.message.redacted, true);
    assert.equal(leakEn.body.complianceStrike, true);
    assert.match(leakEn.body.message.body, /\[REDACTED BY VEIL SHIELD\]/);
    assert.equal(leakEn.body.message.body.includes('01012345678'), false);

    // 2) Arabic-Indic numerals leak: ٠١٠١٢٣٤٥٦٧٨
    const leakArDigits = await api<{
      message: { redacted: boolean; body: string };
      complianceStrike: boolean;
    }>(
      'POST',
      `/api/sessions/${sessionId}/messages`,
      {
        senderRole: 'broker',
        body: 'ممكن تكلمني على رقمي ٠١٠١٢٣٤٥٦٧٨ دلوقتي',
      },
      { Cookie: broker2Cookie }
    );
    assert.equal(leakArDigits.status, 201);
    assert.equal(leakArDigits.body.message.redacted, true);
    assert.equal(leakArDigits.body.complianceStrike, true);
    assert.match(leakArDigits.body.message.body, /\[REDACTED BY VEIL SHIELD\]/);
    assert.equal(leakArDigits.body.message.body.includes('٠١٠١٢٣٤٥٦٧٨'), false);

    // 3) WhatsApp solicitation + Arabic spelled digits
    const leakWhatsapp = await api<{
      message: { redacted: boolean; body: string };
      complianceStrike: boolean;
    }>(
      'POST',
      `/api/sessions/${sessionId}/messages`,
      {
        senderRole: 'broker',
        body: 'ابعتلي واتساب على صفر واحد صفر واحد اتنين تلاتة',
      },
      { Cookie: broker2Cookie }
    );
    assert.equal(leakWhatsapp.status, 201);
    assert.equal(leakWhatsapp.body.message.redacted, true);
    assert.equal(leakWhatsapp.body.complianceStrike, true);
    assert.match(leakWhatsapp.body.message.body, /\[REDACTED BY VEIL SHIELD\]/);

    // Verify automatic broker Merit Score strikes applied
    const brokerAfter = instance.coreDb.getBroker('BRK-CAI-02')!;
    assert.equal(brokerAfter.complianceStrikes, initialStrikes + 3);
    assert.ok(brokerAfter.meritScore < initialMerit);

    // Active daytime call connects cleanly
    const callOk = await api<{ connected: boolean; proxyDid: string; whisper: string }>(
      'POST',
      `/api/sessions/${sessionId}/call`,
      { callerRole: 'broker', simulatedHour: 14 },
      { Cookie: broker2Cookie }
    );
    assert.equal(callOk.status, 200);
    assert.equal(callOk.body.connected, true);
    assert.equal(callOk.body.proxyDid, sessRes.body.session.proxyDid);

    // Quiet hours call at 23:00 is blocked
    const callQuiet = await api<{ connected: boolean; code: string }>(
      'POST',
      `/api/sessions/${sessionId}/call`,
      { callerRole: 'broker', simulatedHour: 23 },
      { Cookie: broker2Cookie }
    );
    assert.equal(callQuiet.status, 403);
    assert.equal(callQuiet.body.code, 'QUIET_HOURS_ACTIVE');

    // BURN THE BRIDGE (<200ms) — strictly by owning buyer
    const burnRes = await api<{
      session: { status: string; burnedAt: string; burnLatencyMs: number };
      burnLatencyMs: number;
    }>(
      'POST',
      `/api/sessions/${sessionId}/burn`,
      {
        reason: 'Pushy broker tried to leak WhatsApp off-platform',
      },
      { Cookie: buyerCookie }
    );
    assert.equal(burnRes.status, 200);
    assert.equal(burnRes.body.session.status, 'burned');
    assert.ok(burnRes.body.burnLatencyMs < 200, `Burn took ${burnRes.body.burnLatencyMs}ms (must be <200ms)`);
    assert.equal(instance.vaultDb.getActiveProxyRoute(sessionId), null);

    // Subsequent broker redial MUST return HTTP 410 BRIDGE_BURNED
    const redialRes = await api<{ error: string; code: string }>(
      'POST',
      `/api/sessions/${sessionId}/call`,
      { callerRole: 'broker' },
      { Cookie: broker2Cookie }
    );
    assert.equal(redialRes.status, 410);
    assert.equal(redialRes.body.code, 'BRIDGE_BURNED');

    // Subsequent message attempt MUST also return HTTP 410 BRIDGE_BURNED
    const msgAfterBurn = await api<{ code: string }>(
      'POST',
      `/api/sessions/${sessionId}/messages`,
      {
        senderRole: 'broker',
        body: 'Are you still there?',
      },
      { Cookie: broker2Cookie }
    );
    assert.equal(msgAfterBurn.status, 410);
    assert.equal(msgAfterBurn.body.code, 'BRIDGE_BURNED');
  });

  it('7. QR Viewing Check-In Silver Hold Release + 3-Strike Bait Auto-Suspension', async () => {
    const dubaiBuyerCookie = await loginBuyerDemo('dubai');
    const dubaiBrokerCookie = await loginBrokerLicense('RERA-48219');

    // 1) Release Silver refundable hold on seeded Dubai Silver buyer BUY-7104 via QR Viewing Pass
    const viewingRes = await api<{ viewing: { id: string; qrToken: string; status: string } }>(
      'POST',
      '/api/sessions/SES-DXB-7104/viewings',
      { projectName: 'Park Horizon — Dubai Hills', scheduledAt: '2026-12-10T11:00:00Z' },
      { Cookie: dubaiBuyerCookie }
    );
    assert.equal(viewingRes.status, 201);
    const { id: viewingId, qrToken } = viewingRes.body.viewing;

    // Wrong QR token rejected
    const badQr = await api(
      'POST',
      `/api/viewings/${viewingId}/checkin`,
      {
        role: 'broker',
        qrToken: 'WRONG-TOKEN',
      },
      { Cookie: dubaiBrokerCookie }
    );
    assert.equal(badQr.status, 403);

    // Broker checks in
    const brokerCheck = await api<{ viewing: { checkedInBroker: boolean; status: string } }>(
      'POST',
      `/api/viewings/${viewingId}/checkin`,
      { role: 'broker', qrToken },
      { Cookie: dubaiBrokerCookie }
    );
    assert.equal(brokerCheck.status, 200);
    assert.equal(brokerCheck.body.viewing.checkedInBroker, true);
    assert.equal(brokerCheck.body.viewing.status, 'scheduled');

    // Buyer checks in with confirmed accurate pricing -> completes viewing & releases Silver hold!
    const buyerCheck = await api<{
      viewing: { status: string; priceAccuracyConfirmed: boolean };
      buyer: { holdStatus: string };
      holdReleased: boolean;
    }>(
      'POST',
      `/api/viewings/${viewingId}/checkin`,
      {
        role: 'buyer',
        qrToken,
        priceAccuracyConfirmed: true,
      },
      { Cookie: dubaiBuyerCookie }
    );
    assert.equal(buyerCheck.status, 200);
    assert.equal(buyerCheck.body.viewing.status, 'completed');
    assert.equal(buyerCheck.body.viewing.priceAccuracyConfirmed, true);
    assert.equal(buyerCheck.body.holdReleased, true);
    assert.equal(buyerCheck.body.buyer.holdStatus, 'released');

    // 2) 3-strike bait-price auto-suspension test on a fresh broker
    const regBaitBroker = await api<{ broker: { id: string } }>('POST', '/api/brokers/register', {
      name: 'Bait Test Broker',
      agencyName: 'Flash Deals LLC',
      market: 'dubai',
      districts: ['Dubai Marina'],
      licenseAuthority: 'DLD_RERA',
      licenseNumber: 'RERA-88123',
    });
    const baitBrokerId = regBaitBroker.body.broker.id;
    const baitBrokerCookie = cookieFrom(regBaitBroker);

    const baitSess = await api<{ session: { id: string } }>(
      'POST',
      '/api/sessions',
      {
        briefId: 'BRF-DXB-7104',
        brokerId: baitBrokerId,
      },
      { Cookie: dubaiBuyerCookie }
    );
    const baitSessionId = baitSess.body.session.id;

    for (let strikeNum = 1; strikeNum <= 3; strikeNum++) {
      const vw = await api<{ viewing: { id: string; qrToken: string } }>(
        'POST',
        `/api/sessions/${baitSessionId}/viewings`,
        { projectName: `Bait Unit #${strikeNum}`, scheduledAt: `2026-12-1${strikeNum}T10:00:00Z` },
        { Cookie: dubaiBuyerCookie }
      );
      const chk = await api<{
        broker: { suspended: boolean };
        brokerAutoSuspended: boolean;
      }>(
        'POST',
        `/api/viewings/${vw.body.viewing.id}/checkin`,
        {
          role: 'buyer',
          qrToken: vw.body.viewing.qrToken,
          priceAccuracyConfirmed: false,
        },
        { Cookie: dubaiBuyerCookie }
      );
      assert.equal(chk.status, 200);
      if (strikeNum < 3) {
        assert.equal(chk.body.broker.suspended, false);
        assert.equal(chk.body.brokerAutoSuspended, false);
      } else {
        assert.equal(chk.body.broker.suspended, true);
        assert.equal(chk.body.brokerAutoSuspended, true);
      }
    }

    // Auto-suspended broker is blocked from submitting new proposals
    const blockedProp = await api<{ code: string }>(
      'POST',
      '/api/proposals',
      {
        briefId: 'BRF-DXB-7104',
        brokerId: baitBrokerId,
        projectName: 'Blocked Unit',
        district: 'Dubai Marina',
        unitType: '2BR Apartment',
        areaSqm: 120,
        totalPrice: 2_900_000,
        downPayment: 580_000,
        installmentYears: 5,
        maintenanceFeePct: 5,
        deliveryYear: 2027,
      },
      { Cookie: baitBrokerCookie }
    );
    assert.equal(blockedProp.status, 403);
    assert.equal(blockedProp.body.code, 'BROKER_SUSPENDED');
  });

  it('8. Smart Reveal (Vault-Only Encrypted KYC + Master Certificate) & Double-Blind Review Reveal', async () => {
    const cairoBuyerCookie = await loginBuyerDemo('cairo');
    const cairoBrokerCookie = await loginBrokerLicense('GOEIC-2023-4102');
    const secretName = 'Tarek Mahmoud SecretLegalName';
    const secretNatId = '29001012109988';

    // Execute Smart Reveal on seeded Cairo Gold session SES-CAI-4821
    const revealRes = await api<{
      session: { status: string; clientProtectionCertId: string; revealedAt: string };
      certificate: {
        certId: string;
        kycStoredInVaultOnly: boolean;
        retentionYears: number;
        developerCommissionAmount: number;
        buyerClosingPerks: string[];
      };
    }>(
      'POST',
      '/api/sessions/SES-CAI-4821/smart-reveal',
      {
        legalFullName: secretName,
        nationalIdOrPassport: secretNatId,
        unitCode: 'MV-PARC-B14-302',
        agreedPrice: 14_200_000,
      },
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(revealRes.status, 201);
    assert.equal(revealRes.body.session.status, 'revealed');
    assert.match(revealRes.body.certificate.certId, /^CERT-VEIL-CAIRO-/);
    assert.equal(revealRes.body.certificate.kycStoredInVaultOnly, true);
    assert.equal(revealRes.body.certificate.retentionYears, 5);
    assert.ok(revealRes.body.certificate.developerCommissionAmount > 0);
    assert.ok(
      revealRes.body.certificate.buyerClosingPerks.some((p) => p.includes('Legal Contract Audit'))
    );
    assert.ok(
      revealRes.body.certificate.buyerClosingPerks.some((p) => p.includes('Snagging Credit'))
    );

    // Prove ZERO plaintext KYC in core_zero_pii.db AND privacy_vault_encrypted.db!
    const coreRaw = fs.readFileSync(coreDbPath);
    assert.equal(coreRaw.includes(Buffer.from(secretName)), false);
    assert.equal(coreRaw.includes(Buffer.from(secretNatId)), false);

    const vaultRaw = fs.readFileSync(vaultDbPath);
    assert.equal(vaultRaw.includes(Buffer.from(secretName)), false);
    assert.equal(vaultRaw.includes(Buffer.from(secretNatId)), false);

    // Double-Blind Review: Step 1 — Buyer submits, MUST remain hidden!
    const buyerRev = await api<{
      review: {
        buyerSubmitted: boolean;
        brokerSubmitted: boolean;
        revealed: boolean;
        buyerRating?: unknown;
        brokerRating?: unknown;
      };
    }>(
      'POST',
      '/api/sessions/SES-CAI-4821/reviews',
      {
        role: 'buyer',
        score: 5,
        flags: { accuratePricing: true, zeroPushiness: true },
        comment: 'Transparent numbers and zero spam.',
      },
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(buyerRev.status, 200);
    assert.equal(buyerRev.body.review.buyerSubmitted, true);
    assert.equal(buyerRev.body.review.brokerSubmitted, false);
    assert.equal(buyerRev.body.review.revealed, false);
    assert.equal(buyerRev.body.review.buyerRating, undefined);
    assert.equal(buyerRev.body.review.brokerRating, undefined);

    // Session GET also keeps review hidden before 2nd party submits
    const sessionCheck = await api<{
      review: { revealed: boolean; buyerRating?: unknown; brokerRating?: unknown };
    }>('GET', '/api/sessions/SES-CAI-4821', undefined, { Cookie: cairoBuyerCookie });
    assert.equal(sessionCheck.status, 200);
    assert.equal(sessionCheck.body.review.revealed, false);
    assert.equal(sessionCheck.body.review.buyerRating, undefined);

    // Double-Blind Review: Step 2 — Broker submits, BOTH reveal simultaneously!
    const brokerRev = await api<{
      review: {
        buyerSubmitted: boolean;
        brokerSubmitted: boolean;
        revealed: boolean;
        buyerRating?: { score: number; comment: string };
        brokerRating?: { score: number; comment: string };
      };
    }>(
      'POST',
      '/api/sessions/SES-CAI-4821/reviews',
      {
        role: 'broker',
        score: 5,
        flags: { clearRequirements: true, respectful: true },
        comment: 'Decisive Gold buyer with verified budget band.',
      },
      { Cookie: cairoBrokerCookie }
    );
    assert.equal(brokerRev.status, 200);
    assert.equal(brokerRev.body.review.buyerSubmitted, true);
    assert.equal(brokerRev.body.review.brokerSubmitted, true);
    assert.equal(brokerRev.body.review.revealed, true);
    assert.equal(brokerRev.body.review.buyerRating?.score, 5);
    assert.equal(brokerRev.body.review.brokerRating?.score, 5);
  });

  it('9. Internal Ops Overview Split-Brain Verification & Broker Suspend Toggle', async () => {
    const opsCookie = await loginOpsDemo();
    const opsRes = await api<{
      splitBrainVerified: boolean;
      metrics: { totalBuyers: number; revealedDeals: number; burnedSessions: number };
      coreDbSample: { piiColumnsPresent: boolean; buyersTableColumns: string[] };
      vaultDbSample: {
        encryptionAlgorithm: string;
        plaintextExposed: boolean;
        identities: Array<{ encryptedPhonePreview: { algorithm: string } }>;
        kycRecords: Array<{ certId: string; retentionYears: number }>;
      };
      certificates: Array<{ certId: string }>;
    }>('GET', '/api/ops/overview', undefined, { Cookie: opsCookie });

    assert.equal(opsRes.status, 200);
    assert.equal(opsRes.body.splitBrainVerified, true);
    assert.equal(opsRes.body.coreDbSample.piiColumnsPresent, false);
    assert.equal(opsRes.body.vaultDbSample.encryptionAlgorithm, 'AES-256-GCM');
    assert.equal(opsRes.body.vaultDbSample.plaintextExposed, false);
    assert.ok(opsRes.body.vaultDbSample.identities.length >= 3);
    assert.ok(opsRes.body.vaultDbSample.kycRecords.length >= 1);
    assert.ok(opsRes.body.certificates.length >= 1);

    // Ensure Ops Overview response itself NEVER exposes any plaintext phone or KYC
    const serializedOps = JSON.stringify(opsRes.body);
    assert.equal(serializedOps.includes('01055588991'), false);
    assert.equal(serializedOps.includes('01099994821'), false);
    assert.equal(serializedOps.includes('SecretLegalName'), false);
    assert.equal(serializedOps.includes('29001012109988'), false);

    // Manual broker suspend & reinstate
    const susp = await api<{ broker: { suspended: boolean } }>(
      'POST',
      '/api/ops/brokers/BRK-CAI-06/suspend',
      { suspended: true, reason: 'Ops audit review' },
      { Cookie: opsCookie }
    );
    assert.equal(susp.status, 200);
    assert.equal(susp.body.broker.suspended, true);

    const reinstate = await api<{ broker: { suspended: boolean } }>(
      'POST',
      '/api/ops/brokers/BRK-CAI-06/suspend',
      { suspended: false, reason: 'Cleared after compliance training' },
      { Cookie: opsCookie }
    );
    assert.equal(reinstate.status, 200);
    assert.equal(reinstate.body.broker.suspended, false);
  });

  it('10. Edge Cases: Anti-Leakage Vectors, Installment Math Bait, REGA_FAL License & Error Safety', async () => {
    // Additional anti-leakage vectors
    const vectors = [
      '+971 50 123 4567',
      '050-987-6543',
      '0 1 0 1 2 3 4 5 6 7 8',
      'Reach me at zero one zero two three four five',
      'Ping @dubai_vip_broker or sales@agency.ae',
      'Click https://wa.me/201012345678 right now',
    ];
    for (const sample of vectors) {
      const scan = scanAndScrubLeakage(sample);
      assert.equal(scan.redacted, true, `Expected vector to be redacted: ${sample}`);
      assert.match(scan.cleanedBody, /\[REDACTED BY VEIL SHIELD\]/);
    }

    // Unrealistic installment math triggers baitPriceFlag
    const mathBait = auditProposal({
      market: 'cairo',
      district: 'New Cairo',
      areaSqm: 200,
      totalPrice: 14_400_000, // 72,000/sqm (fair price/sqm)
      downPayment: 1_440_000,
      installmentYears: 8,
      monthlyInstallment: 40_000, // True monthly is 135,000/mo -> artificially understated!
      maintenanceFeePct: 8,
      deliveryYear: 2028,
    });
    assert.equal(mathBait.aiAudit.baitPriceFlag, true);
    assert.ok(mathBait.aiAudit.warnings.some((w) => w.includes('Unrealistic installment math')));

    // License format validation across GOEIC, DLD_RERA, REGA_FAL
    assert.equal(validateBrokerLicense('GOEIC', 'GOEIC-2026-4410').valid, true);
    assert.equal(validateBrokerLicense('DLD_RERA', 'RERA-48219').valid, true);
    assert.equal(validateBrokerLicense('REGA_FAL', 'FAL-1100234567').valid, true);
    assert.equal(validateBrokerLicense('REGA_FAL', 'BAD-99').valid, false);

    // Duplicate Smart Reveal returns 409 cleanly
    const cairoBuyerCookie = await loginBuyerDemo('cairo');
    const dupReveal = await api<{ code: string }>(
      'POST',
      '/api/sessions/SES-CAI-4821/smart-reveal',
      {
        legalFullName: 'Duplicate Check Name',
        nationalIdOrPassport: '29901011234567',
        unitCode: 'MV-PARC-B14-302',
        agreedPrice: 14_200_000,
      },
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(dupReveal.status, 409);
    assert.equal(dupReveal.body.code, 'ALREADY_REVEALED');

    // Unknown API route returns clean JSON 404
    const notFound = await api<{ code: string }>('GET', '/api/does-not-exist');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.body.code, 'NOT_FOUND');

    // Malformed JSON returns safe 400 without leaking stack trace
    const malformed = await fetch(`${baseUrl}/api/buyers/onboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"broken_json":',
    });
    assert.equal(malformed.status, 400);
    const malformedJson = (await malformed.json()) as { code: string; stack?: unknown };
    assert.equal(malformedJson.code, 'INVALID_JSON');
    assert.equal(malformedJson.stack, undefined);
  });

  it('11. Security Regression: Check-In Idempotency, Session Token Expiry, Cross-Market Isolation & Headers', async () => {
    // 1) Helmet CSP & RateLimit headers present on /api/health
    const hRes = await api('GET', '/api/health');
    assert.equal(hRes.status, 200);
    assert.ok(hRes.headers.get('content-security-policy')?.includes("default-src 'self'"));
    assert.ok(hRes.headers.get('ratelimit') !== null);

    // 2) Server-side session token expiry enforced (rejects expired >7d token)
    const expiredToken = instance.vaultCrypto.signSessionToken({
      role: 'buyer',
      actorId: 'BUY-4821',
      issuedAt: Date.now() - 8 * 24 * 60 * 60 * 1000,
    });
    assert.equal(instance.vaultCrypto.verifySessionToken(expiredToken), null);

    const validToken = instance.vaultCrypto.signSessionToken({
      role: 'buyer',
      actorId: 'BUY-4821',
      issuedAt: Date.now(),
    });
    assert.equal(instance.vaultCrypto.verifySessionToken(validToken)?.actorId, 'BUY-4821');

    // 3) Inverted Gold BPI budget band rejected with 400
    const cairoBuyerCookie = await loginBuyerDemo('cairo');
    const dubaiBrokerCookie = await loginBrokerLicense('RERA-48219');

    const badBand = await api<{ code: string }>(
      'POST',
      '/api/buyers/BUY-4821/verify-bpi',
      {
        targetTier: 'gold',
        budgetBandMin: 20_000_000,
        budgetBandMax: 10_000_000,
      },
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(badBand.status, 400);
    assert.equal(badBand.body.code, 'VALIDATION_ERROR');

    // 4) Cross-market proposal & session rejected (Dubai broker on Cairo brief)
    const crossProp = await api<{ code: string }>(
      'POST',
      '/api/proposals',
      {
        briefId: 'BRF-CAI-4821',
        brokerId: 'BRK-DXB-01',
        projectName: 'Cross Market Test',
        district: 'Dubai Hills',
        unitType: '3BR Apartment',
        areaSqm: 180,
        totalPrice: 3_000_000,
        downPayment: 600_000,
        installmentYears: 5,
        maintenanceFeePct: 5,
        deliveryYear: 2027,
      },
      { Cookie: dubaiBrokerCookie }
    );
    assert.equal(crossProp.status, 400);
    assert.equal(crossProp.body.code, 'MARKET_MISMATCH');

    const crossSess = await api<{ code: string }>(
      'POST',
      '/api/sessions',
      {
        briefId: 'BRF-CAI-4821',
        brokerId: 'BRK-DXB-01',
      },
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(crossSess.status, 400);
    assert.equal(crossSess.body.code, 'MARKET_MISMATCH');

    // 5) Duplicate buyer check-in on SAME viewing cannot replay bait strikes to auto-suspend broker
    const idempBroker = await api<{ broker: { id: string } }>('POST', '/api/brokers/register', {
      name: 'Idempotency Broker',
      agencyName: 'Safe Realty',
      market: 'cairo',
      districts: ['New Cairo'],
      licenseAuthority: 'GOEIC',
      licenseNumber: 'GOEIC-2026-7711',
    });
    assert.equal(idempBroker.status, 201);
    const idempBrokerId = idempBroker.body.broker.id;

    const idempSess = await api<{ session: { id: string } }>(
      'POST',
      '/api/sessions',
      {
        briefId: 'BRF-CAI-4821',
        brokerId: idempBrokerId,
      },
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(idempSess.status, 201);

    const idempVw = await api<{ viewing: { id: string; qrToken: string } }>(
      'POST',
      `/api/sessions/${idempSess.body.session.id}/viewings`,
      { projectName: 'Idempotency Check Unit', scheduledAt: '2026-12-20T12:00:00Z' },
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(idempVw.status, 201);

    // Replay buyer check-in with bait flag 4 times on the SAME viewing — only 1 strike should count!
    for (let attempt = 0; attempt < 4; attempt++) {
      const r = await api<{ broker: { complianceStrikes: number; suspended: boolean } }>(
        'POST',
        `/api/viewings/${idempVw.body.viewing.id}/checkin`,
        { role: 'buyer', qrToken: idempVw.body.viewing.qrToken, priceAccuracyConfirmed: false },
        { Cookie: cairoBuyerCookie }
      );
      assert.equal(r.status, 200);
      assert.equal(r.body.broker.complianceStrikes, 1);
      assert.equal(r.body.broker.suspended, false);
    }
  });

  it('12. Upgraded Readiness Probe (GET /api/health) & Production Helmet CSP Directives', async () => {
    const health = await api<{
      ok: boolean;
      status: string;
      splitBrainActive: boolean;
      coreDbReady: boolean;
      vaultDbReady: boolean;
      adapters: { telecom: string; payment: string; kyc: string };
      markets: string[];
    }>('GET', '/api/health');

    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);
    assert.equal(health.body.status, 'healthy');
    assert.equal(health.body.splitBrainActive, true);
    assert.equal(health.body.coreDbReady, true);
    assert.equal(health.body.vaultDbReady, true);
    assert.deepEqual(health.body.adapters, {
      telecom: 'mock',
      payment: 'mock',
      kyc: 'mock',
    });
    assert.deepEqual(health.body.markets, ['cairo', 'dubai', 'riyadh']);

    const csp = health.headers.get('content-security-policy') ?? '';
    assert.ok(csp.includes("script-src 'self'"), `Expected strict script-src in CSP: ${csp}`);
    assert.equal(csp.includes("'unsafe-eval'"), false, 'CSP must never allow unsafe-eval');
    assert.ok(csp.includes('https://fonts.googleapis.com'));
    assert.ok(csp.includes('https://fonts.gstatic.com'));
    assert.ok(csp.includes("img-src 'self' data:"));
  });

  it('13. Production Env Fail-Fast Validation & Ops Admin Auth (401 / 403 / 200)', async () => {
    // 1) Fail-fast env validation in strict production mode
    assert.throws(
      () => loadEnvConfig({ NODE_ENV: 'production', DEMO_MODE: 'false' }),
      /VEIL_VAULT_MASTER_KEY[\s\S]*VEIL_OPS_ADMIN_KEY/
    );

    assert.throws(
      () =>
        loadEnvConfig({
          NODE_ENV: 'production',
          DEMO_MODE: 'false',
          VEIL_VAULT_MASTER_KEY: '0'.repeat(64), // Trivially weak key
          VEIL_OPS_ADMIN_KEY: 'changeme-too-weak-secret-1234',
        }),
      /too weak/i
    );

    const strongMasterKey = crypto.randomBytes(32).toString('hex');
    const strongOpsKey = `veil-ops-${crypto.randomBytes(24).toString('base64url')}`;

    const validProdEnv = loadEnvConfig({
      NODE_ENV: 'production',
      DEMO_MODE: 'false',
      VEIL_VAULT_MASTER_KEY: strongMasterKey,
      VEIL_OPS_ADMIN_KEY: strongOpsKey,
    });
    assert.equal(validProdEnv.strictProduction, true);
    assert.equal(validProdEnv.opsAdminKey, strongOpsKey);

    // DEMO_MODE=true in production permits demo boot cleanly
    const demoProdEnv = loadEnvConfig({
      NODE_ENV: 'production',
      DEMO_MODE: 'true',
    });
    assert.equal(demoProdEnv.strictProduction, false);

    // 2) Live HTTP enforcement of requireOpsAdmin when NODE_ENV=production & DEMO_MODE=false
    const savedNodeEnv = process.env.NODE_ENV;
    const savedDemoMode = process.env.DEMO_MODE;
    const savedMasterKey = process.env.VEIL_VAULT_MASTER_KEY;
    const savedOpsKey = process.env.VEIL_OPS_ADMIN_KEY;

    const prodTempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'veil-prod-ops-test-'));
    let prodInstance: VeilAppInstance | undefined;
    let prodServer: http.Server | undefined;

    try {
      process.env.NODE_ENV = 'production';
      process.env.DEMO_MODE = 'false';
      process.env.VEIL_VAULT_MASTER_KEY = strongMasterKey;
      process.env.VEIL_OPS_ADMIN_KEY = strongOpsKey;

      prodInstance = createApp({
        coreDbPath: path.join(prodTempDir, 'core_zero_pii.db'),
        vaultDbPath: path.join(prodTempDir, 'privacy_vault_encrypted.db'),
        serveClient: false,
        seed: true,
        silentLogs: true,
        rateLimitMax: 500,
      });

      prodServer = prodInstance.app.listen(0);
      await new Promise<void>((resolve) => prodServer!.once('listening', resolve));
      const addr = prodServer.address();
      assert.ok(addr && typeof addr === 'object');
      const prodBaseUrl = `http://127.0.0.1:${addr.port}`;

      // Missing X-Ops-Admin-Key -> 401
      const missingRes = await fetch(`${prodBaseUrl}/api/ops/overview`);
      assert.equal(missingRes.status, 401);
      const missingJson = (await missingRes.json()) as { code: string };
      assert.equal(missingJson.code, 'OPS_AUTH_REQUIRED');

      // Wrong X-Ops-Admin-Key -> 403
      const wrongRes = await fetch(`${prodBaseUrl}/api/ops/overview`, {
        headers: { 'X-Ops-Admin-Key': 'wrong-ops-admin-key-value-99999' },
      });
      assert.equal(wrongRes.status, 403);
      const wrongJson = (await wrongRes.json()) as { code: string };
      assert.equal(wrongJson.code, 'OPS_AUTH_FORBIDDEN');

      // Wrong key on mutation endpoint -> 403
      const wrongSuspend = await fetch(`${prodBaseUrl}/api/ops/brokers/BRK-CAI-06/suspend`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Ops-Admin-Key': 'invalid-key',
        },
        body: JSON.stringify({ suspended: true, reason: 'Unauthorized attempt' }),
      });
      assert.equal(wrongSuspend.status, 403);

      // Valid X-Ops-Admin-Key -> 200
      const okRes = await fetch(`${prodBaseUrl}/api/ops/overview`, {
        headers: { 'X-Ops-Admin-Key': strongOpsKey },
      });
      assert.equal(okRes.status, 200);
      const okJson = (await okRes.json()) as { splitBrainVerified: boolean };
      assert.equal(okJson.splitBrainVerified, true);

      const okSuspend = await fetch(`${prodBaseUrl}/api/ops/brokers/BRK-CAI-06/suspend`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Ops-Admin-Key': strongOpsKey,
        },
        body: JSON.stringify({ suspended: true, reason: 'Authorized prod ops check' }),
      });
      assert.equal(okSuspend.status, 200);
    } finally {
      if (prodServer) {
        await new Promise<void>((resolve) => prodServer!.close(() => resolve()));
      }
      prodInstance?.close();
      fs.rmSync(prodTempDir, { recursive: true, force: true });

      if (savedNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = savedNodeEnv;
      if (savedDemoMode === undefined) delete process.env.DEMO_MODE;
      else process.env.DEMO_MODE = savedDemoMode;
      if (savedMasterKey === undefined) delete process.env.VEIL_VAULT_MASTER_KEY;
      else process.env.VEIL_VAULT_MASTER_KEY = savedMasterKey;
      if (savedOpsKey === undefined) delete process.env.VEIL_OPS_ADMIN_KEY;
      else process.env.VEIL_OPS_ADMIN_KEY = savedOpsKey;
    }
  });

  it('14. Idempotent Payment Webhook (POST /api/webhooks/payments) — HMAC Verification & Replay Deduplication', async () => {
    // Onboard a fresh buyer for clean hold lifecycle transitions
    const onboard = await api<{ buyer: { blindBuyerId: string; trustScore: number; holdStatus: string } }>(
      'POST',
      '/api/buyers/onboard',
      { phone: '+971501119988', market: 'dubai' }
    );
    assert.equal(onboard.status, 201);
    const buyerId = onboard.body.buyer.blindBuyerId;
    const webhookSecret = instance.vaultCrypto.getDerivedWebhookSecret();

    const preAuthPayload = {
      eventId: 'evt_pay_preauth_0001',
      eventType: 'hold.pre_authorized',
      blindBuyerId: buyerId,
      holdReference: 'HOLD-DXB-0001',
      amount: 2500,
      currency: 'AED',
    };
    const preAuthRaw = JSON.stringify(preAuthPayload);

    // 1) Missing HMAC signature -> 401 INVALID_WEBHOOK_SIGNATURE
    const noSigRes = await fetch(`${baseUrl}/api/webhooks/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: preAuthRaw,
    });
    assert.equal(noSigRes.status, 401);
    const noSigJson = (await noSigRes.json()) as { code: string };
    assert.equal(noSigJson.code, 'INVALID_WEBHOOK_SIGNATURE');

    // 2) Forged HMAC signature -> 401 INVALID_WEBHOOK_SIGNATURE
    const forgedSig = computeWebhookSignature(preAuthRaw, 'wrong-attacker-secret');
    const forgedRes = await fetch(`${baseUrl}/api/webhooks/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Veil-Webhook-Signature': forgedSig,
      },
      body: preAuthRaw,
    });
    assert.equal(forgedRes.status, 401);
    const forgedJson = (await forgedRes.json()) as { code: string };
    assert.equal(forgedJson.code, 'INVALID_WEBHOOK_SIGNATURE');

    // 3) Valid HMAC signature processes webhook ONCE (deduplicated: false)
    const validPreAuthSig = computeWebhookSignature(preAuthRaw, webhookSecret);
    const firstRes = await fetch(`${baseUrl}/api/webhooks/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Veil-Webhook-Signature': validPreAuthSig,
      },
      body: preAuthRaw,
    });
    assert.equal(firstRes.status, 200);
    const firstJson = (await firstRes.json()) as {
      ok: boolean;
      deduplicated: boolean;
      eventId: string;
      buyer: { intentTier: string; holdStatus: string; trustScore: number };
    };
    assert.equal(firstJson.ok, true);
    assert.equal(firstJson.deduplicated, false);
    assert.equal(firstJson.eventId, 'evt_pay_preauth_0001');
    assert.equal(firstJson.buyer.intentTier, 'silver');
    assert.equal(firstJson.buyer.holdStatus, 'pre_authorized');
    const trustAfterFirst = firstJson.buyer.trustScore;

    // 4) Exact replay returns HTTP 200 with deduplicated: true and does NOT re-apply side effects
    const replayRes = await fetch(`${baseUrl}/api/webhooks/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Veil-Webhook-Signature': validPreAuthSig,
      },
      body: preAuthRaw,
    });
    assert.equal(replayRes.status, 200);
    const replayJson = (await replayRes.json()) as {
      ok: boolean;
      deduplicated: boolean;
      eventId: string;
    };
    assert.deepEqual(replayJson, {
      ok: true,
      deduplicated: true,
      eventId: 'evt_pay_preauth_0001',
    });
    assert.equal(instance.coreDb.getBuyer(buyerId)!.trustScore, trustAfterFirst);

    // 5) hold.released webhook with valid signature
    const releaseRaw = JSON.stringify({
      eventId: 'evt_pay_release_0002',
      eventType: 'hold.released',
      blindBuyerId: buyerId,
      holdReference: 'HOLD-DXB-0001',
    });
    const releaseSig = computeWebhookSignature(releaseRaw, webhookSecret);
    const releaseRes = await fetch(`${baseUrl}/api/webhooks/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Veil-Webhook-Signature': releaseSig,
      },
      body: releaseRaw,
    });
    assert.equal(releaseRes.status, 200);
    const releaseJson = (await releaseRes.json()) as {
      ok: boolean;
      deduplicated: boolean;
      buyer: { holdStatus: string; trustScore: number };
    };
    assert.equal(releaseJson.deduplicated, false);
    assert.equal(releaseJson.buyer.holdStatus, 'released');

    // 6) hold.forfeited webhook (sha256= prefixed signature) + replay check ensuring penalty applied only once
    const eventsBeforeForfeit = instance.coreDb.listComplianceEvents(200).length;
    const trustBeforeForfeit = instance.coreDb.getBuyer(buyerId)!.trustScore;
    const forfeitRaw = JSON.stringify({
      eventId: 'evt_pay_forfeit_0003',
      eventType: 'hold.forfeited',
      blindBuyerId: buyerId,
      reason: 'Buyer no-show on confirmed Dubai Hills viewing',
    });
    const forfeitSig = `sha256=${computeWebhookSignature(forfeitRaw, webhookSecret)}`;

    const forfeitFirst = await fetch(`${baseUrl}/api/webhooks/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Veil-Webhook-Signature': forfeitSig,
      },
      body: forfeitRaw,
    });
    assert.equal(forfeitFirst.status, 200);
    const forfeitFirstJson = (await forfeitFirst.json()) as {
      deduplicated: boolean;
      buyer: { holdStatus: string; trustScore: number };
    };
    assert.equal(forfeitFirstJson.deduplicated, false);
    assert.equal(forfeitFirstJson.buyer.holdStatus, 'forfeited');
    assert.equal(forfeitFirstJson.buyer.trustScore, Math.max(0, trustBeforeForfeit - 20));
    assert.equal(instance.coreDb.listComplianceEvents(200).length, eventsBeforeForfeit + 1);

    const forfeitReplay = await fetch(`${baseUrl}/api/webhooks/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Veil-Webhook-Signature': forfeitSig,
      },
      body: forfeitRaw,
    });
    assert.equal(forfeitReplay.status, 200);
    const forfeitReplayJson = (await forfeitReplay.json()) as { deduplicated: boolean };
    assert.equal(forfeitReplayJson.deduplicated, true);
    // Trust score & compliance event count MUST remain untouched on replay
    assert.equal(
      instance.coreDb.getBuyer(buyerId)!.trustScore,
      Math.max(0, trustBeforeForfeit - 20)
    );
    assert.equal(instance.coreDb.listComplianceEvents(200).length, eventsBeforeForfeit + 1);
  });

  it('15. Production External Adapters & Full-Stack SPA Static Serving', async () => {
    // 1) Verify all external adapter factories & webhook HMAC helper
    const mockTelecom = createTelecomAdapter('mock');
    assert.equal(mockTelecom.getHealth().configured, true);
    const didAlloc = mockTelecom.allocateProxyDid({
      sessionId: 'SES-TEST-01',
      market: 'cairo',
      ttlSeconds: 3600,
    });
    assert.match(didAlloc.proxyDid, /^\+20 2 /);
    assert.equal(mockTelecom.teardownProxyDid('SES-TEST-01', didAlloc.proxyDid).tornDown, true);

    const cequensAdapter = createTelecomAdapter('cequens_unifonic', {
      CEQUENS_API_KEY: 'test-key-placeholder',
      MENA_DID_POOL_CAIRO: '+20 2 2199 1001,+20 2 2199 1002',
    });
    assert.equal(cequensAdapter.getHealth().configured, true);
    assert.equal(cequensAdapter.getHealth().mode, 'live');

    const telnyxAdapter = createTelecomAdapter('telnyx_livekit', {
      LIVEKIT_URL: 'wss://veil.livekit.cloud',
      LIVEKIT_API_KEY: 'lk_key',
      LIVEKIT_API_SECRET: 'lk_secret',
    });
    assert.equal(telnyxAdapter.getHealth().configured, true);
    assert.equal(
      telnyxAdapter.initiateMaskedCall({
        sessionId: 'SES-LK-1',
        proxyDid: '+971 4 812 1000',
        callerRole: 'buyer',
        market: 'dubai',
      }).mediaProtocol,
      'WEBRTC_SRTP'
    );

    const paymobAdapter = createPaymentAdapter('paymob_egypt', {});
    assert.equal(paymobAdapter.getHealth().configured, false);
    const stripeAdapter = createPaymentAdapter('stripe', {
      STRIPE_SECRET_KEY: 'sk_test_dummy',
      STRIPE_WEBHOOK_SECRET: 'whsec_dummy',
    });
    assert.equal(stripeAdapter.getHealth().configured, true);

    const samplePayload = '{"eventId":"evt_check"}';
    const sig = computeWebhookSignature(samplePayload, 'top-secret-hmac');
    assert.equal(verifyWebhookSignature(samplePayload, sig, 'top-secret-hmac'), true);
    assert.equal(verifyWebhookSignature(samplePayload, `sha256=${sig}`, 'top-secret-hmac'), true);
    assert.equal(verifyWebhookSignature(samplePayload, 'bad-sig', 'top-secret-hmac'), false);

    const valifyAdapter = createKycAdapter('valify_egypt', {});
    assert.equal(valifyAdapter.getHealth().configured, false);
    const sumsubAdapter = createKycAdapter('sumsub', {
      SUMSUB_APP_TOKEN: 'sbx_token',
      SUMSUB_SECRET_KEY: 'sbx_secret',
    });
    assert.equal(sumsubAdapter.getHealth().configured, true);

    // 2) Full-Stack SPA static serving fallback excluding /api/*
    const spaTempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'veil-spa-test-'));
    const distDir = path.join(spaTempDir, 'dist');
    fs.mkdirSync(distDir, { recursive: true });
    fs.writeFileSync(
      path.join(distDir, 'index.html'),
      '<!doctype html><html><body><div id="root">VEIL_SPA_OK</div></body></html>',
      'utf8'
    );

    const spaInstance = createApp({
      coreDbPath: path.join(spaTempDir, 'core_zero_pii.db'),
      vaultDbPath: path.join(spaTempDir, 'privacy_vault_encrypted.db'),
      vaultMasterKeyHex: crypto.randomBytes(32).toString('hex'),
      serveClient: true,
      clientDistDir: distDir,
      seed: false,
      silentLogs: true,
    });
    assert.equal(spaInstance.clientServingActive, true);

    const spaServer = spaInstance.app.listen(0);
    try {
      await new Promise<void>((resolve) => spaServer.once('listening', resolve));
      const addr = spaServer.address();
      assert.ok(addr && typeof addr === 'object');
      const spaBaseUrl = `http://127.0.0.1:${addr.port}`;

      const rootRes = await fetch(`${spaBaseUrl}/`);
      assert.equal(rootRes.status, 200);
      assert.ok((await rootRes.text()).includes('VEIL_SPA_OK'));

      const deepRouteRes = await fetch(`${spaBaseUrl}/buyer/dashboard`);
      assert.equal(deepRouteRes.status, 200);
      assert.ok((await deepRouteRes.text()).includes('VEIL_SPA_OK'));

      const missingApiRes = await fetch(`${spaBaseUrl}/api/nonexistent`);
      assert.equal(missingApiRes.status, 404);
      const missingApiJson = (await missingApiRes.json()) as { code: string };
      assert.equal(missingApiJson.code, 'NOT_FOUND');
    } finally {
      await new Promise<void>((resolve) => spaServer.close(() => resolve()));
      spaInstance.close();
      fs.rmSync(spaTempDir, { recursive: true, force: true });
    }
  });

  it('16. Full Authentication Lifecycle (Buyer OTP, Advisor License, Ops Passkey, Logout & Strict Prod Demo Lock)', async () => {
    // 1) Unauthenticated /api/auth/me -> public
    const anonMe = await api<{ authenticated: boolean; role: string; actorId: string | null; demoMode: boolean }>(
      'GET',
      '/api/auth/me'
    );
    assert.equal(anonMe.status, 200);
    assert.equal(anonMe.body.authenticated, false);
    assert.equal(anonMe.body.role, 'public');
    assert.equal(anonMe.body.actorId, null);
    assert.equal(anonMe.body.demoMode, true);

    // 2) Buyer 2-step OTP flow (wrong OTP -> 401, valid OTP -> 201 + httpOnly cookie)
    const otpPhone = '+201077771234';
    const reqOtp = await api<{ ok: boolean; demoOtpHint?: string }>(
      'POST',
      '/api/auth/buyer/request-otp',
      { phone: otpPhone, market: 'cairo' }
    );
    assert.equal(reqOtp.status, 200);
    assert.equal(reqOtp.body.ok, true);
    assert.equal(reqOtp.body.demoOtpHint, '123456');

    const badOtp = await api<{ code: string }>('POST', '/api/auth/buyer/verify-otp', {
      phone: otpPhone,
      market: 'cairo',
      otp: '999999',
    });
    assert.equal(badOtp.status, 401);
    assert.equal(badOtp.body.code, 'INVALID_OTP');

    const goodOtp = await api<{
      authenticated: boolean;
      role: string;
      actorId: string;
      buyer: { blindBuyerId: string };
      isNew: boolean;
    }>('POST', '/api/auth/buyer/verify-otp', {
      phone: otpPhone,
      market: 'cairo',
      otp: '123456',
      quietHours: { start: '23:00', end: '08:00' },
    });
    assert.equal(goodOtp.status, 201);
    assert.equal(goodOtp.body.authenticated, true);
    assert.equal(goodOtp.body.role, 'buyer');
    assert.equal(goodOtp.body.isNew, true);
    const otpCookie = cookieFrom(goodOtp);

    const buyerMe = await api<{ authenticated: boolean; role: string; actorId: string }>(
      'GET',
      '/api/auth/me',
      undefined,
      { Cookie: otpCookie }
    );
    assert.equal(buyerMe.status, 200);
    assert.equal(buyerMe.body.authenticated, true);
    assert.equal(buyerMe.body.role, 'buyer');
    assert.equal(buyerMe.body.actorId, goodOtp.body.buyer.blindBuyerId);

    // 3) Logout clears session cookie
    const logoutRes = await api<{ ok: boolean; role: string }>('POST', '/api/auth/logout', {}, { Cookie: otpCookie });
    assert.equal(logoutRes.status, 200);
    assert.equal(logoutRes.body.ok, true);
    assert.match(logoutRes.headers.get('set-cookie') ?? '', /veil_session=;/);

    // 4) Advisor license login (wrong license -> 401, valid -> 200 + broker cookie)
    const badBroker = await api<{ code: string }>('POST', '/api/auth/broker/login', {
      licenseNumber: 'GOEIC-0000-0000',
    });
    assert.equal(badBroker.status, 401);
    assert.equal(badBroker.body.code, 'INVALID_CREDENTIALS');

    const goodBroker = await api<{ authenticated: boolean; role: string; actorId: string }>(
      'POST',
      '/api/auth/broker/login',
      { licenseNumber: 'GOEIC-2023-4102', passcode: 'BEITEZNAK-2026' }
    );
    assert.equal(goodBroker.status, 200);
    assert.equal(goodBroker.body.role, 'broker');
    assert.equal(goodBroker.body.actorId, 'BRK-CAI-01');
    const brokerCookie = cookieFrom(goodBroker);

    const brokerMe = await api<{ authenticated: boolean; role: string; actorId: string }>(
      'GET',
      '/api/auth/me',
      undefined,
      { Cookie: brokerCookie }
    );
    assert.equal(brokerMe.status, 200);
    assert.equal(brokerMe.body.role, 'broker');
    assert.equal(brokerMe.body.actorId, 'BRK-CAI-01');

    // 5) Ops login (wrong passkey -> 403, valid -> 200 + ops cookie)
    const badOps = await api<{ code: string }>('POST', '/api/auth/ops/login', { passkey: 'wrong-key' });
    assert.equal(badOps.status, 403);
    assert.equal(badOps.body.code, 'OPS_AUTH_FORBIDDEN');

    const goodOps = await api<{ authenticated: boolean; role: string }>('POST', '/api/auth/ops/login', {
      passkey: 'BEITEZNAK-OPS',
    });
    assert.equal(goodOps.status, 200);
    assert.equal(goodOps.body.role, 'ops');
    const opsCookie = cookieFrom(goodOps);

    const opsMe = await api<{ authenticated: boolean; role: string }>('GET', '/api/auth/me', undefined, {
      Cookie: opsCookie,
    });
    assert.equal(opsMe.status, 200);
    assert.equal(opsMe.body.role, 'ops');

    // 6) Strict non-demo mode blocks /api/auth/*/demo and demo Ops passkey
    const strictTempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'veil-strict-auth-'));
    const strictKey = crypto.randomBytes(32).toString('hex');
    const strictOpsSecret = `ops-secret-${crypto.randomBytes(18).toString('base64url')}`;
    const strictInst = createApp({
      coreDbPath: path.join(strictTempDir, 'core_zero_pii.db'),
      vaultDbPath: path.join(strictTempDir, 'privacy_vault_encrypted.db'),
      vaultMasterKeyHex: strictKey,
      opsAdminKey: strictOpsSecret,
      demoMode: false,
      serveClient: false,
      silentLogs: true,
    });
    const strictSrv = strictInst.app.listen(0);
    try {
      await new Promise<void>((resolve) => strictSrv.once('listening', resolve));
      const addr = strictSrv.address();
      assert.ok(addr && typeof addr === 'object');
      const strictUrl = `http://127.0.0.1:${addr.port}`;

      const meStrict = await (await fetch(`${strictUrl}/api/auth/me`)).json() as { demoMode: boolean };
      assert.equal(meStrict.demoMode, false);

      const blockedBuyerDemo = await fetch(`${strictUrl}/api/auth/buyer/demo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ market: 'cairo' }),
      });
      assert.equal(blockedBuyerDemo.status, 403);

      const blockedBrokerDemo = await fetch(`${strictUrl}/api/auth/broker/demo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ market: 'cairo' }),
      });
      assert.equal(blockedBrokerDemo.status, 403);

      const blockedOpsDemo = await fetch(`${strictUrl}/api/auth/ops/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passkey: 'BEITEZNAK-OPS' }),
      });
      assert.equal(blockedOpsDemo.status, 403);

      const allowedOpsReal = await fetch(`${strictUrl}/api/auth/ops/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passkey: strictOpsSecret }),
      });
      assert.equal(allowedOpsReal.status, 200);
    } finally {
      await new Promise<void>((resolve) => strictSrv.close(() => resolve()));
      strictInst.close();
      fs.rmSync(strictTempDir, { recursive: true, force: true });
    }
  });

  it('17. Strict Cross-Role RBAC Penetration Suite (Public, Buyer, Broker, Ops Isolation)', async () => {
    const cairoBuyerCookie = await loginBuyerDemo('cairo'); // BUY-4821
    const dubaiBuyerCookie = await loginBuyerDemo('dubai'); // BUY-7104
    const cairoBroker1Cookie = await loginBrokerLicense('GOEIC-2023-4102'); // BRK-CAI-01
    const cairoBroker2Cookie = await loginBrokerLicense('GOEIC-2022-7731'); // BRK-CAI-02
    const opsCookie = await loginOpsDemo();

    // A) Public (unauthenticated) MUST receive 401 on ALL private endpoints
    assert.equal((await api('GET', '/api/buyers/BUY-4821')).status, 401);
    assert.equal((await api('POST', '/api/buyers/BUY-4821/verify-bpi', { targetTier: 'silver' })).status, 401);
    assert.equal((await api('POST', '/api/ai/concierge/parse', { message: '3BR in New Cairo', market: 'cairo' })).status, 401);
    assert.equal((await api('GET', '/api/brokers/BRK-CAI-01/feed')).status, 401);
    assert.equal((await api('GET', '/api/briefs/BRF-CAI-4821/proposals')).status, 401);
    assert.equal((await api('GET', '/api/sessions/SES-CAI-4821')).status, 401);
    assert.equal((await api('POST', '/api/sessions/SES-CAI-4821/burn', { reason: 'test' })).status, 401);
    assert.equal((await api('GET', '/api/ops/overview')).status, 401);

    // Public CAN still read public stats & broker directory
    assert.equal((await api('GET', '/api/public/stats?market=cairo')).status, 200);
    assert.equal((await api('GET', '/api/brokers?market=cairo')).status, 200);

    // B) Buyer BUY-4821 CANNOT access other buyers, brokers, or Ops
    assert.equal((await api('GET', '/api/buyers/BUY-7104', undefined, { Cookie: cairoBuyerCookie })).status, 403);
    assert.equal((await api('POST', '/api/buyers/BUY-7104/verify-bpi', { targetTier: 'silver' }, { Cookie: cairoBuyerCookie })).status, 403);
    assert.equal((await api('GET', '/api/brokers/BRK-CAI-01/feed', undefined, { Cookie: cairoBuyerCookie })).status, 403);
    assert.equal((await api('GET', '/api/briefs/BRF-DXB-7104/proposals', undefined, { Cookie: cairoBuyerCookie })).status, 403);
    assert.equal((await api('GET', '/api/sessions/SES-DXB-7104', undefined, { Cookie: cairoBuyerCookie })).status, 403);
    assert.equal((await api('GET', '/api/ops/overview', undefined, { Cookie: cairoBuyerCookie })).status, 403);

    // Buyer cannot spoof senderRole: 'broker' in own session
    const buyerSpoofMsg = await api<{ code: string }>(
      'POST',
      '/api/sessions/SES-DXB-7104/messages',
      { senderRole: 'broker', body: 'Impersonating advisor' },
      { Cookie: dubaiBuyerCookie }
    );
    assert.equal(buyerSpoofMsg.status, 403);
    assert.equal(buyerSpoofMsg.body.code, 'ROLE_SPOOF_FORBIDDEN');

    // C) Broker BRK-CAI-01 CANNOT access buyer sanctuary, other brokers, buyer-only actions, or Ops
    assert.equal((await api('GET', '/api/buyers/BUY-4821', undefined, { Cookie: cairoBroker1Cookie })).status, 403);
    assert.equal(
      (await api('POST', '/api/ai/concierge/parse', { message: '3BR in New Cairo', market: 'cairo' }, { Cookie: cairoBroker1Cookie })).status,
      403
    );
    assert.equal((await api('GET', '/api/brokers/BRK-CAI-02/feed', undefined, { Cookie: cairoBroker1Cookie })).status, 403);
    assert.equal(
      (await api('POST', '/api/sessions', { briefId: 'BRF-CAI-4821', brokerId: 'BRK-CAI-01' }, { Cookie: cairoBroker1Cookie })).status,
      403
    );
    assert.equal(
      (await api('POST', '/api/sessions/SES-CAI-4821/burn', { reason: 'broker cannot burn' }, { Cookie: cairoBroker1Cookie })).status,
      403
    );
    assert.equal(
      (
        await api(
          'POST',
          '/api/sessions/SES-CAI-4821/smart-reveal',
          { legalFullName: 'Fake', nationalIdOrPassport: '123456', unitCode: 'U1', agreedPrice: 1000 },
          { Cookie: cairoBroker1Cookie }
        )
      ).status,
      403
    );
    assert.equal((await api('GET', '/api/ops/overview', undefined, { Cookie: cairoBroker1Cookie })).status, 403);

    // Broker cannot spoof senderRole: 'buyer'
    const brokerSpoofMsg = await api<{ code: string }>(
      'POST',
      '/api/sessions/SES-CAI-4821/messages',
      { senderRole: 'buyer', body: 'Impersonating buyer' },
      { Cookie: cairoBroker1Cookie }
    );
    assert.equal(brokerSpoofMsg.status, 403);
    assert.equal(brokerSpoofMsg.body.code, 'ROLE_SPOOF_FORBIDDEN');

    // Rival Broker BRK-CAI-02 viewing brief proposals sees ONLY their own proposals (never BRK-CAI-01's!)
    const rivalView = await api<{ proposals: Array<{ brokerId: string }> }>(
      'GET',
      '/api/briefs/BRF-CAI-4821/proposals',
      undefined,
      { Cookie: cairoBroker2Cookie }
    );
    assert.equal(rivalView.status, 200);
    assert.ok(rivalView.body.proposals.length >= 1);
    assert.ok(
      rivalView.body.proposals.every((p) => p.brokerId === 'BRK-CAI-02'),
      'Rival broker must never see competing brokers proposals'
    );

    // D) Ops Officer can audit Vault but CANNOT impersonate buyer/broker operational mutations
    assert.equal((await api('GET', '/api/ops/overview', undefined, { Cookie: opsCookie })).status, 200);
    assert.equal(
      (await api('POST', '/api/sessions/SES-DXB-7104/burn', { reason: 'ops cannot burn' }, { Cookie: opsCookie })).status,
      403
    );
    assert.equal(
      (await api('GET', '/api/brokers/BRK-CAI-01/feed', undefined, { Cookie: opsCookie })).status,
      403
    );
  });

  it('18. Zero-Phone Ghost Pass Auth (No Phone Ever Stored), In-App WebRTC Audio & Pause Hunt', async () => {
    // Mint Zero-Phone Ghost Pass with optional referral code from Dubai buyer BUY-7104
    const mint = await api<{
      authenticated: boolean;
      role: string;
      buyer: { blindBuyerId: string; authMode: string; trustScore: number; referralBonusCredit: string | null };
      recoveryKey: string;
      zeroPhoneGuarantee: boolean;
    }>('POST', '/api/auth/buyer/ghost-mint', {
      market: 'dubai',
      quietHours: { start: '22:00', end: '09:00' },
      referralCode: 'IZN-7104',
    });
    assert.equal(mint.status, 201);
    assert.equal(mint.body.authenticated, true);
    assert.equal(mint.body.role, 'buyer');
    assert.equal(mint.body.zeroPhoneGuarantee, true);
    assert.equal(mint.body.buyer.authMode, 'ghost_key');
    assert.match(mint.body.recoveryKey, /^BZN-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.match(mint.body.buyer.referralBonusCredit ?? '', /AED 1,500/);

    const ghostBuyerId = mint.body.buyer.blindBuyerId;
    const recoveryKey = mint.body.recoveryKey;
    let ghostCookie = cookieFrom(mint);

    // Strictly ZERO phone record in vault_identities & ZERO plaintext recoveryKey on disk
    assert.equal(instance.vaultDb.hasIdentity(ghostBuyerId), false);
    assert.equal(instance.vaultDb.hasGhostCredential(ghostBuyerId), true);
    assert.equal(fs.readFileSync(coreDbPath).includes(Buffer.from(recoveryKey)), false);
    assert.equal(fs.readFileSync(vaultDbPath).includes(Buffer.from(recoveryKey)), false);

    // Wrong recovery key rejected -> 401
    const badGhost = await api<{ code: string }>('POST', '/api/auth/buyer/ghost-login', {
      recoveryKey: 'BZN-AAAA-BBBB-CCCC-DDDD',
    });
    assert.equal(badGhost.status, 401);
    assert.equal(badGhost.body.code, 'INVALID_GHOST_KEY');

    // Valid recovery key signs back in cleanly with zero phone required
    const ghostLogin = await api<{ authenticated: boolean; actorId: string; zeroPhoneGuarantee: boolean }>(
      'POST',
      '/api/auth/buyer/ghost-login',
      { recoveryKey }
    );
    assert.equal(ghostLogin.status, 200);
    assert.equal(ghostLogin.body.actorId, ghostBuyerId);
    assert.equal(ghostLogin.body.zeroPhoneGuarantee, true);
    ghostCookie = cookieFrom(ghostLogin);

    // Ghost buyer publishes a Dubai brief and opens a session with Layla (BRK-DXB-01)
    const ghostBrief = await api<{ brief: { id: string } }>(
      'POST',
      `/api/buyers/${ghostBuyerId}/briefs`,
      {
        district: 'Dubai Hills',
        unitType: '2BR Apartment',
        budgetMin: 2_600_000,
        budgetMax: 3_400_000,
        paymentMode: 'cash',
        downPayment: 3_000_000,
        timelineDays: 45,
        notes: 'Zero-phone ghost buyer brief in Dubai Hills',
      },
      { Cookie: ghostCookie }
    );
    assert.equal(ghostBrief.status, 201);

    const ghostSession = await api<{ session: { id: string } }>(
      'POST',
      '/api/sessions',
      { briefId: ghostBrief.body.brief.id, brokerId: 'BRK-DXB-01' },
      { Cookie: ghostCookie }
    );
    assert.equal(ghostSession.status, 201);
    const ghostSessionId = ghostSession.body.session.id;

    // Voice call connects via Zero-Phone In-App WebRTC Audio Relay!
    const webrtcCall = await api<{ connected: boolean; channelMode: string; proxyDid: string }>(
      'POST',
      `/api/sessions/${ghostSessionId}/call`,
      { callerRole: 'buyer' },
      { Cookie: ghostCookie }
    );
    assert.equal(webrtcCall.status, 200);
    assert.equal(webrtcCall.body.connected, true);
    assert.equal(webrtcCall.body.channelMode, 'in_app_webrtc');
    assert.match(webrtcCall.body.proxyDid, /WEBRTC/i);

    // Pause Hunt (Ghost Mode) silences incoming broker calls with 403 BUYER_PAUSED_HUNT
    const pauseRes = await api<{ buyer: { pausedHunt: boolean } }>(
      'PATCH',
      `/api/buyers/${ghostBuyerId}/privacy`,
      { pausedHunt: true, quietHours: { start: '21:00', end: '10:00' } },
      { Cookie: ghostCookie }
    );
    assert.equal(pauseRes.status, 200);
    assert.equal(pauseRes.body.buyer.pausedHunt, true);

    const dubaiBrokerCookie = await loginBrokerLicense('RERA-48219');
    const pausedCall = await api<{ code: string }>(
      'POST',
      `/api/sessions/${ghostSessionId}/call`,
      { callerRole: 'broker', simulatedHour: 14 },
      { Cookie: dubaiBrokerCookie }
    );
    assert.equal(pausedCall.status, 403);
    assert.equal(pausedCall.body.code, 'BUYER_PAUSED_HUNT');

    // Resume Hunt -> broker WebRTC call connects cleanly again
    await api('PATCH', `/api/buyers/${ghostBuyerId}/privacy`, { pausedHunt: false }, { Cookie: ghostCookie });
    const resumedCall = await api<{ connected: boolean; channelMode: string }>(
      'POST',
      `/api/sessions/${ghostSessionId}/call`,
      { callerRole: 'broker', simulatedHour: 14 },
      { Cookie: dubaiBrokerCookie }
    );
    assert.equal(resumedCall.status, 200);
    assert.equal(resumedCall.body.channelMode, 'in_app_webrtc');

    // Optional phone linking upgrades Ghost Pass to Vault-Encrypted PSTN without losing history
    const linkRes = await api<{ buyer: { authMode: string }; carrierPstnReady: boolean }>(
      'POST',
      `/api/buyers/${ghostBuyerId}/link-phone`,
      { phone: '+971504448822' },
      { Cookie: ghostCookie }
    );
    assert.equal(linkRes.status, 200);
    assert.equal(linkRes.body.buyer.authMode, 'vault_phone');
    assert.equal(linkRes.body.carrierPstnReady, true);
    assert.equal(instance.vaultDb.hasIdentity(ghostBuyerId), true);
  });

  it('19. Viral Zero-PII Referrals & Side-by-Side Proposal Shortlist / Polite Dismiss Auto-Burn', async () => {
    const cairoBuyerCookie = await loginBuyerDemo('cairo'); // BUY-4821
    const dubaiBuyerCookie = await loginBuyerDemo('dubai'); // BUY-7104

    // Fetch referral summary for BUY-4821 (already referred seeded Ghost buyer BUY-9052!)
    const refSummary = await api<{ referralCode: string; referralsCount: number }>(
      'GET',
      '/api/buyers/BUY-4821/referrals',
      undefined,
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(refSummary.status, 200);
    assert.equal(refSummary.body.referralCode, 'IZN-4821');
    assert.ok(refSummary.body.referralsCount >= 1);

    // Self-referral rejected
    const selfRef = await api<{ code: string }>(
      'POST',
      '/api/buyers/BUY-4821/referrals/redeem',
      { code: 'IZN-4821' },
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(selfRef.status, 400);
    assert.equal(selfRef.body.code, 'SELF_REFERRAL');

    // BUY-4821 redeems Dubai buyer IZN-7104 -> succeeds once, second time -> 409 ALREADY_REFERRED
    const validRef = await api<{ bonusCredit: string }>(
      'POST',
      '/api/buyers/BUY-4821/referrals/redeem',
      { code: 'IZN-7104' },
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(validRef.status, 200);
    assert.match(validRef.body.bonusCredit, /EGP 5,000/);

    const dupRef = await api<{ code: string }>(
      'POST',
      '/api/buyers/BUY-4821/referrals/redeem',
      { code: 'IZN-9052' },
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(dupRef.status, 409);
    assert.equal(dupRef.body.code, 'ALREADY_REFERRED');

    // Proposal Decision RBAC: Dubai buyer CANNOT shortlist Cairo buyer's proposal PROP-CAI-02
    const forbiddenDecision = await api<{ code: string }>(
      'POST',
      '/api/proposals/PROP-CAI-02/decision',
      { decision: 'shortlisted' },
      { Cookie: dubaiBuyerCookie }
    );
    assert.equal(forbiddenDecision.status, 403);

    // Owning buyer shortlists PROP-CAI-02, then politely dismisses PROP-DXB-02 on Dubai brief
    const shortlistOk = await api<{ proposal: { status: string } }>(
      'POST',
      '/api/proposals/PROP-CAI-02/decision',
      { decision: 'shortlisted' },
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(shortlistOk.status, 200);
    assert.equal(shortlistOk.body.proposal.status, 'shortlisted');

    // Open session with BRK-DXB-04 on BRF-DXB-7104, then dismiss PROP-DXB-02 with auto-burn!
    const dxbSess = await api<{ session: { id: string } }>(
      'POST',
      '/api/sessions',
      { briefId: 'BRF-DXB-7104', brokerId: 'BRK-DXB-04' },
      { Cookie: dubaiBuyerCookie }
    );
    assert.equal(dxbSess.status, 201);

    const dismissBurn = await api<{ proposal: { status: string }; burnedSessionId: string | null }>(
      'POST',
      '/api/proposals/PROP-DXB-02/decision',
      { decision: 'rejected', burnSessionIfOpen: true },
      { Cookie: dubaiBuyerCookie }
    );
    assert.equal(dismissBurn.status, 200);
    assert.equal(dismissBurn.body.proposal.status, 'rejected');
    assert.equal(dismissBurn.body.burnedSessionId, dxbSess.body.session.id);
    assert.equal(instance.vaultDb.getActiveProxyRoute(dxbSess.body.session.id), null);
  });

  it('20. Broker Compliance SaaS Seat Subscriptions & 48-Hour Accelerated Commission Advance', async () => {
    const cairoBrokerCookie = await loginBrokerLicense('GOEIC-2023-4102'); // BRK-CAI-01
    const cairoBuyerCookie = await loginBuyerDemo('cairo');

    // Buyer cannot view broker billing -> 403
    assert.equal(
      (await api('GET', '/api/brokers/BRK-CAI-01/billing', undefined, { Cookie: cairoBuyerCookie })).status,
      403
    );

    const billing = await api<{
      subscription: { planKey: string; monthlyFee: number; currency: string };
      certificates: Array<{ certId: string; brokerPayoutAmount: number }>;
      totals: { protectedGrossPayout: number; eligibleForAdvanceCount: number };
    }>('GET', '/api/brokers/BRK-CAI-01/billing', undefined, { Cookie: cairoBrokerCookie });
    assert.equal(billing.status, 200);
    assert.equal(billing.body.subscription.planKey, 'elite_desk');
    assert.equal(billing.body.subscription.monthlyFee, 8500);
    assert.ok(billing.body.certificates.length >= 1, 'Expected closed Smart Reveal cert from Test 8');

    // Switch plan to pro_compliance and back to elite_desk
    const switchPlan = await api<{ subscription: { planKey: string; monthlyFee: number } }>(
      'POST',
      '/api/brokers/BRK-CAI-01/billing/plan',
      { planKey: 'pro_compliance' },
      { Cookie: cairoBrokerCookie }
    );
    assert.equal(switchPlan.status, 200);
    assert.equal(switchPlan.body.subscription.planKey, 'pro_compliance');
    assert.equal(switchPlan.body.subscription.monthlyFee, 3500);

    // Request 48-hour commission advance on protected certificate
    const certId = billing.body.certificates[0]!.certId;
    const advRes = await api<{
      advance: { certId: string; advancePct: number; netDisbursementAmount: number; status: string };
    }>('POST', `/api/brokers/BRK-CAI-01/payouts/${certId}/advance`, {}, { Cookie: cairoBrokerCookie });
    assert.equal(advRes.status, 201);
    assert.equal(advRes.body.advance.certId, certId);
    assert.equal(advRes.body.advance.advancePct, 70);
    assert.equal(advRes.body.advance.status, 'approved_48h');
    assert.ok(advRes.body.advance.netDisbursementAmount > 0);

    // Duplicate advance on same cert -> 409
    const dupAdv = await api<{ code: string }>(
      'POST',
      `/api/brokers/BRK-CAI-01/payouts/${certId}/advance`,
      {},
      { Cookie: cairoBrokerCookie }
    );
    assert.equal(dupAdv.status, 409);
    assert.equal(dupAdv.body.code, 'ADVANCE_ALREADY_REQUESTED');
  });

  it('21. Zero-PII Developer Demand Intelligence Heatmap Portal, Primary Inventory & Executive Ops Metrics', async () => {
    const cairoBuyerCookie = await loginBuyerDemo('cairo');
    const cairoBrokerCookie = await loginBrokerLicense('GOEIC-2023-4102');
    const opsCookie = await loginOpsDemo();

    // Strict Developer RBAC: Public -> 401, Buyer -> 403, Broker -> 403
    assert.equal((await api('GET', '/api/developer/demand-heatmap')).status, 401);
    assert.equal((await api('GET', '/api/developer/demand-heatmap', undefined, { Cookie: cairoBuyerCookie })).status, 403);
    assert.equal((await api('GET', '/api/developer/demand-heatmap', undefined, { Cookie: cairoBrokerCookie })).status, 403);

    // Invalid partner code -> 401; Valid partner code -> 200 + developer cookie
    assert.equal((await api('POST', '/api/auth/developer/login', { partnerCode: 'BAD-CODE' })).status, 401);

    const devLogin = await api<{ authenticated: boolean; role: string; actorId: string }>(
      'POST',
      '/api/auth/developer/login',
      { partnerCode: 'EMAAR-PARTNER-2026' }
    );
    assert.equal(devLogin.status, 200);
    assert.equal(devLogin.body.role, 'developer');
    const devCookie = cookieFrom(devLogin);

    const devMe = await api<{ role: string; actorId: string }>('GET', '/api/auth/me', undefined, {
      Cookie: devCookie,
    });
    assert.equal(devMe.status, 200);
    assert.equal(devMe.body.role, 'developer');

    // Developer heatmap returns rich aggregated demand clusters with ZERO buyer IDs or PII!
    const heatmap = await api<{
      zeroPiiVerified: boolean;
      summary: { totalActiveBriefs: number; zeroPhoneAdoptionPct: number };
      clusters: Array<{ district: string; totalBuyingPower: number }>;
    }>('GET', '/api/developer/demand-heatmap?market=all', undefined, { Cookie: devCookie });
    assert.equal(heatmap.status, 200);
    assert.equal(heatmap.body.zeroPiiVerified, true);
    assert.ok(heatmap.body.clusters.length >= 2);
    const serializedHeatmap = JSON.stringify(heatmap.body);
    assert.equal(serializedHeatmap.includes('BUY-'), false, 'Heatmap MUST NEVER contain blindBuyerIds');
    assert.equal(serializedHeatmap.includes('+2010'), false);
    assert.equal(serializedHeatmap.includes('+9715'), false);

    // Developer cannot access buyer sanctuary or ops vault
    assert.equal((await api('GET', '/api/buyers/BUY-4821', undefined, { Cookie: devCookie })).status, 403);
    assert.equal((await api('GET', '/api/ops/overview', undefined, { Cookie: devCookie })).status, 403);

    // Publish verified primary inventory release
    const newInv = await api<{ item: { id: string; projectName: string } }>(
      'POST',
      '/api/developer/inventory',
      {
        developerName: 'Emaar Properties',
        projectName: 'Dubai Hills Golf Point',
        market: 'dubai',
        district: 'Dubai Hills',
        unitType: '2BR Apartment',
        areaSqm: 126,
        officialPrice: 2_980_000,
        minDownPaymentPct: 10,
        maxInstallmentYears: 5,
        deliveryYear: 2028,
        unitsAvailable: 12,
      },
      { Cookie: devCookie }
    );
    assert.equal(newInv.status, 201);
    assert.match(newInv.body.item.id, /^INV-DXB-/);

    // Ops Overview reports Executive Phase 2 Unit Economics & Zero-Phone Adoption metrics
    const opsCheck = await api<{
      splitBrainVerified: boolean;
      metrics: {
        zeroPhoneBuyers: number;
        vaultGhostCredentialsCount: number;
        brokerSaasMrrEgp: number;
        developerListingsCount: number;
      };
    }>('GET', '/api/ops/overview', undefined, { Cookie: opsCookie });
    assert.equal(opsCheck.status, 200);
    assert.equal(opsCheck.body.splitBrainVerified, true);
    assert.ok(opsCheck.body.metrics.zeroPhoneBuyers >= 1);
    assert.ok(opsCheck.body.metrics.vaultGhostCredentialsCount >= 2);
    assert.ok(opsCheck.body.metrics.brokerSaasMrrEgp > 0);
    assert.ok(opsCheck.body.metrics.developerListingsCount >= 7);
  });

  it('22. Phase 3 Embedded Fintech: Blind Mortgage Pre-Qualification -> Auto-Gold Priority (Zero Phone)', async () => {
    // Use seeded Zero-Phone Ghost buyer BUY-9052 (starts Silver in Cairo)
    const ghostLogin = await api('POST', '/api/auth/buyer/ghost-login', {
      recoveryKey: 'BZN-GHOST-CAIRO-2026',
    });
    assert.equal(ghostLogin.status, 200);
    const ghostCookie = cookieFrom(ghostLogin);

    // Get blind bank quotes (zero bank statements / zero phone / zero PII)
    const quoteRes = await api<{
      currency: string;
      zeroPiiAttestation: boolean;
      quotes: Array<{
        bankCode: string;
        bankName: string;
        maxPropertyBudget: number;
        originationCommissionEstimate: number;
      }>;
    }>(
      'POST',
      '/api/buyers/BUY-9052/mortgage/quote',
      {
        monthlyIncome: 380_000,
        monthlyDebt: 25_000,
        downPayment: 3_500_000,
        tenorYears: 15,
        employmentType: 'salaried',
      },
      { Cookie: ghostCookie }
    );
    assert.equal(quoteRes.status, 200);
    assert.equal(quoteRes.body.currency, 'EGP');
    assert.equal(quoteRes.body.zeroPiiAttestation, true);
    assert.ok(quoteRes.body.quotes.length >= 3);
    const topBank = quoteRes.body.quotes[0]!;
    assert.ok(topBank.maxPropertyBudget > 3_500_000);
    assert.ok(topBank.originationCommissionEstimate > 0);

    // Accept Blind Mortgage -> auto-upgrades Zero-Phone buyer to Gold Priority!
    const acceptRes = await api<{
      preApproval: { id: string; bankName: string; badgeLabel: string };
      buyer: { intentTier: string; trustScore: number; financialBadge: string; authMode: string };
    }>(
      'POST',
      '/api/buyers/BUY-9052/mortgage/accept',
      {
        monthlyIncome: 380_000,
        monthlyDebt: 25_000,
        downPayment: 3_500_000,
        tenorYears: 15,
        employmentType: 'salaried',
        bankCode: topBank.bankCode,
      },
      { Cookie: ghostCookie }
    );
    assert.equal(acceptRes.status, 201);
    assert.match(acceptRes.body.preApproval.id, /^MTG-/);
    assert.equal(acceptRes.body.buyer.intentTier, 'gold');
    assert.equal(acceptRes.body.buyer.authMode, 'ghost_key');
    assert.ok(acceptRes.body.buyer.trustScore >= 94);
    assert.match(acceptRes.body.buyer.financialBadge, /Mortgage Pre-Qualified:/);
  });

  it('23. Phase 3 Closing Rail: Protected Escrow EOI Reservation & Buyer Closing Perks Wallet', async () => {
    const cairoBuyerCookie = await loginBuyerDemo('cairo'); // BUY-4821 owns revealed SES-CAI-4821
    const cairoBrokerCookie = await loginBrokerLicense('GOEIC-2023-4102');

    // Broker cannot lock buyer escrow EOI -> 403
    assert.equal(
      (
        await api(
          'POST',
          '/api/sessions/SES-CAI-4821/escrow-eoi',
          { reservationAmount: 100_000, requestLegalAudit: true },
          { Cookie: cairoBrokerCookie }
        )
      ).status,
      403
    );

    // Buyer locks Protected Escrow EOI on revealed session SES-CAI-4821
    const eoiRes = await api<{
      escrowEoi: {
        id: string;
        status: string;
        legalAuditRequested: boolean;
        snaggingVoucherCode: string;
        reservationAmount: number;
      };
    }>(
      'POST',
      '/api/sessions/SES-CAI-4821/escrow-eoi',
      { reservationAmount: 100_000, requestLegalAudit: true },
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(eoiRes.status, 201);
    assert.match(eoiRes.body.escrowEoi.id, /^EOI-/);
    assert.equal(eoiRes.body.escrowEoi.status, 'legal_audit_active');
    assert.equal(eoiRes.body.escrowEoi.legalAuditRequested, true);
    assert.match(eoiRes.body.escrowEoi.snaggingVoucherCode, /^SNG-BZN-/);

    // Advance milestone to developer_allocated
    const allocRes = await api<{ escrowEoi: { status: string } }>(
      'PATCH',
      '/api/sessions/SES-CAI-4821/escrow-eoi',
      { status: 'developer_allocated' },
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(allocRes.status, 200);
    assert.equal(allocRes.body.escrowEoi.status, 'developer_allocated');

    // GET /api/sessions/SES-CAI-4821 includes live escrowEoi record
    const sessDetail = await api<{ escrowEoi: { id: string; status: string } }>(
      'GET',
      '/api/sessions/SES-CAI-4821',
      undefined,
      { Cookie: cairoBuyerCookie }
    );
    assert.equal(sessDetail.status, 200);
    assert.equal(sessDetail.body.escrowEoi.status, 'developer_allocated');
  });

  it('24. Phase 3 Governance: Broker Oracle Pull, Agency Radar, Disputes Arbitration & GoAML Screening Queue', async () => {
    const cairoBrokerCookie = await loginBrokerLicense('GOEIC-2023-4102');
    const dubaiBuyerCookie = await loginBuyerDemo('dubai');
    const opsCookie = await loginOpsDemo();

    // Broker pulls verified Cairo developer oracle inventory & Agency Compliance Radar
    const oracleRes = await api<{ market: string; inventory: Array<{ id: string; market: string }> }>(
      'GET',
      '/api/brokers/BRK-CAI-01/oracle-inventory',
      undefined,
      { Cookie: cairoBrokerCookie }
    );
    assert.equal(oracleRes.status, 200);
    assert.equal(oracleRes.body.market, 'cairo');
    assert.ok(oracleRes.body.inventory.length >= 3);
    assert.ok(oracleRes.body.inventory.every((i) => i.market === 'cairo'));

    const radarRes = await api<{
      agencyRadar: { agencyName: string; fineRiskGrade: string; regulatorName: string };
    }>('GET', '/api/brokers/BRK-CAI-01/agency-radar', undefined, { Cookie: cairoBrokerCookie });
    assert.equal(radarRes.status, 200);
    assert.equal(radarRes.body.agencyRadar.agencyName, 'Palm Gate Advisory');
    assert.equal(radarRes.body.agencyRadar.fineRiskGrade, 'LOW');
    assert.match(radarRes.body.agencyRadar.regulatorName, /NTRA/);

    // Buyer opens a formal dispute on Dubai session SES-DXB-7104
    const disputeRes = await api<{ dispute: { id: string; status: string } }>(
      'POST',
      '/api/sessions/SES-DXB-7104/disputes',
      {
        category: 'off_platform_poaching',
        summary: 'Test compliance escalation for off-platform solicitation audit.',
      },
      { Cookie: dubaiBuyerCookie }
    );
    assert.equal(disputeRes.status, 201);
    assert.equal(disputeRes.body.dispute.status, 'open');
    const disputeId = disputeRes.body.dispute.id;

    // Ops resolves dispute with penalty_applied & inspects GoAML Screening Queue
    const resolveRes = await api<{ dispute: { status: string; resolvedAt: string } }>(
      'POST',
      `/api/ops/disputes/${disputeId}/resolve`,
      {
        status: 'penalty_applied',
        resolutionNote: 'Confirmed via redacted chat log; compliance strike applied.',
      },
      { Cookie: opsCookie }
    );
    assert.equal(resolveRes.status, 200);
    assert.equal(resolveRes.body.dispute.status, 'penalty_applied');
    assert.ok(resolveRes.body.dispute.resolvedAt);

    const opsOverview = await api<{
      disputes: Array<{ id: string }>;
      amlQueue: Array<{ certId: string; regulatorFiling: string; pepStatus: string }>;
      metrics: { mortgagePreApprovalsCount: number; escrowEoiCount: number; riyadhBrokersCount: number };
    }>('GET', '/api/ops/overview', undefined, { Cookie: opsCookie });
    assert.equal(opsOverview.status, 200);
    assert.ok(opsOverview.body.disputes.some((d) => d.id === disputeId));
    assert.ok(opsOverview.body.amlQueue.length >= 1);
    assert.equal(opsOverview.body.amlQueue[0]!.pepStatus, 'cleared');
    assert.ok(opsOverview.body.metrics.mortgagePreApprovalsCount >= 1);
    assert.ok(opsOverview.body.metrics.escrowEoiCount >= 1);
    assert.equal(opsOverview.body.metrics.riyadhBrokersCount, 3);
  });

  it('25. Phase 4 Expansion: Riyadh (KSA · SAR · REGA FAL) + Commercial / Luxury Rent Demand Briefs', async () => {
    // Sign in as seeded Riyadh Zero-Phone Ghost Gold buyer BUY-6310
    const ruhBuyerLogin = await api<{ actorId: string; zeroPhoneGuarantee: boolean }>(
      'POST',
      '/api/auth/buyer/ghost-login',
      { recoveryKey: 'BZN-GHOST-RIYADH-2026' }
    );
    assert.equal(ruhBuyerLogin.status, 200);
    assert.equal(ruhBuyerLogin.body.actorId, 'BUY-6310');
    assert.equal(ruhBuyerLogin.body.zeroPhoneGuarantee, true);
    const ruhBuyerCookie = cookieFrom(ruhBuyerLogin);

    // AI Concierge parses Arabic Riyadh brief in Hittin / Diriyah with SAR currency
    const arRuh = await api<{ parsedBrief: { market: string; district: string; currency: string } }>(
      'POST',
      '/api/ai/concierge/parse',
      {
        market: 'riyadh',
        message: 'ابحث عن فيلا 4 غرف في حطين ميزانية 4 مليون ريال كاش خلال شهرين',
      },
      { Cookie: ruhBuyerCookie }
    );
    assert.equal(arRuh.status, 200);
    assert.equal(arRuh.body.parsedBrief.market, 'riyadh');
    assert.equal(arRuh.body.parsedBrief.district, 'Hittin');
    assert.equal(arRuh.body.parsedBrief.currency, 'SAR');

    // Publish a Commercial Office Lease brief in KAFD (Phase 4 repeat-frequency segment!)
    const commBrief = await api<{
      brief: { id: string; currency: string; transactionType: string };
      matchedBrokers: Array<{ id: string; licenseAuthority: string }>;
    }>(
      'POST',
      '/api/buyers/BUY-6310/briefs',
      {
        market: 'riyadh',
        transactionType: 'commercial',
        district: 'KAFD',
        unitType: 'Executive Office Floor',
        budgetMin: 1_200_000,
        budgetMax: 1_800_000,
        paymentMode: 'cash',
        downPayment: 1_200_000,
        timelineDays: 30,
        notes: 'Grade-A commercial suite in KAFD Tower with private access.',
      },
      { Cookie: ruhBuyerCookie }
    );
    assert.equal(commBrief.status, 201);
    assert.equal(commBrief.body.brief.currency, 'SAR');
    assert.equal(commBrief.body.brief.transactionType, 'commercial');
    assert.ok(commBrief.body.matchedBrokers.every((b) => b.licenseAuthority === 'REGA_FAL'));

    // REGA FAL Riyadh Advisor signs in and inspects Riyadh feed + submits SAR offer
    const ruhBrokerCookie = await loginBrokerLicense('FAL-1100482190');
    const ruhFeed = await api<{ broker: { market: string }; briefs: Array<{ id: string }> }>(
      'GET',
      '/api/brokers/BRK-RUH-01/feed',
      undefined,
      { Cookie: ruhBrokerCookie }
    );
    assert.equal(ruhFeed.status, 200);
    assert.equal(ruhFeed.body.broker.market, 'riyadh');
    assert.ok(ruhFeed.body.briefs.some((b) => b.id === commBrief.body.brief.id));

    // Verify Riyadh proxy DID allocation (+966 11 ...)
    const ruhSess = await api<{ session: { proxyDid: string } }>(
      'POST',
      '/api/sessions',
      { briefId: commBrief.body.brief.id, brokerId: 'BRK-RUH-01' },
      { Cookie: ruhBuyerCookie }
    );
    assert.equal(ruhSess.status, 201);
    assert.match(ruhSess.body.session.proxyDid, /^\+966 11 /);
  });
});
