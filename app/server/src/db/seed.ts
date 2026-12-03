import { auditProposal } from '../agents/proposalAuditAgent.js';
import type { Broker } from '../types.js';
import type { VaultDb } from '../vault/vaultDb.js';
import type { CoreDb } from './coreDb.js';

function isoHoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

const SEED_BROKERS: Broker[] = [
  // Cairo — 6 vetted brokers (3 Elite, 2 Pro, 1 Standard)
  {
    id: 'BRK-CAI-01',
    name: 'Karim El-Shenawy',
    agencyName: 'Palm Gate Advisory',
    market: 'cairo',
    districts: ['New Cairo', 'Fifth Settlement', 'Mostakbal City'],
    licenseAuthority: 'GOEIC',
    licenseNumber: 'GOEIC-2023-4102',
    licenseVerified: true,
    tier: 'elite',
    meritScore: 96,
    responseSlaMinutes: 4,
    accuracyRate: 99,
    closedDeals: 34,
    complianceStrikes: 0,
    suspended: false,
  },
  {
    id: 'BRK-CAI-02',
    name: 'Nadia Mansour',
    agencyName: 'Nile Sovereign Realty',
    market: 'cairo',
    districts: ['New Cairo', 'Fifth Settlement', 'North Coast'],
    licenseAuthority: 'GOEIC',
    licenseNumber: 'GOEIC-2022-7731',
    licenseVerified: true,
    tier: 'elite',
    meritScore: 94,
    responseSlaMinutes: 6,
    accuracyRate: 98,
    closedDeals: 29,
    complianceStrikes: 0,
    suspended: false,
  },
  {
    id: 'BRK-CAI-03',
    name: 'Tarek Abaza',
    agencyName: 'Zayed Prime Estates',
    market: 'cairo',
    districts: ['Sheikh Zayed', 'North Coast', 'New Cairo'],
    licenseAuthority: 'GOEIC',
    licenseNumber: 'GOEIC-2023-8910',
    licenseVerified: true,
    tier: 'elite',
    meritScore: 91,
    responseSlaMinutes: 7,
    accuracyRate: 96,
    closedDeals: 24,
    complianceStrikes: 0,
    suspended: false,
  },
  {
    id: 'BRK-CAI-04',
    name: 'Salma El-Gamal',
    agencyName: 'East Cairo Concierge',
    market: 'cairo',
    districts: ['New Cairo', 'Fifth Settlement', 'Mostakbal City'],
    licenseAuthority: 'GOEIC',
    licenseNumber: 'GOEIC-2024-1129',
    licenseVerified: true,
    tier: 'pro',
    meritScore: 85,
    responseSlaMinutes: 11,
    accuracyRate: 94,
    closedDeals: 15,
    complianceStrikes: 0,
    suspended: false,
  },
  {
    id: 'BRK-CAI-05',
    name: 'Omar Fathy',
    agencyName: 'Westside Properties',
    market: 'cairo',
    districts: ['Sheikh Zayed', 'New Cairo'],
    licenseAuthority: 'GOEIC',
    licenseNumber: 'GOEIC-2024-3304',
    licenseVerified: true,
    tier: 'pro',
    meritScore: 82,
    responseSlaMinutes: 13,
    accuracyRate: 92,
    closedDeals: 12,
    complianceStrikes: 0,
    suspended: false,
  },
  {
    id: 'BRK-CAI-06',
    name: 'Hany Sherif',
    agencyName: 'Delta Homes Brokerage',
    market: 'cairo',
    districts: ['Mostakbal City', 'Fifth Settlement', 'Sheikh Zayed'],
    licenseAuthority: 'GOEIC',
    licenseNumber: 'GOEIC-2025-5521',
    licenseVerified: true,
    tier: 'standard',
    meritScore: 73,
    responseSlaMinutes: 19,
    accuracyRate: 88,
    closedDeals: 5,
    complianceStrikes: 1,
    suspended: false,
  },

  // Dubai — 6 vetted brokers (3 Elite, 2 Pro, 1 Standard)
  {
    id: 'BRK-DXB-01',
    name: 'Layla Al-Maktoum',
    agencyName: 'Emaar Hills Private Office',
    market: 'dubai',
    districts: ['Dubai Hills', 'Downtown Dubai', 'Dubai Creek Harbour'],
    licenseAuthority: 'DLD_RERA',
    licenseNumber: 'RERA-48219',
    licenseVerified: true,
    tier: 'elite',
    meritScore: 97,
    responseSlaMinutes: 3,
    accuracyRate: 99,
    closedDeals: 41,
    complianceStrikes: 0,
    suspended: false,
  },
  {
    id: 'BRK-DXB-02',
    name: 'Rashid Al-Falasi',
    agencyName: 'Marina Crest Advisory',
    market: 'dubai',
    districts: ['Dubai Marina', 'Palm Jumeirah', 'Dubai Hills'],
    licenseAuthority: 'DLD_RERA',
    licenseNumber: 'RERA-51904',
    licenseVerified: true,
    tier: 'elite',
    meritScore: 95,
    responseSlaMinutes: 5,
    accuracyRate: 97,
    closedDeals: 33,
    complianceStrikes: 0,
    suspended: false,
  },
  {
    id: 'BRK-DXB-03',
    name: 'Elena Rostova',
    agencyName: 'Creekside Luxury Brokers',
    market: 'dubai',
    districts: ['Dubai Creek Harbour', 'Dubai Hills', 'Downtown Dubai'],
    licenseAuthority: 'DLD_RERA',
    licenseNumber: 'RERA-39412',
    licenseVerified: true,
    tier: 'elite',
    meritScore: 92,
    responseSlaMinutes: 6,
    accuracyRate: 96,
    closedDeals: 27,
    complianceStrikes: 0,
    suspended: false,
  },
  {
    id: 'BRK-DXB-04',
    name: 'Faisal Al-Suwaidi',
    agencyName: 'Gulf Horizon Realty',
    market: 'dubai',
    districts: ['Dubai Marina', 'Dubai Hills', 'Business Bay'],
    licenseAuthority: 'DLD_RERA',
    licenseNumber: 'RERA-60211',
    licenseVerified: true,
    tier: 'pro',
    meritScore: 86,
    responseSlaMinutes: 10,
    accuracyRate: 95,
    closedDeals: 18,
    complianceStrikes: 0,
    suspended: false,
  },
  {
    id: 'BRK-DXB-05',
    name: 'Maya Haddad',
    agencyName: 'Harbour View Estates',
    market: 'dubai',
    districts: ['Dubai Creek Harbour', 'Dubai Marina'],
    licenseAuthority: 'DLD_RERA',
    licenseNumber: 'RERA-64180',
    licenseVerified: true,
    tier: 'pro',
    meritScore: 83,
    responseSlaMinutes: 12,
    accuracyRate: 93,
    closedDeals: 13,
    complianceStrikes: 0,
    suspended: false,
  },
  {
    id: 'BRK-DXB-06',
    name: 'Daniel Brooks',
    agencyName: 'Emirates Key Properties',
    market: 'dubai',
    districts: ['Dubai Marina', 'Business Bay', 'Dubai Hills'],
    licenseAuthority: 'DLD_RERA',
    licenseNumber: 'RERA-71029',
    licenseVerified: true,
    tier: 'standard',
    meritScore: 74,
    responseSlaMinutes: 18,
    accuracyRate: 89,
    closedDeals: 6,
    complianceStrikes: 0,
    suspended: false,
  },

  // Riyadh (KSA) — 3 REGA FAL vetted advisors (1 Elite, 1 Pro, 1 Standard)
  {
    id: 'BRK-RUH-01',
    name: 'Sultan Al-Qahtani',
    agencyName: 'Diriyah Sovereign Realty',
    market: 'riyadh',
    districts: ['Hittin', 'Diriyah', 'KAFD'],
    licenseAuthority: 'REGA_FAL',
    licenseNumber: 'FAL-1100482190',
    licenseVerified: true,
    tier: 'elite',
    meritScore: 96,
    responseSlaMinutes: 4,
    accuracyRate: 99,
    closedDeals: 28,
    complianceStrikes: 0,
    suspended: false,
  },
  {
    id: 'BRK-RUH-02',
    name: 'Noura Al-Harbi',
    agencyName: 'KAFD Prime Advisory',
    market: 'riyadh',
    districts: ['KAFD', 'Al Olaya', 'Al Malqa'],
    licenseAuthority: 'REGA_FAL',
    licenseNumber: 'FAL-1100592014',
    licenseVerified: true,
    tier: 'pro',
    meritScore: 87,
    responseSlaMinutes: 9,
    accuracyRate: 95,
    closedDeals: 16,
    complianceStrikes: 0,
    suspended: false,
  },
  {
    id: 'BRK-RUH-03',
    name: 'Faisal Al-Dossary',
    agencyName: 'Olaya Residences',
    market: 'riyadh',
    districts: ['Al Narjis', 'Al Malqa', 'Al Olaya'],
    licenseAuthority: 'REGA_FAL',
    licenseNumber: 'FAL-1100731905',
    licenseVerified: true,
    tier: 'standard',
    meritScore: 76,
    responseSlaMinutes: 16,
    accuracyRate: 91,
    closedDeals: 7,
    complianceStrikes: 0,
    suspended: false,
  },
];

