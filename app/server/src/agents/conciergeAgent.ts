import {
  currencyForMarket,
  type ConciergeParseResult,
  type IntentTier,
  type Market,
  type ParsedBriefDraft,
  type PaymentMode,
} from '../types.js';
import { normalizeDigitsForCrypto } from '../vault/crypto.js';
import { scanAndScrubLeakage } from './antiLeakageAgent.js';

interface DistrictPattern {
  canonical: string;
  market: Market;
  patterns: RegExp[];
}

const DISTRICT_PATTERNS: DistrictPattern[] = [
  // Cairo districts
  {
    canonical: 'Fifth Settlement',
    market: 'cairo',
    patterns: [
      /fifth\s+settlement/i,
      /5th\s+settlement/i,
      /tagamo[a3]/i,
      /hyde\s+park/i,
      /التجمع\s*الخامس/,
      /التجمع/,
    ],
  },
  {
    canonical: 'New Cairo',
    market: 'cairo',
    patterns: [
      /new\s+cairo/i,
      /golden\s+square/i,
      /mivida/i,
      /madinaty/i,
      /القاهرة\s*الجديدة/,
      /القاهره\s*الجديده/,
      /مدينتي/,
    ],
  },
  {
    canonical: 'Sheikh Zayed',
    market: 'cairo',
    patterns: [
      /sheikh\s+zayed/i,
      /new\s+zayed/i,
      /\bzayed\b/i,
      /الشيخ\s*زايد/,
      /زايد\s*الجديدة/,
      /زايد/,
    ],
  },
  {
    canonical: 'Mostakbal City',
    market: 'cairo',
    patterns: [/mostakbal\s*city/i, /mostakbal/i, /مستقبل\s*سيتي/, /مدينة\s*المستقبل/, /المستقبل/],
  },
  {
    canonical: 'North Coast',
    market: 'cairo',
    patterns: [
      /north\s+coast/i,
      /\bsahel\b/i,
      /ras\s+el\s*hekma/i,
      /marassi/i,
      /الساحل\s*الشمالي/,
      /الساحل/,
      /رأس\s*الحكمة/,
    ],
  },
  {
    canonical: 'New Capital',
    market: 'cairo',
    patterns: [
      /new\s+(?:admin(?:istrative)?\s+)?capital/i,
      /العاصمة\s*الإدارية/,
      /العاصمه\s*الاداريه/,
    ],
  },
  // Dubai districts
  {
    canonical: 'Dubai Hills',
    market: 'dubai',
    patterns: [/dubai\s+hills(?:\s+estate)?/i, /دبي\s*هيلز/],
  },
  {
    canonical: 'Dubai Marina',
    market: 'dubai',
    patterns: [/dubai\s+marina/i, /\bmarina\b/i, /دبي\s*مارينا/, /مارينا/],
  },
  {
    canonical: 'Dubai Creek Harbour',
    market: 'dubai',
    patterns: [/dubai\s+creek(?:\s+harbour)?/i, /creek\s+harbour/i, /خور\s*دبي/, /كريك\s*هاربور/],
  },
  {
    canonical: 'Downtown Dubai',
    market: 'dubai',
    patterns: [
      /downtown\s+dubai/i,
      /\bdowntown\b/i,
      /burj\s+khalifa/i,
      /وسط\s*مدينة\s*دبي/,
      /داون\s*تاون/,
    ],
  },
  {
    canonical: 'Palm Jumeirah',
    market: 'dubai',
    patterns: [/palm\s+jumeirah/i, /the\s+palm/i, /نخلة\s*جميرا/, /النخلة/],
  },
  {
    canonical: 'Business Bay',
    market: 'dubai',
    patterns: [/business\s+bay/i, /الخليج\s*التجاري/],
  },
  // Riyadh (KSA) districts
  {
    canonical: 'Hittin',
    market: 'riyadh',
    patterns: [/\bhittin\b/i, /حطين/],
  },
  {
    canonical: 'Diriyah',
    market: 'riyadh',
    patterns: [/diriyah/i, /الدرعية/, /الدرعيه/],
  },
  {
    canonical: 'KAFD',
    market: 'riyadh',
    patterns: [/\bkafd\b/i, /king\s+abdullah\s+financial/i, /كافد/, /مركز\s*الملك\s*عبدالله\s*المالي/],
  },
  {
    canonical: 'Al Olaya',
    market: 'riyadh',
    patterns: [/olaya/i, /العليا/],
  },
  {
    canonical: 'Al Malqa',
    market: 'riyadh',
    patterns: [/malqa/i, /الملقا/],
  },
  {
    canonical: 'Al Narjis',
    market: 'riyadh',
    patterns: [/narjis/i, /النرجس/, /sedra/i, /سدرة/],
  },
];

