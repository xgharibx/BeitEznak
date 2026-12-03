import type { AntiLeakageResult } from '../types.js';

export const VEIL_REDACTION_TOKEN = '[REDACTED BY VEIL SHIELD]';

interface RedactionRule {
  category: string;
  severity: 'medium' | 'high' | 'critical';
  pattern: RegExp;
  label: string;
}

const ARABIC_DIGIT_CHAR = '[٠-٩۰-۹]';
const ANY_DIGIT_CHAR = '[0-9٠-٩۰-۹]';
const SEP = '[\\s.\\-_•*()/]*';

const ENGLISH_DIGIT_WORD = '(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)';
const ARABIC_DIGIT_WORD =
  '(?:صفر|زيرو|واحد|اتنين|اثنين|تلاتة|تلاته|ثلاثة|ثلاثه|اربعة|أربعة|اربعه|أربعه|خمسة|خمسه|ستة|سته|سبعة|سبعه|تمانية|تمانيه|ثمانية|ثمانيه|تسعة|تسعه|عشرة|عشره|حداشر|اتناشر|اثناشر|خمستاشر)';

const REDACTION_RULES: RedactionRule[] = [
  // 1. URLs & messaging links (wa.me, t.me, http/https, www, domain links)
  {
    category: 'external_link',
    severity: 'high',
    label: 'External URL / direct messaging link',
    pattern:
      /(?:https?:\/\/[^\s]+|www\.[^\s]+|\b(?:wa\.me|t\.me|api\.whatsapp\.com|bit\.ly)\/[^\s]*|\b(?:wa\.me|t\.me)\b)/gi,
  },
  // 2. Email addresses
  {
    category: 'email',
    severity: 'high',
    label: 'Email address',
    pattern: /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g,
  },
  // 3. Domain mentions (.com, .net, .org, .io, .ae, .eg)
  {
    category: 'domain',
    severity: 'medium',
    label: 'Direct website domain',
    pattern: /\b[a-zA-Z0-9-]{2,}\.(?:com|net|org|io|me|ae|eg|co)\b/gi,
  },
  // 4. Social media handles (@username)
  {
    category: 'social_handle',
    severity: 'high',
    label: 'Social media handle',
    pattern: /(?<=^|[\s(,])@[a-zA-Z0-9._]{3,32}\b/g,
  },
  // 5. Arabic-Indic / Persian phone numbers (Egypt 01X, UAE 05X, +20, +971, or 8+ Arabic digits)
  {
    category: 'arabic_phone_digits',
    severity: 'critical',
    label: 'Arabic-Indic phone number',
    pattern: new RegExp(
      `(?:\\+?${SEP}(?:[٢۲][٠۰]|[٩۹][٧۷][١۱]|[٩۹][٦۶][٦۶])|00(?:[٢۲][٠۰]|[٩۹][٧۷][١۱]))?${SEP}[٠۰]?[١۱][٠۰١۱٢۲٥۵](?:${SEP}${ARABIC_DIGIT_CHAR}){8}|` +
        `(?:\\+?${SEP}[٩۹][٧۷][١۱])?${SEP}[٠۰][٥۵](?:${SEP}${ARABIC_DIGIT_CHAR}){8}|` +
        `(?:\\+)?${ARABIC_DIGIT_CHAR}(?:${SEP}${ARABIC_DIGIT_CHAR}){7,14}`,
      'g'
    ),
  },
  // 6. Standard & obfuscated Egyptian / UAE / Saudi / International phone numbers
  {
    category: 'phone_number',
    severity: 'critical',
    label: 'Phone number / obfuscated digits',
    pattern: new RegExp(
      `(?:\\+|00)(?:20|971|966|44|1|[1-9]\\d{0,2})${SEP}(?:${ANY_DIGIT_CHAR}${SEP}){7,12}${ANY_DIGIT_CHAR}|` +
        `(?<![0-9,])0${SEP}1${SEP}[0125](?:${SEP}[0-9]){8}(?![0-9])|` +
        `(?<![0-9,])0${SEP}5${SEP}[024568](?:${SEP}[0-9]){7}(?![0-9])|` +
        `(?<![0-9,])(?:[0-9][\\s.\\-_•*]){7,14}[0-9](?![0-9])`,
      'g'
    ),
  },
  // 7. Continuous 8+ digit runs (excluding formatted comma prices and explicit currency prices ending in 00000)
  {
    category: 'raw_digit_run',
    severity: 'high',
    label: 'Unformatted 8+ digit contact sequence',
    pattern: /(?<![0-9,])(?:0[0-9]{7,14}|(?!\d+00000\b)[1-9][0-9]{7,14})(?![0-9,]|\s*(?:EGP|AED|USD|SAR|sqm|m2|جنيه|درهم))/gi,
  },
  // 8. Spelled-out English digits (e.g. "zero one zero one two" or "zero one" + digits)
  {
    category: 'spelled_digits_en',
    severity: 'critical',
    label: 'Spelled-out English phone digits',
    pattern: new RegExp(
      `\\b(?:(?:zero|oh)[\\s,-]+one(?:[\\s,-]+(?:${ENGLISH_DIGIT_WORD}|\\d)){1,10}|(?:${ENGLISH_DIGIT_WORD}[\\s,-]+){3,12}${ENGLISH_DIGIT_WORD})\\b`,
      'gi'
    ),
  },
  // 9. Spelled-out Arabic digits (including Egyptian "زيرو عشرة / زيرو حداشر / صفر واحد")
  {
    category: 'spelled_digits_ar',
    severity: 'critical',
    label: 'Spelled-out Arabic phone digits',
    pattern: new RegExp(
      `(?:(?:صفر|زيرو)[\\s,-]+(?:واحد|عشرة|عشره|حداشر|اتناشر|اثناشر|خمستاشر|خمسة|خمسه)(?:[\\s,-]+(?:${ARABIC_DIGIT_WORD}|${ANY_DIGIT_CHAR}+)){0,10}|(?:${ARABIC_DIGIT_WORD}[\\s,-]+){2,12}${ARABIC_DIGIT_WORD})`,
      'g'
    ),
  },
  // 10. WhatsApp / Telegram / Instagram / off-platform messaging solicitation (English & Arabic)
  {
    category: 'off_platform_channel',
    severity: 'high',
    label: 'Off-platform messaging / WhatsApp solicitation',
    pattern:
      /(?:\b(?:whats\s*app|whatsapp|wapp|telegram|instagram|insta|snapchat|messenger|facebook|viber|imo|signal)\b|(?:ال)?واتس\s*اب|(?:ال)?واتساب|(?:ال)?واتس|تيليجرام|تليجرام|تلجرام|انستجرام|انستا|فيسبوك|ماسنجر|\b(?:call\s+me\s+directly|my\s+(?:personal|direct|private)\s+number|text\s+me\s+off[\s-]?platform|off[\s-]?platform)\b|كلمني\s+على\s+رقمي|ابعتلي\s+رقمك|رقمي\s+الشخصي|برا\s+المنصة|خارج\s+المنصة)/gi,
  },
];

const SEVERITY_RANK: Record<'none' | 'medium' | 'high' | 'critical', number> = {
  none: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

export function scanAndScrubLeakage(input: string): AntiLeakageResult {
  if (!input || input.trim().length === 0) {
    return {
      cleanedBody: input,
      redacted: false,
      reason: null,
      severity: 'none',
      matchedCategories: [],
    };
  }

  let cleaned = input;
  const matchedCategories = new Set<string>();
  const matchedLabels = new Set<string>();
  let maxSeverity: 'none' | 'medium' | 'high' | 'critical' = 'none';

  for (const rule of REDACTION_RULES) {
    // Reset lastIndex for stateful /g regexes
    rule.pattern.lastIndex = 0;
    if (rule.pattern.test(cleaned)) {
      rule.pattern.lastIndex = 0;
      cleaned = cleaned.replace(rule.pattern, VEIL_REDACTION_TOKEN);
      matchedCategories.add(rule.category);
      matchedLabels.add(rule.label);
      if (SEVERITY_RANK[rule.severity] > SEVERITY_RANK[maxSeverity]) {
        maxSeverity = rule.severity;
      }
    }
  }

  // Collapse adjacent duplicate redaction tokens cleanly
  cleaned = cleaned.replace(
    /(?:\[REDACTED BY VEIL SHIELD\]\s*){2,}/g,
    `${VEIL_REDACTION_TOKEN} `
  ).trim();

  if (matchedCategories.size === 0) {
    return {
      cleanedBody: input,
      redacted: false,
      reason: null,
      severity: 'none',
      matchedCategories: [],
    };
  }

  return {
    cleanedBody: cleaned,
    redacted: true,
    reason: `Blocked pre-reveal contact leakage: ${Array.from(matchedLabels).join('; ')}`,
    severity: maxSeverity,
    matchedCategories: Array.from(matchedCategories),
  };
}