export function seedInitialData(coreDb: CoreDb, vaultDb: VaultDb): void {
  // Idempotent: skip if brokers are already seeded
  if (coreDb.listBrokers('all').length > 0) {
    return;
  }

  for (const broker of SEED_BROKERS) {
    coreDb.createBroker({ ...broker, createdAt: isoHoursAgo(240) });
  }

  // ---------------------------------------------------------------------------
  // CAIRO SEED: Active Gold Buyer BUY-4821 + Brief + 2 Proposals + Masked Session
  // ---------------------------------------------------------------------------
  coreDb.createBuyer({
    blindBuyerId: 'BUY-4821',
    market: 'cairo',
    intentTier: 'gold',
    trustScore: 95,
    showUpRate: 100,
    holdStatus: 'released',
    holdAmountDisplay: 'EGP 10,000 Refundable Hold',
    financialBadge: 'Budget Band Verified: EGP 12M-16M',
    quietHours: { start: '22:00', end: '09:00' },
    ghostMode: true,
    createdAt: isoHoursAgo(48),
  });
  vaultDb.storeEncryptedIdentity({
    blindBuyerId: 'BUY-4821',
    rawPhone: '+201099994821',
    ttlDays: 30,
  });

  coreDb.createBrief({
    id: 'BRF-CAI-4821',
    blindBuyerId: 'BUY-4821',
    market: 'cairo',
    district: 'Fifth Settlement',
    unitType: '3BR Apartment',
    budgetMin: 12_000_000,
    budgetMax: 16_000_000,
    currency: 'EGP',
    paymentMode: 'installments',
    downPayment: 2_000_000,
    timelineDays: 60,
    notes:
      'Looking for gated Tier-1 compound in Fifth Settlement / Golden Square, corner park view, minimum 185 sqm, delivery by 2027-2028.',
    clarityScore: 94,
    intentTier: 'gold',
    buyerTrustScore: 95,
    financialBadge: 'Budget Band Verified: EGP 12M-16M',
    status: 'matched',
    matchedBrokerIds: ['BRK-CAI-01', 'BRK-CAI-02', 'BRK-CAI-03'],
    createdAt: isoHoursAgo(36),
  });

  const caiAudit1 = auditProposal({
    market: 'cairo',
    district: 'New Cairo',
    areaSqm: 195,
    totalPrice: 14_200_000,
    downPayment: 1_900_000,
    installmentYears: 8,
    maintenanceFeePct: 8,
    deliveryYear: 2027,
    briefBudgetMax: 16_000_000,
  });
  coreDb.createProposal({
    id: 'PROP-CAI-01',
    briefId: 'BRF-CAI-4821',
    brokerId: 'BRK-CAI-01',
    projectName: 'Mivida Parc Residences',
    district: 'New Cairo',
    unitType: '3BR Apartment',
    areaSqm: 195,
    totalPrice: 14_200_000,
    downPayment: 1_900_000,
    installmentYears: 8,
    monthlyInstallment: caiAudit1.monthlyInstallment,
    maintenanceFeePct: 8,
    deliveryYear: 2027,
    notes:
      'Direct developer resale inventory, third floor overlooking central park, underground parking slot included.',
    aiAudit: caiAudit1.aiAudit,
    status: 'shortlisted',
    createdAt: isoHoursAgo(24),
  });

  const caiAudit2 = auditProposal({
    market: 'cairo',
    district: 'Fifth Settlement',
    areaSqm: 205,
    totalPrice: 14_950_000,
    downPayment: 2_000_000,
    installmentYears: 8,
    maintenanceFeePct: 8,
    deliveryYear: 2028,
    briefBudgetMax: 16_000_000,
  });
  coreDb.createProposal({
    id: 'PROP-CAI-02',
    briefId: 'BRF-CAI-4821',
    brokerId: 'BRK-CAI-02',
    projectName: 'Hyde Park Central Views',
    district: 'Fifth Settlement',
    unitType: '3BR Apartment',
    areaSqm: 205,
    totalPrice: 14_950_000,
    downPayment: 2_000_000,
    installmentYears: 8,
    monthlyInstallment: caiAudit2.monthlyInstallment,
    maintenanceFeePct: 8,
    deliveryYear: 2028,
    notes:
      'Corner 3BR + nanny room facing the 600-acre park. Official developer price list verified with zero hidden clubhouse add-on.',
    aiAudit: caiAudit2.aiAudit,
    status: 'submitted',
    createdAt: isoHoursAgo(20),
  });

  const caiRoute = vaultDb.allocateProxyRoute({
    sessionId: 'SES-CAI-4821',
    blindBuyerId: 'BUY-4821',
    brokerId: 'BRK-CAI-01',
    market: 'cairo',
    explicitProxyDid: '+20 2 2129 4410',
    ttlDays: 7,
  });
  coreDb.createSession({
    id: 'SES-CAI-4821',
    briefId: 'BRF-CAI-4821',
    blindBuyerId: 'BUY-4821',
    brokerId: 'BRK-CAI-01',
    proxyDid: caiRoute.proxyDid,
    ttlExpiresAt: caiRoute.ttlExpiresAt,
    createdAt: isoHoursAgo(18),
  });
  coreDb.addChatMessage({
    id: 'MSG-CAI-01',
    sessionId: 'SES-CAI-4821',
    senderRole: 'system',
    senderLabel: 'VEIL Shield',
    body: 'Masked session initialized via +20 2 2129 4410. Zero-PII protection and real-time Arabic/English anti-leakage scrubbing are active.',
    redacted: false,
    redactionReason: null,
    createdAt: isoHoursAgo(18),
  });
  coreDb.addChatMessage({
    id: 'MSG-CAI-02',
    sessionId: 'SES-CAI-4821',
    senderRole: 'broker',
    senderLabel: 'Karim El-Shenawy (Palm Gate Advisory)',
    body: 'Hello BUY-4821, I have uploaded the verified developer payment sheet for Mivida Parc 195 sqm. Happy to arrange a QR-verified viewing this week.',
    redacted: false,
    redactionReason: null,
    createdAt: isoHoursAgo(17),
  });
  coreDb.addChatMessage({
    id: 'MSG-CAI-03',
    sessionId: 'SES-CAI-4821',
    senderRole: 'buyer',
    senderLabel: 'Blind Buyer BUY-4821',
    body: 'Thanks Karim — the AI audit looks clean. Can you confirm if the maintenance deposit is split into two tranches before handover?',
    redacted: false,
    redactionReason: null,
    createdAt: isoHoursAgo(16),
  });

  // ---------------------------------------------------------------------------
  // DUBAI SEED: Active Silver Buyer BUY-7104 + Brief + 2 Proposals + Session
  // ---------------------------------------------------------------------------
  coreDb.createBuyer({
    blindBuyerId: 'BUY-7104',
    market: 'dubai',
    intentTier: 'silver',
    trustScore: 84,
    showUpRate: 96,
    holdStatus: 'pre_authorized',
    holdAmountDisplay: 'AED 2,500 Refundable Hold',
    financialBadge: null,
    quietHours: { start: '22:30', end: '08:30' },
    ghostMode: true,
    createdAt: isoHoursAgo(42),
  });
  vaultDb.storeEncryptedIdentity({
    blindBuyerId: 'BUY-7104',
    rawPhone: '+971509997104',
    ttlDays: 30,
  });

  coreDb.createBrief({
    id: 'BRF-DXB-7104',
    blindBuyerId: 'BUY-7104',
    market: 'dubai',
    district: 'Dubai Hills',
    unitType: '2BR Apartment',
    budgetMin: 2_400_000,
    budgetMax: 3_200_000,
    currency: 'AED',
    paymentMode: 'mortgage',
    downPayment: 650_000,
    timelineDays: 45,
    notes:
      'High-floor 2BR overlooking Dubai Hills Park, mortgage pre-approval ready, seeking strong net yield and clean Emaar service charges.',
    clarityScore: 89,
    intentTier: 'silver',
    buyerTrustScore: 84,
    financialBadge: null,
    status: 'matched',
    matchedBrokerIds: ['BRK-DXB-01', 'BRK-DXB-02', 'BRK-DXB-04'],
    createdAt: isoHoursAgo(30),
  });

  const dxbAudit1 = auditProposal({
    market: 'dubai',
    district: 'Dubai Hills',
    areaSqm: 122,
    totalPrice: 2_850_000,
    downPayment: 650_000,
    installmentYears: 15,
    maintenanceFeePct: 4,
    deliveryYear: 2027,
    briefBudgetMax: 3_200_000,
  });
  coreDb.createProposal({
    id: 'PROP-DXB-01',
    briefId: 'BRF-DXB-7104',
    brokerId: 'BRK-DXB-01',
    projectName: 'Park Horizon — Dubai Hills',
    district: 'Dubai Hills',
    unitType: '2BR Apartment',
    areaSqm: 122,
    totalPrice: 2_850_000,
    downPayment: 650_000,
    installmentYears: 15,
    monthlyInstallment: dxbAudit1.monthlyInstallment,
    maintenanceFeePct: 4,
    deliveryYear: 2027,
    notes:
      'Direct park-facing 14th floor unit with verified DLD title deed readiness and 6.8% projected rental yield.',
    aiAudit: dxbAudit1.aiAudit,
    status: 'shortlisted',
    createdAt: isoHoursAgo(22),
  });

  // Intentionally below-market bait proposal in Dubai so AI Proposal Auditor warning is visible immediately
  const dxbAudit2 = auditProposal({
    market: 'dubai',
    district: 'Dubai Hills',
    areaSqm: 118,
    totalPrice: 1_920_000,
    downPayment: 400_000,
    installmentYears: 10,
    maintenanceFeePct: 6,
    deliveryYear: 2028,
    briefBudgetMax: 3_200_000,
  });
  coreDb.createProposal({
    id: 'PROP-DXB-02',
    briefId: 'BRF-DXB-7104',
    brokerId: 'BRK-DXB-04',
    projectName: 'Golf Grand Flash Offer',
    district: 'Dubai Hills',
    unitType: '2BR Apartment',
    areaSqm: 118,
    totalPrice: 1_920_000,
    downPayment: 400_000,
    installmentYears: 10,
    monthlyInstallment: dxbAudit2.monthlyInstallment,
    maintenanceFeePct: 6,
    deliveryYear: 2028,
    notes: 'Distress distress-listed unit — subject to owner confirmation at viewing.',
    aiAudit: dxbAudit2.aiAudit,
    status: 'submitted',
    createdAt: isoHoursAgo(19),
  });

  const dxbRoute = vaultDb.allocateProxyRoute({
    sessionId: 'SES-DXB-7104',
    blindBuyerId: 'BUY-7104',
    brokerId: 'BRK-DXB-01',
    market: 'dubai',
    explicitProxyDid: '+971 4 812 9041',
    ttlDays: 7,
  });
  coreDb.createSession({
    id: 'SES-DXB-7104',
    briefId: 'BRF-DXB-7104',
    blindBuyerId: 'BUY-7104',
    brokerId: 'BRK-DXB-01',
    proxyDid: dxbRoute.proxyDid,
    ttlExpiresAt: dxbRoute.ttlExpiresAt,
    createdAt: isoHoursAgo(14),
  });
  coreDb.addChatMessage({
    id: 'MSG-DXB-01',
    sessionId: 'SES-DXB-7104',
    senderRole: 'system',
    senderLabel: 'VEIL Shield',
    body: 'Masked session initialized via +971 4 812 9041. Zero-PII protection and real-time Arabic/English anti-leakage scrubbing are active.',
    redacted: false,
    redactionReason: null,
    createdAt: isoHoursAgo(14),
  });
  coreDb.addChatMessage({
    id: 'MSG-DXB-02',
    sessionId: 'SES-DXB-7104',
    senderRole: 'broker',
    senderLabel: 'Layla Al-Maktoum (Emaar Hills Private Office)',
    body: 'Welcome BUY-7104! Park Horizon Unit 1404 matches your Dubai Hills brief. We can lock a QR site viewing whenever convenient — your Silver hold releases upon check-in.',
    redacted: false,
    redactionReason: null,
    createdAt: isoHoursAgo(12),
  });

  // ---------------------------------------------------------------------------
  // Seeded Historical Compliance Events (ZERO PII — realistic Ops & Public Stats)
  // ---------------------------------------------------------------------------
  const seedEvents = [
    {
      id: 'CMP-SEED-01',
      eventType: 'bait_price_flag' as const,
      severity: 'high' as const,
      market: 'dubai' as const,
      brokerId: 'BRK-DXB-04',
      sessionId: null,
      blindBuyerId: 'BUY-7104',
      summary: 'AI Proposal Auditor flagged PROP-DXB-02 (-31% below Dubai Hills median AED 23,500/sqm).',
      createdAt: isoHoursAgo(19),
    },
    {
      id: 'CMP-SEED-02',
      eventType: 'anti_leakage_redaction' as const,
      severity: 'high' as const,
      market: 'cairo' as const,
      brokerId: 'BRK-CAI-06',
      sessionId: null,
      blindBuyerId: null,
      summary: 'VEIL Anti-Leakage Shield scrubbed Arabic WhatsApp solicitation pre-reveal (-8 Merit).',
      createdAt: isoHoursAgo(26),
    },
    {
      id: 'CMP-SEED-03',
      eventType: 'bridge_burned' as const,
      severity: 'medium' as const,
      market: 'cairo' as const,
      brokerId: 'BRK-CAI-06',
      sessionId: null,
      blindBuyerId: null,
      summary: 'Proxy route permanently destroyed in Vault DB (3.2ms teardown) after buyer closed brief.',
      createdAt: isoHoursAgo(32),
    },
    {
      id: 'CMP-SEED-04',
      eventType: 'spam_call_blocked' as const,
      severity: 'high' as const,
      market: 'cairo' as const,
      brokerId: 'BRK-CAI-06',
      sessionId: null,
      blindBuyerId: null,
      summary: 'HTTP 410 BRIDGE_BURNED enforced on post-burn broker redial attempt via Cairo SIP pool.',
      createdAt: isoHoursAgo(30),
    },
    {
      id: 'CMP-SEED-05',
      eventType: 'bridge_burned' as const,
      severity: 'low' as const,
      market: 'dubai' as const,
      brokerId: 'BRK-DXB-06',
      sessionId: null,
      blindBuyerId: null,
      summary: 'Dubai masked DID route torn down in 2.8ms on buyer request.',
      createdAt: isoHoursAgo(40),
    },
    {
      id: 'CMP-SEED-06',
      eventType: 'spam_call_blocked' as const,
      severity: 'high' as const,
      market: 'dubai' as const,
      brokerId: 'BRK-DXB-06',
      sessionId: null,
      blindBuyerId: null,
      summary: 'Blocked unauthorized broker callback attempt on expired Dubai proxy DID.',
      createdAt: isoHoursAgo(38),
    },
  ];

  for (const evt of seedEvents) {
    coreDb.logComplianceEvent(evt);
  }

  // ---------------------------------------------------------------------------
  // PHASE 2 SEED: Zero-Phone Ghost Buyer (BUY-9052), Broker Compliance SaaS Seats
  // & Verified Primary Developer Inventory (Cairo + Dubai)
  // ---------------------------------------------------------------------------
  coreDb.createBuyer({
    blindBuyerId: 'BUY-9052',
    market: 'cairo',
    intentTier: 'silver',
    trustScore: 86,
    showUpRate: 100,
    holdStatus: 'pre_authorized',
    holdAmountDisplay: 'EGP 10,000 Refundable Hold',
    financialBadge: null,
    quietHours: { start: '21:30', end: '09:30' },
    ghostMode: true,
    authMode: 'ghost_key',
    pausedHunt: false,
    referralCode: 'IZN-9052',
    referredByCode: 'IZN-4821',
    referralBonusCredit: 'EGP 5,000 Extra Snagging Credit',
    createdAt: isoHoursAgo(16),
  });
  // Strictly ZERO phone stored in vault_identities — ONLY salted HMAC hash of recovery key!
  vaultDb.storeGhostCredential({
    blindBuyerId: 'BUY-9052',
    recoveryKey: 'BZN-GHOST-CAIRO-2026',
  });
  coreDb.createBrief({
    id: 'BRF-CAI-9052',
    blindBuyerId: 'BUY-9052',
    market: 'cairo',
    district: 'Sheikh Zayed',
    unitType: '4BR Villa',
    budgetMin: 18_000_000,
    budgetMax: 24_000_000,
    currency: 'EGP',
    paymentMode: 'installments',
    downPayment: 3_000_000,
    timelineDays: 90,
    notes:
      'Zero-phone ghost buyer seeking standalone or twin house in New Zayed / SODIC Estates with private garden and 8-year developer plan.',
    clarityScore: 92,
    intentTier: 'silver',
    buyerTrustScore: 86,
    financialBadge: null,
    status: 'matched',
    matchedBrokerIds: ['BRK-CAI-03', 'BRK-CAI-05', 'BRK-CAI-01'],
    createdAt: isoHoursAgo(14),
  });

  // Seed Broker Compliance SaaS Seat Subscriptions (covering 100% telecom COGS)
  for (const broker of SEED_BROKERS) {
    const isDubai = broker.market === 'dubai';
    const isRiyadh = broker.market === 'riyadh';
    const planKey =
      broker.tier === 'elite'
        ? 'elite_desk'
        : broker.tier === 'pro'
          ? 'pro_compliance'
          : 'standard';
    const planLabel =
      planKey === 'elite_desk'
        ? 'Elite Compliance Desk'
        : planKey === 'pro_compliance'
          ? 'Pro Compliance Seat'
          : 'Standard Verified Seat';
    const monthlyFee =
      planKey === 'elite_desk'
        ? isDubai || isRiyadh
          ? 1100
          : 8500
        : planKey === 'pro_compliance'
          ? isDubai || isRiyadh
            ? 450
            : 3500
          : 0;
    const maskedMinutesIncluded =
      planKey === 'elite_desk' ? 1200 : planKey === 'pro_compliance' ? 400 : 90;

    coreDb.upsertBrokerSubscription({
      brokerId: broker.id,
      planKey,
      planLabel,
      monthlyFee,
      currency: isDubai ? 'AED' : isRiyadh ? 'SAR' : 'EGP',
      maskedMinutesIncluded,
      status: 'active',
      updatedAt: isoHoursAgo(72),
    });
  }

  // ---------------------------------------------------------------------------
  // PHASE 4 SEED: Riyadh (KSA · SAR) Zero-Phone Ghost Gold Buyer BUY-6310 + Session
  // ---------------------------------------------------------------------------
  coreDb.createBuyer({
    blindBuyerId: 'BUY-6310',
    market: 'riyadh',
    intentTier: 'gold',
    trustScore: 94,
    showUpRate: 100,
    holdStatus: 'released',
    holdAmountDisplay: 'SAR 2,500 Refundable Hold',
    financialBadge: 'Mortgage Pre-Qualified: SAR 4.5M · Al Rajhi Home Finance',
    quietHours: { start: '22:00', end: '09:00' },
    ghostMode: true,
    authMode: 'ghost_key',
    pausedHunt: false,
    referralCode: 'IZN-6310',
    referredByCode: null,
    referralBonusCredit: null,
    createdAt: isoHoursAgo(20),
  });
  vaultDb.storeGhostCredential({
    blindBuyerId: 'BUY-6310',
    recoveryKey: 'BZN-GHOST-RIYADH-2026',
  });
  coreDb.createBrief({
    id: 'BRF-RUH-6310',
    blindBuyerId: 'BUY-6310',
    market: 'riyadh',
    transactionType: 'buy',
    district: 'Hittin',
    unitType: '4BR Villa',
    budgetMin: 3_600_000,
    budgetMax: 4_800_000,
    currency: 'SAR',
    paymentMode: 'mortgage',
    downPayment: 900_000,
    timelineDays: 60,
    notes:
      'Zero-phone Riyadh buyer seeking modern smart villa in Hittin or Diriyah corridor, REGA FAL licensed advisors only.',
    clarityScore: 95,
    intentTier: 'gold',
    buyerTrustScore: 94,
    financialBadge: 'Mortgage Pre-Qualified: SAR 4.5M · Al Rajhi Home Finance',
    status: 'matched',
    matchedBrokerIds: ['BRK-RUH-01', 'BRK-RUH-02'],
    createdAt: isoHoursAgo(18),
  });
  const ruhAudit = auditProposal({
    market: 'riyadh',
    district: 'Hittin',
    areaSqm: 340,
    totalPrice: 4_250_000,
    downPayment: 850_000,
    installmentYears: 15,
    maintenanceFeePct: 2,
    deliveryYear: 2027,
    briefBudgetMax: 4_800_000,
  });
  coreDb.createProposal({
    id: 'PROP-RUH-01',
    briefId: 'BRF-RUH-6310',
    brokerId: 'BRK-RUH-01',
    projectName: 'Diriyah Sovereign Villas — Hittin',
    district: 'Hittin',
    unitType: '4BR Villa',
    areaSqm: 340,
    totalPrice: 4_250_000,
    downPayment: 850_000,
    installmentYears: 15,
    monthlyInstallment: ruhAudit.monthlyInstallment,
    maintenanceFeePct: 2,
    deliveryYear: 2027,
    notes: 'Direct REGA FAL verified villa with private courtyard, Wafi-escrow compliant delivery.',
    aiAudit: ruhAudit.aiAudit,
    status: 'shortlisted',
    createdAt: isoHoursAgo(15),
  });
  const ruhRoute = vaultDb.allocateProxyRoute({
    sessionId: 'SES-RUH-6310',
    blindBuyerId: 'BUY-6310',
    brokerId: 'BRK-RUH-01',
    market: 'riyadh',
    explicitProxyDid: '+966 11 510 6310',
    ttlDays: 7,
  });
  coreDb.createSession({
    id: 'SES-RUH-6310',
    briefId: 'BRF-RUH-6310',
    blindBuyerId: 'BUY-6310',
    brokerId: 'BRK-RUH-01',
    proxyDid: ruhRoute.proxyDid,
    ttlExpiresAt: ruhRoute.ttlExpiresAt,
    createdAt: isoHoursAgo(12),
  });
  coreDb.addChatMessage({
    id: 'MSG-RUH-01',
    sessionId: 'SES-RUH-6310',
    senderRole: 'system',
    senderLabel: 'BeitEznak Shield',
    body: 'Zero-Phone Ghost channel active for Riyadh (REGA FAL verified). Audio calls run over encrypted WebRTC with zero phone number on file.',
    redacted: false,
    redactionReason: null,
    createdAt: isoHoursAgo(12),
  });
  coreDb.addChatMessage({
    id: 'MSG-RUH-02',
    sessionId: 'SES-RUH-6310',
    senderRole: 'broker',
    senderLabel: 'Sultan Al-Qahtani (Diriyah Sovereign Realty)',
    body: 'Welcome BUY-6310. The Hittin 340 sqm corner villa is Wafi-verified and aligns with your Al Rajhi pre-qualification.',
    redacted: false,
    redactionReason: null,
    createdAt: isoHoursAgo(10),
  });

  // Seed Verified Primary Developer Inventory (Portal C)
  const seedInventory = [
    {
      id: 'INV-CAI-01',
      developerName: 'Emaar Misr',
      projectName: 'Mivida Parc Residences',
      market: 'cairo' as const,
      district: 'New Cairo',
      unitType: '3BR Apartment',
      areaSqm: 195,
      officialPrice: 14_200_000,
      currency: 'EGP' as const,
      minDownPaymentPct: 10,
      maxInstallmentYears: 8,
      deliveryYear: 2027,
      unitsAvailable: 14,
      verifiedAt: isoHoursAgo(6),
    },
    {
      id: 'INV-CAI-02',
      developerName: 'Hyde Park Developments',
      projectName: 'Hyde Park Central Views',
      market: 'cairo' as const,
      district: 'Fifth Settlement',
      unitType: '3BR Apartment',
      areaSqm: 205,
      officialPrice: 14_950_000,
      currency: 'EGP' as const,
      minDownPaymentPct: 10,
      maxInstallmentYears: 8,
      deliveryYear: 2028,
      unitsAvailable: 22,
      verifiedAt: isoHoursAgo(5),
    },
    {
      id: 'INV-CAI-03',
      developerName: 'SODIC',
      projectName: 'The Estates New Zayed',
      market: 'cairo' as const,
      district: 'Sheikh Zayed',
      unitType: '4BR Villa',
      areaSqm: 295,
      officialPrice: 21_800_000,
      currency: 'EGP' as const,
      minDownPaymentPct: 10,
      maxInstallmentYears: 8,
      deliveryYear: 2028,
      unitsAvailable: 7,
      verifiedAt: isoHoursAgo(4),
    },
    {
      id: 'INV-DXB-01',
      developerName: 'Emaar Properties',
      projectName: 'Park Horizon — Dubai Hills',
      market: 'dubai' as const,
      district: 'Dubai Hills',
      unitType: '2BR Apartment',
      areaSqm: 122,
      officialPrice: 2_850_000,
      currency: 'AED' as const,
      minDownPaymentPct: 20,
      maxInstallmentYears: 5,
      deliveryYear: 2027,
      unitsAvailable: 11,
      verifiedAt: isoHoursAgo(5),
    },
    {
      id: 'INV-DXB-02',
      developerName: 'Emaar Properties',
      projectName: 'Creek Waters Residences',
      market: 'dubai' as const,
      district: 'Dubai Creek Harbour',
      unitType: '3BR Apartment',
      areaSqm: 168,
      officialPrice: 3_950_000,
      currency: 'AED' as const,
      minDownPaymentPct: 10,
      maxInstallmentYears: 4,
      deliveryYear: 2027,
      unitsAvailable: 9,
      verifiedAt: isoHoursAgo(3),
    },
    {
      id: 'INV-DXB-03',
      developerName: 'Sobha Realty',
      projectName: 'Sobha Hartland II Skyscape',
      market: 'dubai' as const,
      district: 'Dubai Marina',
      unitType: '2BR Apartment',
      areaSqm: 115,
      officialPrice: 2_690_000,
      currency: 'AED' as const,
      minDownPaymentPct: 20,
      maxInstallmentYears: 4,
      deliveryYear: 2028,
      unitsAvailable: 18,
      verifiedAt: isoHoursAgo(2),
    },
    {
      id: 'INV-RUH-01',
      developerName: 'ROSHN Group',
      projectName: 'SEDRA Phase 3 — North Riyadh',
      market: 'riyadh' as const,
      district: 'Al Narjis',
      unitType: '4BR Villa',
      areaSqm: 310,
      officialPrice: 2_890_000,
      currency: 'SAR' as const,
      minDownPaymentPct: 10,
      maxInstallmentYears: 20,
      deliveryYear: 2027,
      unitsAvailable: 16,
      verifiedAt: isoHoursAgo(3),
    },
    {
      id: 'INV-RUH-02',
      developerName: 'Diriyah Company',
      projectName: 'Diriyah Gate Private Residences',
      market: 'riyadh' as const,
      district: 'Diriyah',
      unitType: '4BR Villa',
      areaSqm: 365,
      officialPrice: 4_850_000,
      currency: 'SAR' as const,
      minDownPaymentPct: 15,
      maxInstallmentYears: 15,
      deliveryYear: 2028,
      unitsAvailable: 6,
      verifiedAt: isoHoursAgo(2),
    },
  ];
  for (const item of seedInventory) {
    coreDb.createDeveloperInventoryItem(item);
  }

  // Seed one historical resolved dispute in the Ops Arbitration Desk
  coreDb.createDisputeCase({
    id: 'DSP-SEED-01',
    sessionId: 'SES-DXB-7104',
    market: 'dubai',
    openedByRole: 'buyer',
    blindBuyerId: 'BUY-7104',
    brokerId: 'BRK-DXB-04',
    category: 'bait_pricing',
    summary: 'Historical audit: Golf Grand flash quote flagged 31% below Dubai Hills median.',
    status: 'penalty_applied',
    resolutionNote: 'AI Proposal Auditor confirmed bait anomaly; -4 Merit penalty recorded.',
    createdAt: isoHoursAgo(18),
    resolvedAt: isoHoursAgo(16),
  });
}