function parseNumericWithUnit(valueStr: string, unitStr?: string): number {
  const cleaned = valueStr.replace(/,/g, '').trim();
  const base = Number.parseFloat(cleaned);
  if (!Number.isFinite(base)) return 0;

  const u = (unitStr ?? '').trim().toLowerCase();
  if (
    u === 'm' ||
    u === 'mn' ||
    u === 'mil' ||
    u === 'million' ||
    u === 'millions' ||
    u === 'مليون' ||
    u === 'ملايين'
  ) {
    return Math.round(base * 1_000_000);
  }
  if (u === 'k' || u === 'thousand' || u === 'ألف' || u === 'الف' || u === 'الاف' || u === 'آلاف') {
    return Math.round(base * 1_000);
  }
  return Math.round(base);
}

function isPredominantlyArabic(text: string): boolean {
  const arabicMatches = text.match(/[\u0600-\u06FF]/g) ?? [];
  const latinMatches = text.match(/[A-Za-z]/g) ?? [];
  return arabicMatches.length > latinMatches.length;
}

function detectDistrictAndMarket(
  text: string,
  requestedMarket: Market
): { district: string | null; market: Market } {
  for (const entry of DISTRICT_PATTERNS) {
    if (entry.patterns.some((p) => p.test(text))) {
      return { district: entry.canonical, market: entry.market };
    }
  }
  return { district: null, market: requestedMarket };
}

function detectUnitType(text: string): string | null {
  let bedrooms: number | null = null;

  const brNumeric = text.match(/\b([1-6])\s*(?:br|bed(?:room)?s?|bdr)\b/i);
  if (brNumeric) {
    bedrooms = Number.parseInt(brNumeric[1], 10);
  } else if (/(?:غرفة\s*واحدة|غرفه\s*واحده|1\s*غرف[ةه])/.test(text)) {
    bedrooms = 1;
  } else if (/(?:غرفتين|2\s*غرف[ةه]?)/.test(text)) {
    bedrooms = 2;
  } else if (/(?:ثلاث\s*غرف|تلات\s*غرف|3\s*غرف)/.test(text)) {
    bedrooms = 3;
  } else if (/(?:أربع\s*غرف|اربع\s*غرف|4\s*غرف)/.test(text)) {
    bedrooms = 4;
  } else if (/(?:خمس\s*غرف|5\s*غرف)/.test(text)) {
    bedrooms = 5;
  }

  let baseType: string | null = null;
  if (/standalone\s*villa|فيلا\s*مستقلة|فيلا\s*مستقله/i.test(text)) {
    baseType = 'Standalone Villa';
  } else if (/twin\s*house|twinhouse|توين\s*هاوس/i.test(text)) {
    baseType = 'Twin House';
  } else if (/town\s*house|townhouse|تاون\s*هاوس/i.test(text)) {
    baseType = 'Townhouse';
  } else if (/\bvilla\b|فيلا|فيلة|فيله/i.test(text)) {
    baseType = 'Villa';
  } else if (/penthouse|بنتهاوس/i.test(text)) {
    baseType = 'Penthouse';
  } else if (/duplex|دوبلكس/i.test(text)) {
    baseType = 'Duplex';
  } else if (/chalet|شاليه/i.test(text)) {
    baseType = 'Chalet';
  } else if (/studio|ستوديو/i.test(text)) {
    return 'Studio';
  } else if (/apartment|flat|condo|شقة|شقه/i.test(text)) {
    baseType = 'Apartment';
  }

  if (bedrooms && baseType) {
    return `${bedrooms}BR ${baseType}`;
  }
  if (bedrooms) {
    return `${bedrooms}BR Apartment`;
  }
  return baseType;
}

