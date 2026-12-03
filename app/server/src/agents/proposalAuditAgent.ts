import { currencyForMarket, type Currency, type Market, type ProposalAuditResult } from '../types.js';

const CAIRO_MEDIANS_PER_SQM: Record<string, number> = {
  'new cairo': 72_000,
  'fifth settlement': 74_000,
  'sheikh zayed': 68_000,
  'mostakbal city': 54_000,
  'north coast': 95_000,
  'new capital': 48_000,
};

const DUBAI_MEDIANS_PER_SQM: Record<string, number> = {
  'dubai hills': 23_500,
  'dubai marina': 25_000,
  'dubai creek harbour': 22_000,
  'downtown dubai': 31_000,
  'palm jumeirah': 42_000,
  'business bay': 24_000,
};

const RIYADH_MEDIANS_PER_SQM: Record<string, number> = {
  hittin: 12_500,
  diriyah: 13_500,
  kafd: 14_000,
  'al olaya': 11_000,
  'al malqa': 10_200,
  'al narjis': 8_400,
};

export interface ProposalAuditInput {
  market: Market;
  district: string;
  areaSqm: number;
  totalPrice: number;
  downPayment: number;
  installmentYears: number;
  monthlyInstallment?: number;
  maintenanceFeePct: number;
  deliveryYear: number;
  briefBudgetMax?: number;
}

export function getDistrictMedianPerSqm(market: Market, district: string): number {
  const key = district.trim().toLowerCase();
  const table =
    market === 'dubai'
      ? DUBAI_MEDIANS_PER_SQM
      : market === 'riyadh'
        ? RIYADH_MEDIANS_PER_SQM
        : CAIRO_MEDIANS_PER_SQM;
  if (table[key]) return table[key];

  for (const [k, val] of Object.entries(table)) {
    if (key.includes(k) || k.includes(key)) {
      return val;
    }
  }
  return market === 'dubai' ? 24_000 : market === 'riyadh' ? 11_000 : 65_000;
}

function formatMillions(value: number, currency: Currency): string {
  if (value >= 1_000_000) {
    return `${currency} ${(value / 1_000_000).toFixed(2)}M`;
  }
  return `${currency} ${Math.round(value).toLocaleString('en-US')}`;
}

export function computeMonthlyInstallment(
  totalPrice: number,
  downPayment: number,
  installmentYears: number
): number {
  if (installmentYears <= 0) return 0;
  const remaining = Math.max(0, totalPrice - downPayment);
  return Math.round(remaining / (installmentYears * 12));
}

