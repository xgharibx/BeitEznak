import crypto from 'node:crypto';
import type {
  Broker,
  BrokerReviewRating,
  BrokerTier,
  BuyerReviewRating,
  DemandBrief,
  DoubleBlindReview,
  IntentTier,
  LicenseAuthority,
  LicenseValidationResult,
  Market,
} from '../types.js';

export interface RankedBrokerMatch {
  broker: Broker;
  matchScore: number;
  breakdown: {
    meritComponent: number;
    closeRateComponent: number;
    districtFitComponent: number;
    slaComponent: number;
    explorationComponent: number;
  };
}

const TIER_ALLOWED_BROKERS: Record<IntentTier, BrokerTier[]> = {
  explorer: ['standard', 'pro'],
  silver: ['pro', 'elite'],
  gold: ['elite'],
};

function computeDistrictFit(brokerDistricts: string[], targetDistrict: string): number {
  const target = targetDistrict.trim().toLowerCase();
  const normalizedList = brokerDistricts.map((d) => d.trim().toLowerCase());

  if (normalizedList.includes(target)) return 1.0;

  // Cairo New Cairo <-> Fifth Settlement adjacency equivalence
  const isNewCairoCluster = (d: string) =>
    d.includes('new cairo') || d.includes('fifth settlement') || d.includes('5th settlement');
  if (isNewCairoCluster(target) && normalizedList.some(isNewCairoCluster)) {
    return 0.95;
  }

  // Partial substring fit
  if (normalizedList.some((d) => d.includes(target) || target.includes(d))) {
    return 0.85;
  }

  return 0.35;
}

function deterministicExplorationScore(seedKey: string): number {
  const digest = crypto.createHash('sha256').update(seedKey, 'utf8').digest();
  // Map first 2 bytes cleanly into [0.20, 1.00] so rising brokers get fair meritocratic discovery
  const raw = digest.readUInt16BE(0) / 65535;
  return 0.2 + raw * 0.8;
}

export function matchBrokersForBrief(params: {
  briefId: string;
  market: Market;
  district: string;
  intentTier: IntentTier;
  brokers: Broker[];
  limit?: number;
}): RankedBrokerMatch[] {
  const limit = params.limit ?? 3;
  const allowedTiers = TIER_ALLOWED_BROKERS[params.intentTier];

  const marketEligible = params.brokers.filter(
    (b) => b.market === params.market && !b.suspended && b.licenseVerified
  );

  let pool = marketEligible.filter((b) => allowedTiers.includes(b.tier));

  // If Gold tier has fewer than `limit` active Elite brokers in market, fill shortfall with highest-merit Pro
  if (params.intentTier === 'gold' && pool.length < limit) {
    const existingIds = new Set(pool.map((b) => b.id));
    const proFallback = marketEligible
      .filter((b) => b.tier === 'pro' && !existingIds.has(b.id))
      .sort((a, b) => b.meritScore - a.meritScore)
      .slice(0, limit - pool.length);
    pool = [...pool, ...proFallback];
  }

  const maxClosed = Math.max(25, ...pool.map((b) => b.closedDeals));

  const ranked: RankedBrokerMatch[] = pool.map((broker) => {
    const meritNorm = Math.max(0, Math.min(1, broker.meritScore / 100));
    const closeRateNorm = Math.max(0, Math.min(1, broker.closedDeals / maxClosed));
    const districtFit = computeDistrictFit(broker.districts, params.district);
    const slaNorm = Math.max(0, Math.min(1, 1 - broker.responseSlaMinutes / 60));
    const exploration = deterministicExplorationScore(`${params.briefId}:${broker.id}`);

    const meritComponent = 0.35 * meritNorm;
    const closeRateComponent = 0.25 * closeRateNorm;
    const districtFitComponent = 0.2 * districtFit;
    const slaComponent = 0.1 * slaNorm;
    const explorationComponent = 0.1 * exploration;

    const total =
      meritComponent +
      closeRateComponent +
      districtFitComponent +
      slaComponent +
      explorationComponent;

    // Slight tier purity priority so Elite brokers stay ahead of fallback Pro on Gold briefs
    const tierBonus = params.intentTier === 'gold' && broker.tier === 'elite' ? 0.05 : 0;

    return {
      broker,
      matchScore: Math.round((total + tierBonus) * 1000) / 1000,
      breakdown: {
        meritComponent: Math.round(meritComponent * 1000) / 1000,
        closeRateComponent: Math.round(closeRateComponent * 1000) / 1000,
        districtFitComponent: Math.round(districtFitComponent * 1000) / 1000,
        slaComponent: Math.round(slaComponent * 1000) / 1000,
        explorationComponent: Math.round(explorationComponent * 1000) / 1000,
      },
    };
  });

  ranked.sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    return b.broker.meritScore - a.broker.meritScore;
  });

  return ranked.slice(0, limit);
}