function detectPaymentMode(text: string): PaymentMode | null {
  if (/\bcash\b|كاش|نقدي|نقداً/i.test(text)) {
    return 'cash';
  }
  if (/mortgage|bank\s*finance|home\s*loan|تمويل\s*عقاري|تمويل\s*بنكي|قرض\s*عقاري/i.test(text)) {
    return 'mortgage';
  }
  if (
    /installment|payment\s*plan|over\s+\d+\s+years?|أقساط|اقساط|تقسيط|قسط|على\s*\d+\s*(?:سنين|سنوات)/i.test(
      text
    )
  ) {
    return 'installments';
  }
  return null;
}

function detectDownPaymentAndSanitize(text: string): {
  downPayment: number | null;
  downPaymentPct: number | null;
  textWithoutDp: string;
} {
  let downPayment: number | null = null;
  let downPaymentPct: number | null = null;
  let textWithoutDp = text;

  // Percentage down payment (e.g. "15% down payment" or "مقدم 10%")
  const pctPattern =
    /(?:(?:down\s*payment|downpayment|\bdp\b|مقدم|دفعة\s*مقدمة|دفعه\s*مقدمه)\s*(?:of\s*)?(\d{1,2}(?:\.\d+)?)\s*%|(\d{1,2}(?:\.\d+)?)\s*%\s*(?:down\s*payment|downpayment|\bdown\b|\bdp\b|مقدم))/i;
  const pctMatch = textWithoutDp.match(pctPattern);
  if (pctMatch) {
    downPaymentPct = Number.parseFloat(pctMatch[1] ?? pctMatch[2]);
    textWithoutDp = textWithoutDp.replace(pctMatch[0], ' ');
  }

  // Absolute amount down payment (e.g. "2M down payment", "down payment 2.5 million", "مقدم 2 مليون")
  const amountAfterLabel =
    /(?:down\s*payment|downpayment|\bdp\b|مقدم|دفعة\s*مقدمة|دفعه\s*مقدمه)\s*(?:of\s*|around\s*|up\s*to\s*|حوالي\s*)?(?:egp|aed|جنيه|درهم)?\s*(\d+(?:[.,]\d+)?)\s*(m|mn|mil|million|millions|k|thousand|مليون|ملايين|ألف|الف)?/i;
  const amountBeforeLabel =
    /(\d+(?:[.,]\d+)?)\s*(m|mn|mil|million|millions|k|thousand|مليون|ملايين|ألف|الف)\s*(?:egp|aed|جنيه|درهم)?\s*(?:down\s*payment|downpayment|\bdown\b|\bdp\b|مقدم)/i;

  const afterMatch = textWithoutDp.match(amountAfterLabel);
  if (afterMatch && !pctMatch) {
    const val = parseNumericWithUnit(afterMatch[1], afterMatch[2]);
    if (val >= 10_000) {
      downPayment = val;
      textWithoutDp = textWithoutDp.replace(afterMatch[0], ' ');
    }
  } else {
    const beforeMatch = textWithoutDp.match(amountBeforeLabel);
    if (beforeMatch && !pctMatch) {
      const val = parseNumericWithUnit(beforeMatch[1], beforeMatch[2]);
      if (val >= 10_000) {
        downPayment = val;
        textWithoutDp = textWithoutDp.replace(beforeMatch[0], ' ');
      }
    }
  }

  return { downPayment, downPaymentPct, textWithoutDp };
}