export function auditProposal(input: ProposalAuditInput): {
  monthlyInstallment: number;
  aiAudit: ProposalAuditResult;
} {
  const currency: Currency = currencyForMarket(input.market);
  const marketMedianPerSqm = getDistrictMedianPerSqm(input.market, input.district);
  const pricePerSqm = Math.round(input.totalPrice / Math.max(1, input.areaSqm));
  const maintenanceAmount = Math.round(input.totalPrice * (input.maintenanceFeePct / 100));
  const effectiveTotalOutlay = Math.round(input.totalPrice + maintenanceAmount);

  const trueMonthly = computeMonthlyInstallment(
    input.totalPrice,
    input.downPayment,
    input.installmentYears
  );
  const effectiveMonthly =
    typeof input.monthlyInstallment === 'number' && input.monthlyInstallment > 0
      ? Math.round(input.monthlyInstallment)
      : trueMonthly;

  const warnings: string[] = [];
  let baitPriceFlag = false;

  const deviationRatio = (pricePerSqm - marketMedianPerSqm) / marketMedianPerSqm;
  const deviationPct = Math.round(deviationRatio * 100);

  // 1. Bait-price check: >25% suspiciously below district median
  if (pricePerSqm < marketMedianPerSqm * 0.75) {
    baitPriceFlag = true;
    warnings.push(
      `Bait-price anomaly: ${currency} ${pricePerSqm.toLocaleString('en-US')}/sqm is ${Math.abs(
        deviationPct
      )}% below ${input.district} median (${currency} ${marketMedianPerSqm.toLocaleString(
        'en-US'
      )}/sqm). Verify actual unit availability and hidden delivery premiums.`
    );
  } else if (pricePerSqm > marketMedianPerSqm * 1.3) {
    warnings.push(
      `Above-market pricing: ${currency} ${pricePerSqm.toLocaleString('en-US')}/sqm sits +${deviationPct}% above ${input.district} median.`
    );
  }

  // 2. Unrealistic installment math check
  if (input.installmentYears > 0 && trueMonthly > 0) {
    if (
      typeof input.monthlyInstallment === 'number' &&
      input.monthlyInstallment > 0 &&
      input.monthlyInstallment < trueMonthly * 0.65
    ) {
      baitPriceFlag = true;
      warnings.push(
        `Unrealistic installment math: quoted ${currency} ${input.monthlyInstallment.toLocaleString(
          'en-US'
        )}/mo understates true amortized payment (${currency} ${trueMonthly.toLocaleString(
          'en-US'
        )}/mo) — likely hides balloon payments.`
      );
    }
    if (input.installmentYears > 15) {
      warnings.push(
        `Extended ${input.installmentYears}-year payment plan exceeds standard developer terms; verify back-loaded escalation clauses.`
      );
    }
  }

  // 3. Down payment sanity check
  if (input.downPayment > input.totalPrice) {
    warnings.push('Down payment exceeds total listed price — verify pricing schedule.');
  }

  // 4. Maintenance fee check
  if (input.maintenanceFeePct > 10) {
    warnings.push(
      `High maintenance deposit (${input.maintenanceFeePct}%) adds ${formatMillions(
        maintenanceAmount,
        currency
      )} to effective outlay.`
    );
  }

  // 5. Buyer budget fit check
  if (
    typeof input.briefBudgetMax === 'number' &&
    input.briefBudgetMax > 0 &&
    effectiveTotalOutlay > input.briefBudgetMax * 1.05
  ) {
    const overPct = Math.round(
      ((effectiveTotalOutlay - input.briefBudgetMax) / input.briefBudgetMax) * 100
    );
    warnings.push(
      `Effective total outlay (${formatMillions(
        effectiveTotalOutlay,
        currency
      )}) exceeds buyer max budget by ${overPct}%.`
    );
  }

  // 6. Delivery horizon check
  const currentYear = new Date().getUTCFullYear();
  if (input.deliveryYear > currentYear + 5) {
    warnings.push(
      `Long off-plan horizon (delivery ${input.deliveryYear}) carries higher handover delay exposure.`
    );
  }

  const deviationLabel = deviationPct >= 0 ? `+${deviationPct}%` : `${deviationPct}%`;
  const installmentNote =
    input.installmentYears > 0
      ? ` (~${currency} ${trueMonthly.toLocaleString('en-US')}/mo over ${input.installmentYears} yrs)`
      : ' (cash settlement)';

  const summary = baitPriceFlag
    ? `CAUTION — Bait-price risk flagged. Listed at ${currency} ${pricePerSqm.toLocaleString(
        'en-US'
      )}/sqm (${deviationLabel} vs ${input.district} median). Effective total outlay with ${
        input.maintenanceFeePct
      }% maintenance is ${formatMillions(effectiveTotalOutlay, currency)}.`
    : `Verified fair-market audit at ${currency} ${pricePerSqm.toLocaleString(
        'en-US'
      )}/sqm (${deviationLabel} vs ${input.district} median). Effective outlay including ${
        input.maintenanceFeePct
      }% maintenance is ${formatMillions(effectiveTotalOutlay, currency)}${installmentNote}.`;

  return {
    monthlyInstallment: effectiveMonthly,
    aiAudit: {
      pricePerSqm,
      marketMedianPerSqm,
      effectiveTotalOutlay,
      baitPriceFlag,
      warnings,
      summary,
    },
  };
}