export function canBrokerAccessBrief(broker: Broker, brief: DemandBrief): boolean {
  if (broker.market !== brief.market) return false;
  if (broker.suspended) return false;
  if (brief.matchedBrokerIds.includes(broker.id)) return true;
  const allowedTiers = TIER_ALLOWED_BROKERS[brief.intentTier];
  return allowedTiers.includes(broker.tier);
}

export function evaluateDoubleBlindReview(params: {
  id: string;
  sessionId: string;
  buyerSubmitted: boolean;
  brokerSubmitted: boolean;
  buyerRating?: BuyerReviewRating;
  brokerRating?: BrokerReviewRating;
}): DoubleBlindReview {
  const revealed = params.buyerSubmitted && params.brokerSubmitted;
  const base: DoubleBlindReview = {
    id: params.id,
    sessionId: params.sessionId,
    buyerSubmitted: params.buyerSubmitted,
    brokerSubmitted: params.brokerSubmitted,
    revealed,
  };

  // Simultaneous Double-Blind Guarantee: NEVER expose either review until BOTH sides submit
  if (revealed) {
    if (params.buyerRating) base.buyerRating = params.buyerRating;
    if (params.brokerRating) base.brokerRating = params.brokerRating;
  }

  return base;
}

export function validateBrokerLicense(
  authority: LicenseAuthority,
  licenseNumber: string
): LicenseValidationResult {
  const normalized = licenseNumber.trim().toUpperCase().replace(/\s+/g, '');

  if (authority === 'GOEIC') {
    const valid = /^(?:GOEIC-\d{4}-\d{4,6}|GOEIC-\d{4,8}|EG-RE-\d{4,8})$/.test(normalized);
    return {
      valid,
      authority,
      normalizedNumber: normalized,
      reason: valid
        ? 'Valid Egypt GOEIC real estate brokerage registration format verified.'
        : 'Invalid GOEIC format. Expected GOEIC-YYYY-XXXX, GOEIC-XXXXX, or EG-RE-XXXXX.',
    };
  }

  if (authority === 'DLD_RERA') {
    const valid = /^(?:(?:RERA|ORN|BRN|DLD)-\d{4,7}|\d{5,7})$/.test(normalized);
    return {
      valid,
      authority,
      normalizedNumber: normalized,
      reason: valid
        ? 'Valid Dubai DLD/RERA ORN/BRN license format verified.'
        : 'Invalid DLD/RERA format. Expected RERA-XXXXX, ORN-XXXXX, BRN-XXXXX, or 5-7 digit RERA ID.',
    };
  }

  // REGA_FAL (Saudi Arabia)
  const valid = /^(?:FAL-\d{8,12}|1[12]00\d{6})$/.test(normalized);
  return {
    valid,
    authority,
    normalizedNumber: normalized,
    reason: valid
      ? 'Valid Saudi REGA FAL brokerage license format verified.'
      : 'Invalid REGA FAL format. Expected FAL-XXXXXXXXXX or 10-digit 1100XXXXXX license.',
  };
}