function detectBudget(
  text: string
): { budgetMin: number | null; budgetMax: number | null } {
  const unitToken = '(m|mn|mil|million|millions|k|thousand|مليون|ملايين|ألف|الف)';

  // Range pattern: "12-16M", "12M to 16M", "from 12 to 15 million", "من 12 إلى 15 مليون", "من 12 ل 15 مليون"
  const rangeRegex = new RegExp(
    `(\\d+(?:\\.\\d+)?)\\s*${unitToken}?\\s*(?:-|–|to|إلى|الى|لـ|ل|و|حتى)\\s*(\\d+(?:\\.\\d+)?)\\s*${unitToken}`,
    'i'
  );
  const rangeMatch = text.match(rangeRegex);
  if (rangeMatch) {
    const unitA = rangeMatch[2] ?? rangeMatch[4];
    const unitB = rangeMatch[4];
    const minVal = parseNumericWithUnit(rangeMatch[1], unitA);
    const maxVal = parseNumericWithUnit(rangeMatch[3], unitB);
    if (minVal >= 100_000 && maxVal >= minVal) {
      return { budgetMin: minVal, budgetMax: maxVal };
    }
  }

  // Comma-formatted range: "12,000,000 - 16,000,000"
  const commaRangeMatch = text.match(
    /(\d{1,3}(?:,\d{3}){2,3})\s*(?:-|–|to|إلى|الى)\s*(\d{1,3}(?:,\d{3}){2,3})/i
  );
  if (commaRangeMatch) {
    const minVal = parseNumericWithUnit(commaRangeMatch[1]);
    const maxVal = parseNumericWithUnit(commaRangeMatch[2]);
    if (minVal >= 100_000 && maxVal >= minVal) {
      return { budgetMin: minVal, budgetMax: maxVal };
    }
  }

  // Single value with unit: "14M", "3.2 million", "15 مليون"
  const singleUnitRegex = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${unitToken}`, 'i');
  const singleMatch = text.match(singleUnitRegex);
  if (singleMatch) {
    const val = parseNumericWithUnit(singleMatch[1], singleMatch[2]);
    if (val >= 100_000) {
      return {
        budgetMin: Math.round(val * 0.85),
        budgetMax: val,
      };
    }
  }

  // Single comma-formatted amount: "14,000,000" or "2,800,000"
  const singleComma = text.match(/\b(\d{1,3}(?:,\d{3}){2,3})\b/);
  if (singleComma) {
    const val = parseNumericWithUnit(singleComma[1]);
    if (val >= 100_000) {
      return {
        budgetMin: Math.round(val * 0.85),
        budgetMax: val,
      };
    }
  }

  return { budgetMin: null, budgetMax: null };
}

function detectTimelineDays(text: string): number | null {
  if (/immediate|urgent|asap|ready\s+to\s+move|فوري|استلام\s*فوري|خلال\s*شهر\b|this\s+month/i.test(text)) {
    return 30;
  }
  const daysMatch = text.match(/(?:within|in|خلال)?\s*(\d{1,3})\s*(?:days?|يوم|أيام|ايام)/i);
  if (daysMatch) {
    return Math.max(7, Math.min(1825, Number.parseInt(daysMatch[1], 10)));
  }
  const weeksMatch = text.match(/(?:within|in|خلال)?\s*(\d{1,2})\s*(?:weeks?|أسابيع|اسابيع|أسبوع|اسبوع)/i);
  if (weeksMatch) {
    return Number.parseInt(weeksMatch[1], 10) * 7;
  }
  if (/شهرين|two\s+months/i.test(text)) {
    return 60;
  }
  const monthsMatch = text.match(
    /(?:within|in|next|خلال)?\s*(\d{1,2})\s*(?:months?|شهور|أشهر|اشهر|شهر)/i
  );
  if (monthsMatch) {
    return Number.parseInt(monthsMatch[1], 10) * 30;
  }
  if (/next\s+quarter|ربع\s*سنة/i.test(text)) {
    return 90;
  }
  if (/half\s+a?\s*year|نصف\s*سنة|نص\s*سنة/i.test(text)) {
    return 180;
  }
  // Only match years if explicitly framed as move/buy/delivery timeline (not installment duration!)
  const timelineYearMatch = text.match(
    /(?:within|timeline|move\s+in|buy\s+within|ready\s+in|خلال)\s*(\d)\s*(?:years?|سنة|سنوات)/i
  );
  if (timelineYearMatch) {
    return Number.parseInt(timelineYearMatch[1], 10) * 365;
  }
  return null;
}

function deterministicParse(rawMessage: string, requestedMarket: Market): ConciergeParseResult {
  const scrubbed = scanAndScrubLeakage(rawMessage).cleanedBody;
  const normalized = normalizeDigitsForCrypto(scrubbed);
  const arabicMode = isPredominantlyArabic(normalized);

  const { district, market } = detectDistrictAndMarket(normalized, requestedMarket);
  const currency = currencyForMarket(market);
  const unitType = detectUnitType(normalized);
  const paymentMode = detectPaymentMode(normalized);
  const { downPayment: rawDp, downPaymentPct, textWithoutDp } =
    detectDownPaymentAndSanitize(normalized);
  const { budgetMin, budgetMax } = detectBudget(textWithoutDp);

  let downPayment = rawDp;
  if (downPayment === null && downPaymentPct !== null && budgetMax !== null) {
    downPayment = Math.round((budgetMax * downPaymentPct) / 100);
  } else if (downPayment === null && paymentMode === 'cash' && budgetMax !== null) {
    downPayment = budgetMax;
  }

  const timelineDays = detectTimelineDays(normalized);

  let clarityScore = 0;
  const missingFields: string[] = [];

  if (district) {
    clarityScore += 25;
  } else {
    missingFields.push('district');
  }

  if (unitType) {
    clarityScore += 20;
  } else {
    missingFields.push('unitType');
  }

  if (budgetMax !== null) {
    clarityScore += 25;
  } else {
    missingFields.push('budget');
  }

  if (paymentMode) {
    clarityScore += 10;
  } else {
    missingFields.push('paymentMode');
  }

  if (downPayment !== null || paymentMode === 'cash') {
    clarityScore += 10;
  } else {
    missingFields.push('downPayment');
  }

  if (timelineDays !== null) {
    clarityScore += 10;
  } else {
    missingFields.push('timelineDays');
  }

  clarityScore = Math.max(10, Math.min(100, clarityScore));

  let suggestedTier: IntentTier = 'explorer';
  const strongDownPayment =
    paymentMode === 'cash' ||
    (downPayment !== null && budgetMax !== null && downPayment >= budgetMax * 0.12);
  if (clarityScore >= 80 && (strongDownPayment || (timelineDays !== null && timelineDays <= 90))) {
    suggestedTier = 'gold';
  } else if (clarityScore >= 55) {
    suggestedTier = 'silver';
  }

  let advice: string;
  if (missingFields.length === 0) {
    advice = arabicMode
      ? `ملخصك واضح بنسبة ${clarityScore}% وجاهز للمطابقة مع نخبة الوسطاء المعتمدين في ${district} بدون كشف رقمك.`
      : `Brief clarity is ${clarityScore}/100. All key institutional parameters are locked — ready to match top vetted ${district} brokers anonymously.`;
  } else {
    const missingStr = missingFields.join(', ');
    advice = arabicMode
      ? `درجة وضوح الطلب ${clarityScore}%. أضف الحقول التالية (${missingStr}) لرفع دقة العروض وفتح مطابقة فئة ${suggestedTier.toUpperCase()}.`
      : `Clarity score is ${clarityScore}/100. Adding ${missingStr} will sharpen broker proposals and unlock ${suggestedTier.toUpperCase()} tier matching.`;
  }

  const parsedBrief: ParsedBriefDraft = {
    market,
    district,
    unitType,
    budgetMin,
    budgetMax,
    currency,
    paymentMode,
    downPayment,
    timelineDays,
    notes: scrubbed,
  };

  return {
    parsedBrief,
    clarityScore,
    missingFields,
    advice,
    suggestedTier,
    engine: 'deterministic',
  };
}

export async function parseConciergeMessage(
  message: string,
  market: Market
): Promise<ConciergeParseResult> {
  const baseline = deterministicParse(message, market);

  // Optional external LLM refinement ONLY if LLM_API_KEY is explicitly configured
  // Zero PII: message is already scrubbed by Anti-Leakage Guardian before leaving the process
  const llmApiKey = process.env.LLM_API_KEY?.trim();
  if (!llmApiKey) {
    return baseline;
  }

  try {
    const apiUrl =
      process.env.LLM_API_URL?.trim() || 'https://api.openai.com/v1/chat/completions';
    const model = process.env.LLM_MODEL?.trim() || 'gpt-4o-mini';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);

    const resp = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${llmApiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Extract structured real estate demand brief JSON with keys: district, unitType, budgetMin, budgetMax, paymentMode (cash|installments|mortgage), downPayment, timelineDays, advice. Return null for unknown fields.',
          },
          {
            role: 'user',
            content: `Market: ${market}. Buyer brief (PII-scrubbed): ${baseline.parsedBrief.notes}`,
          },
        ],
      }),
    });
    clearTimeout(timer);

    if (!resp.ok) return baseline;
    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) return baseline;

    const llmJson = JSON.parse(content) as Partial<ParsedBriefDraft> & { advice?: string };
    const merged: ParsedBriefDraft = {
      ...baseline.parsedBrief,
      district: llmJson.district ?? baseline.parsedBrief.district,
      unitType: llmJson.unitType ?? baseline.parsedBrief.unitType,
      budgetMin:
        typeof llmJson.budgetMin === 'number' && llmJson.budgetMin > 0
          ? llmJson.budgetMin
          : baseline.parsedBrief.budgetMin,
      budgetMax:
        typeof llmJson.budgetMax === 'number' && llmJson.budgetMax > 0
          ? llmJson.budgetMax
          : baseline.parsedBrief.budgetMax,
      paymentMode:
        llmJson.paymentMode === 'cash' ||
        llmJson.paymentMode === 'installments' ||
        llmJson.paymentMode === 'mortgage'
          ? llmJson.paymentMode
          : baseline.parsedBrief.paymentMode,
      downPayment:
        typeof llmJson.downPayment === 'number' && llmJson.downPayment >= 0
          ? llmJson.downPayment
          : baseline.parsedBrief.downPayment,
      timelineDays:
        typeof llmJson.timelineDays === 'number' && llmJson.timelineDays > 0
          ? Math.round(llmJson.timelineDays)
          : baseline.parsedBrief.timelineDays,
    };

    const missingFields: string[] = [];
    let clarityScore = 0;
    if (merged.district) clarityScore += 25;
    else missingFields.push('district');
    if (merged.unitType) clarityScore += 20;
    else missingFields.push('unitType');
    if (merged.budgetMax !== null) clarityScore += 25;
    else missingFields.push('budget');
    if (merged.paymentMode) clarityScore += 10;
    else missingFields.push('paymentMode');
    if (merged.downPayment !== null || merged.paymentMode === 'cash') clarityScore += 10;
    else missingFields.push('downPayment');
    if (merged.timelineDays !== null) clarityScore += 10;
    else missingFields.push('timelineDays');

    return {
      parsedBrief: merged,
      clarityScore: Math.max(10, Math.min(100, clarityScore)),
      missingFields,
      advice: typeof llmJson.advice === 'string' && llmJson.advice.trim() ? llmJson.advice : baseline.advice,
      suggestedTier: clarityScore >= 80 ? 'gold' : clarityScore >= 55 ? 'silver' : 'explorer',
      engine: 'llm_hybrid',
    };
  } catch {
    return baseline;
  }
}
