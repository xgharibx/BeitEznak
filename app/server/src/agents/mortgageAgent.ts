import { currencyForMarket, type Market, type MortgageOfferQuote } from '../types.js';

export type EmploymentType = 'salaried' | 'business_owner' | 'expat_investor';

export interface BlindMortgageInput {
  market: Market;
  monthlyIncome: number;
  monthlyDebt: number;
  downPayment: number;
  tenorYears: number;
  employmentType: EmploymentType;
}

interface BankProductSpec {
  bankCode: string;
  bankName: string;
  productName: string;
  baseAprPct: number;
  maxLtvPct: number;
  dbrCapPct: number;
  originationPct: number;
  shariaCompliant: boolean;
}

const MARKET_BANKS: Record<Market, BankProductSpec[]> = {
  cairo: [
    {
      bankCode: 'CIB-EG',
      bankName: 'CIB Private Mortgage',
      productName: 'Prime Residential Financing',
      baseAprPct: 21.5,
      maxLtvPct: 80,
      dbrCapPct: 45,
      originationPct: 0.9,
      shariaCompliant: false,
    },
    {
      bankCode: 'QNB-EG',
      bankName: 'QNB Alahli Home Finance',
      productName: 'Compound Villa & Residence Plan',
      baseAprPct: 22.0,
      maxLtvPct: 80,
      dbrCapPct: 45,
      originationPct: 0.85,
      shariaCompliant: false,
    },
    {
      bankCode: 'ADIB-EG',
      bankName: 'ADIB Egypt Murabaha',
      productName: 'Sharia-Compliant Home Ijara',
      baseAprPct: 22.4,
      maxLtvPct: 75,
      dbrCapPct: 42,
      originationPct: 0.8,
      shariaCompliant: true,
    },
  ],
  dubai: [
    {
      bankCode: 'ENBD-AE',
      bankName: 'Emirates NBD',
      productName: 'Fixed 3-Year Prime Home Loan',
      baseAprPct: 4.35,
      maxLtvPct: 80,
      dbrCapPct: 50,
      originationPct: 0.85,
      shariaCompliant: false,
    },
    {
      bankCode: 'ADIB-AE',
      bankName: 'Abu Dhabi Islamic Bank',
      productName: 'Bina’a Islamic Home Finance',
      baseAprPct: 4.49,
      maxLtvPct: 80,
      dbrCapPct: 50,
      originationPct: 0.8,
      shariaCompliant: true,
    },
    {
      bankCode: 'MSHQ-AE',
      bankName: 'Mashreq Home Finance',
      productName: 'Expat & Non-Resident Priority Loan',
      baseAprPct: 4.65,
      maxLtvPct: 75,
      dbrCapPct: 48,
      originationPct: 0.95,
      shariaCompliant: false,
    },
  ],
  riyadh: [
    {
      bankCode: 'RJHI-SA',
      bankName: 'Al Rajhi Home Finance',
      productName: 'Watani Sharia Residential Murabaha',
      baseAprPct: 4.25,
      maxLtvPct: 90,
      dbrCapPct: 55,
      originationPct: 0.8,
      shariaCompliant: true,
    },
    {
      bankCode: 'SNB-SA',
      bankName: 'Saudi National Bank (SNB)',
      productName: 'AlAhli Vision Home Finance',
      baseAprPct: 4.4,
      maxLtvPct: 85,
      dbrCapPct: 55,
      originationPct: 0.85,
      shariaCompliant: true,
    },
    {
      bankCode: 'RIBL-SA',
      bankName: 'Riyad Bank',
      productName: 'Executive Diriyah & KAFD Finance',
      baseAprPct: 4.55,
      maxLtvPct: 80,
      dbrCapPct: 50,
      originationPct: 0.9,
      shariaCompliant: true,
    },
  ],
};

function pvAnnuity(monthlyPayment: number, annualRatePct: number, years: number): number {
  const n = Math.max(12, years * 12);
  const r = annualRatePct / 100 / 12;
  if (r <= 0) return monthlyPayment * n;
  return (monthlyPayment * (1 - Math.pow(1 + r, -n))) / r;
}

function pmtAnnuity(principal: number, annualRatePct: number, years: number): number {
  if (principal <= 0) return 0;
  const n = Math.max(12, years * 12);
  const r = annualRatePct / 100 / 12;
  if (r <= 0) return principal / n;
  return (principal * r) / (1 - Math.pow(1 + r, -n));
}

export function evaluateBlindMortgage(input: BlindMortgageInput): {
  currency: 'EGP' | 'AED' | 'SAR';
  zeroPiiAttestation: true;
  quotes: MortgageOfferQuote[];
} {
  const currency = currencyForMarket(input.market);
  const banks = MARKET_BANKS[input.market];
  const employmentLtvPenalty =
    input.employmentType === 'expat_investor' ? 10 : input.employmentType === 'business_owner' ? 5 : 0;
  const employmentRateBump =
    input.employmentType === 'expat_investor' ? 0.35 : input.employmentType === 'business_owner' ? 0.2 : 0;

  const quotes: MortgageOfferQuote[] = banks.map((spec) => {
    const rateAprPct = Number((spec.baseAprPct + employmentRateBump).toFixed(2));
    const ltvPct = Math.max(55, spec.maxLtvPct - employmentLtvPenalty);
    const maxMonthlyAllowance = Math.max(
      0,
      input.monthlyIncome * (spec.dbrCapPct / 100) - input.monthlyDebt
    );

    const loanFromIncome = pvAnnuity(maxMonthlyAllowance, rateAprPct, input.tenorYears);
    const maxBudgetFromDownPayment =
      ltvPct < 100 ? input.downPayment / (1 - ltvPct / 100) : input.downPayment * 5;
    const maxLoanFromDownPayment = Math.max(0, maxBudgetFromDownPayment - input.downPayment);

    const maxLoanAmount = Math.max(0, Math.round(Math.min(loanFromIncome, maxLoanFromDownPayment)));
    const maxPropertyBudget = Math.round(maxLoanAmount + input.downPayment);
    const monthlyPayment = Math.round(pmtAnnuity(maxLoanAmount, rateAprPct, input.tenorYears));
    const originationCommissionEstimate = Math.round(maxLoanAmount * (spec.originationPct / 100));

    return {
      bankCode: spec.bankCode,
      bankName: spec.bankName,
      productName: spec.productName,
      currency,
      maxLoanAmount,
      maxPropertyBudget,
      rateAprPct,
      monthlyPayment,
      tenorYears: input.tenorYears,
      ltvPct,
      originationCommissionEstimate,
      shariaCompliant: spec.shariaCompliant,
    };
  });

  quotes.sort((a, b) => b.maxPropertyBudget - a.maxPropertyBudget);

  return {
    currency,
    zeroPiiAttestation: true,
    quotes,
  };
}
