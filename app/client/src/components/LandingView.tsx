import { motion } from 'framer-motion';
import {
  ArrowRight,
  BadgeCheck,
  Briefcase,
  Lock,
  PhoneOff,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import type { Market } from '../types';
import { PublicTrustWorkspace } from './PublicTrustWorkspace';
import type { AuthSheetTab } from './ios/AuthSheet';

interface LandingViewProps {
  market: Market;
  refreshSignal: number;
  onSelectMarket: (market: Market) => void;
  onOpenAuth: (tab: AuthSheetTab) => void;
}

const EASE_IOS = [0.22, 1, 0.36, 1] as const;

const PILLARS = [
  {
    icon: Lock,
    title: 'Your Phone Never Leaves the Vault',
    description:
      'Your real mobile number is sealed with AES-256-GCM inside an isolated Privacy Vault. The brokerage database holds zero personal identity.',
  },
  {
    icon: PhoneOff,
    title: 'Disposable Local Switchboard',
    description:
      'Speak with vetted advisors through ephemeral Cairo (+20 2), Dubai (+971 4), and Riyadh (+966 11) proxy lines — with Quiet Hours and <200ms Burn the Bridge.',
  },
  {
    icon: BadgeCheck,
    title: 'Licensed Advisors Compete on Merit',
    description:
      'Only GOEIC, DLD RERA, and REGA FAL credentialed advisors compete for your brief, automatically audited by AI for bait pricing and contact poaching.',
  },
];

export function LandingView({
  market,
  refreshSignal,
  onSelectMarket,
  onOpenAuth,
}: LandingViewProps) {
  return (
    <div className="space-y-10 pb-8 sm:space-y-14">
      {/* FULL-BLEED LUXURY ARCHITECTURAL HERO */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.48, ease: EASE_IOS }}
        className="relative flex min-h-[470px] flex-col justify-between overflow-hidden rounded-[32px] shadow-ios-lg ring-1 ring-black/[0.06] sm:min-h-[540px]"
      >
        <img
          src="/images/sanctuary-hero.jpg"
          alt="Sunlit architectural stone sanctuary representing BeitEznak real estate privacy"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#141517]/72 via-[#141517]/26 to-[#141517]/18"
        />

        {/* Top Floating Verification Pill */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 p-5 sm:p-8">
          <div className="ios-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#141517]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#0E8A5F]" />
            <span>Zero-Phone-Exposure Real Estate • Cairo, Dubai &amp; Riyadh</span>
          </div>
          <span
            dir="rtl"
            className="ios-glass font-arabic rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#141517]"
          >
            بحثك عن بيتك… بيت إذنك فقط
          </span>
        </div>

        {/* Bottom Liquid-Glass Editorial Card */}
        <div className="relative z-10 m-4 rounded-[26px] p-6 ios-glass sm:m-7 sm:p-8 lg:p-10">
          <div className="max-w-2xl">
            <h1 className="font-editorial text-3xl font-medium leading-[1.08] tracking-tight text-[#141517] sm:text-5xl">
              Your home search, strictly with your permission.
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#464A52] sm:text-base">
              Enter with <strong>zero phone number</strong> via a cryptographic Ghost Pass—or seal
              your mobile inside our AES-256-GCM Vault. Compare AI-audited offers &amp; blind
              mortgage quotes across Cairo, Dubai, and Riyadh in complete silence.
            </p>

            {/* Primary Dual Role Gates */}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => onOpenAuth('buyer')}
                className="inline-flex items-center gap-2.5 rounded-full bg-[#141517] px-6 py-3.5 text-sm font-semibold text-white shadow-ios-md transition-all hover:bg-[#23252A]"
              >
                <Shield className="h-4 w-4 text-[#34D399]" />
                <span>Enter Without Sharing Your Phone</span>
                <ArrowRight className="h-4 w-4" />
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => onOpenAuth('broker')}
                className="inline-flex items-center gap-2 rounded-full bg-white/90 px-6 py-3.5 text-sm font-semibold text-[#141517] shadow-ios-sm ring-1 ring-inset ring-black/[0.08] transition-all hover:bg-white"
              >
                <Briefcase className="h-4 w-4 text-[#B68938]" />
                <span>Licensed Advisor Portal</span>
              </motion.button>
            </div>
          </div>
        </div>
      </motion.section>

      {/* THREE CALM PRIVACY PILLARS */}
      <section aria-label="How BeitEznak protects buyers and advisors" className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {PILLARS.map((pillar, idx) => {
          const Icon = pillar.icon;
          return (
            <motion.article
              key={pillar.title}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: 0.08 * idx, ease: EASE_IOS }}
              className="ios-card rounded-[26px] p-6 sm:p-7"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#141517] text-white shadow-ios-sm">
                <Icon className="h-5 w-5 text-[#34D399]" />
              </div>
              <h2 className="mt-5 font-editorial text-xl font-medium leading-snug text-[#141517]">
                {pillar.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#686C74]">{pillar.description}</p>
            </motion.article>
          );
        })}
      </section>

      {/* CAIRO, DUBAI & RIYADH ARCHITECTURAL BEACHHEAD CARDS */}
      <section aria-label="Active luxury property markets" className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {(
          [
            {
              key: 'cairo' as const,
              badge: 'Cairo Beachhead',
              title: 'New Cairo & Zayed',
              subtitle: 'GOEIC-licensed advisors • EGP installment & bait audits',
              image: '/images/cairo-villa.jpg',
              alt: 'Warm travertine luxury villa in New Cairo at golden hour',
            },
            {
              key: 'dubai' as const,
              badge: 'Dubai Beachhead',
              title: 'Dubai Hills & Marina',
              subtitle: 'DLD RERA-verified brokers • AED yield & service checks',
              image: '/images/dubai-penthouse.jpg',
              alt: 'Sunlit Dubai luxury penthouse terrace overlooking green hills',
            },
            {
              key: 'riyadh' as const,
              badge: 'Riyadh KSA · SAR',
              title: 'Hittin & Diriyah',
              subtitle: 'REGA FAL-licensed advisors • SAR Sharia mortgage & ROSHN oracle',
              image: '/images/sanctuary-hero.jpg',
              alt: 'Warm Salmani architectural limestone villa courtyard in Riyadh',
            },
          ] as const
        ).map((city) => {
          const active = market === city.key;
          return (
            <div
              key={city.key}
              className={`group relative flex min-h-[260px] flex-col justify-end overflow-hidden rounded-[28px] p-6 shadow-ios-md transition-all ${
                active ? 'ring-2 ring-[#0E8A5F]/50' : 'ring-1 ring-black/[0.06]'
              }`}
            >
              <img
                src={city.image}
                alt={city.alt}
                className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-700 group-hover:scale-[1.03]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#141517]/78 via-[#141517]/24 to-transparent"
              />
              <div className="relative z-10 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <span className="inline-flex rounded-full bg-white/88 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#141517]">
                    {city.badge}
                  </span>
                  <h3 className="mt-2 font-editorial text-2xl font-medium text-white">
                    {city.title}
                  </h3>
                  <p className="mt-1 text-xs text-white/85">{city.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectMarket(city.key);
                    onOpenAuth('buyer');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#141517] shadow-ios-sm transition-transform hover:scale-[1.02] active:scale-[0.98]"
                >
                  <span>Start Private Brief</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {/* EMBEDDED LIVE PUBLIC TRUST LEDGER */}
      <section aria-label="Public transparency ledger">
        <PublicTrustWorkspace market={market} refreshSignal={refreshSignal} embedded />
      </section>

      {/* DISCREET INSTITUTIONAL & GOVERNANCE PORTALS STRIP */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] bg-white/70 px-6 py-4 text-xs text-[#686C74] ring-1 ring-inset ring-black/[0.06]">
        <div className="flex items-center gap-2.5">
          <Lock className="h-4 w-4 text-[#0E8A5F]" />
          <span>
            Strict Role-Based Access Control active — buyers, advisors, developers, and vault
            officers operate in isolated workspaces.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenAuth('developer')}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F2ED] px-3.5 py-1.5 font-semibold text-[#141517] ring-1 ring-inset ring-black/[0.07] transition-colors hover:bg-white"
          >
            Developer Intelligence Portal
          </button>
          <button
            type="button"
            onClick={() => onOpenAuth('ops')}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F2ED] px-3.5 py-1.5 font-semibold text-[#141517] ring-1 ring-inset ring-black/[0.07] transition-colors hover:bg-white"
          >
            <Lock className="h-3 w-3 text-[#686C74]" />
            Compliance &amp; Vault Portal
          </button>
        </div>
      </section>
    </div>
  );
}
