import { useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { CheckCircle2, Clock, Lock, RotateCw, ShieldCheck, Sparkles } from 'lucide-react';
import type { BuyerProfile } from '../../types';

interface PrivacyPassCardProps {
  buyer: BuyerProfile;
}

export function PrivacyPassCard({ buyer }: PrivacyPassCardProps) {
  const [flipped, setFlipped] = useState(false);

  const mouseX = useMotionValue(0.5);
  const mouseY = useMotionValue(0.5);

  const rotateX = useSpring(useTransform(mouseY, [0, 1], [7, -7]), {
    stiffness: 260,
    damping: 26,
  });
  const rotateY = useSpring(useTransform(mouseX, [0, 1], [-8, 8]), {
    stiffness: 260,
    damping: 26,
  });

  const sheenX = useTransform(mouseX, [0, 1], ['0%', '100%']);
  const sheenY = useTransform(mouseY, [0, 1], ['0%', '100%']);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set((e.clientX - rect.left) / rect.width);
    mouseY.set((e.clientY - rect.top) / rect.height);
  };

  const handleMouseLeave = () => {
    mouseX.set(0.5);
    mouseY.set(0.5);
  };

  const isGold = buyer.intentTier === 'gold';
  const isSilver = buyer.intentTier === 'silver';

  const cardSurface = isGold
    ? 'bg-gradient-to-br from-[#191B1F] via-[#131518] to-[#231D13] text-[#F9F6F0] ring-1 ring-inset ring-[#DFBA69]/35'
    : isSilver
      ? 'bg-gradient-to-br from-[#2B313B] via-[#1F242C] to-[#152822] text-[#F7F9FA] ring-1 ring-inset ring-white/15'
      : 'bg-gradient-to-br from-[#FFFFFF] via-[#FBF9F5] to-[#EFECE4] text-[#141517] ring-1 ring-inset ring-black/8';

  const mutedInk = isGold
    ? 'text-[#B8B1A3]'
    : isSilver
      ? 'text-[#B2BDC9]'
      : 'text-[#676B73]';

  const chipBg = isGold
    ? 'bg-[#DFBA69]/15 text-[#F4D996] ring-1 ring-[#DFBA69]/30'
    : isSilver
      ? 'bg-[#34D399]/15 text-[#A7F3D0] ring-1 ring-[#34D399]/25'
      : 'bg-black/[0.05] text-[#4C5058] ring-1 ring-black/[0.06]';

  return (
    <div
      className="perspective-1200 w-full select-none"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <motion.div
        style={{ rotateX, rotateY }}
        whileTap={{ scale: 0.99 }}
        onClick={() => setFlipped((f) => !f)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setFlipped((f) => !f);
          }
        }}
        aria-label="Flip BeitEznak Privacy Pass"
        className="relative h-[228px] w-full cursor-pointer preserve-3d transition-transform duration-700 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]"
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={{ duration: 0.62, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* FRONT FACE — Apple Wallet Luxury Material */}
        <div
          className={`absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[26px] p-6 shadow-ios-lg backface-hidden ${cardSurface}`}
        >
          {/* Specular pointer sheen */}
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-24 opacity-30"
            style={{
              background: isGold
                ? 'radial-gradient(circle at 50% 50%, rgba(223,186,105,0.42), transparent 55%)'
                : isSilver
                  ? 'radial-gradient(circle at 50% 50%, rgba(167,243,208,0.32), transparent 55%)'
                  : 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.9), transparent 55%)',
              left: sheenX,
              top: sheenY,
              transform: 'translate(-50%, -50%)',
            }}
          />

          <div className="relative z-10 flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-editorial text-lg font-medium tracking-tight">BeitEznak</span>
                <span
                  dir="rtl"
                  className={`font-arabic text-xs font-medium ${isGold ? 'text-[#DFBA69]' : isSilver ? 'text-[#6EE7B7]' : 'text-[#0E8A5F]'}`}
                >
                  بيت إذنك
                </span>
              </div>
              <p className={`mt-0.5 text-xs ${mutedInk}`}>Private Client Identity Pass</p>
            </div>

            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${chipBg}`}>
              {isGold ? <Sparkles className="h-3 w-3" /> : <ShieldCheck className="h-3 w-3" />}
              {isGold ? 'Gold Priority' : isSilver ? 'Silver Verified' : 'Explorer'}
            </span>
          </div>

          <div className="relative z-10 my-auto">
            <div className={`text-xs ${mutedInk}`}>Public Alias Visible to Brokers</div>
            <div className="mt-1 flex items-baseline justify-between gap-3">
              <span className="text-2xl font-semibold tracking-tight tabular-nums">
                {buyer.blindBuyerId}
              </span>
              <div className="text-right">
                <div className="text-lg font-semibold tabular-nums leading-none">
                  {buyer.trustScore}
                  <span className={`text-xs font-normal ${mutedInk}`}>/100</span>
                </div>
                <div className={`mt-0.5 text-[11px] ${mutedInk}`}>Trust Score</div>
              </div>
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-between gap-2 border-t border-current/10 pt-3.5 text-xs">
            <div className="flex items-center gap-1.5 truncate">
              <Lock className={`h-3.5 w-3.5 shrink-0 ${isGold ? 'text-[#DFBA69]' : 'text-[#0E8A5F]'}`} />
              <span className="truncate font-medium">
                {buyer.financialBadge ??
                  (buyer.holdAmountDisplay ? `${buyer.holdAmountDisplay}` : 'Phone number hidden in Vault')}
              </span>
            </div>
            <span className={`inline-flex shrink-0 items-center gap-1 text-[11px] ${mutedInk}`}>
              <RotateCw className="h-3 w-3" />
              Flip
            </span>
          </div>
        </div>

        {/* BACK FACE — Vault Shield & Quiet Hours */}
        <div
          className={`absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[26px] p-6 shadow-ios-lg backface-hidden rotate-y-180 ${cardSurface}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">Privacy Shield Status</span>
            <span className={`inline-flex items-center gap-1 text-[11px] ${mutedInk}`}>
              <RotateCw className="h-3 w-3" />
              Front
            </span>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-current/[0.06] px-3.5 py-2.5">
              <span className={`inline-flex items-center gap-2 ${mutedInk}`}>
                <Lock className="h-3.5 w-3.5 text-[#0E8A5F]" />
                Real Phone Number
              </span>
              <span className="font-semibold">Encrypted in Vault</span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-current/[0.06] px-3.5 py-2.5">
              <span className={`inline-flex items-center gap-2 ${mutedInk}`}>
                <Clock className="h-3.5 w-3.5 text-[#DFBA69]" />
                Quiet Hours Protected
              </span>
              <span className="font-semibold tabular-nums">
                {buyer.quietHours.start} – {buyer.quietHours.end}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-current/[0.06] px-3.5 py-2.5">
              <span className={`inline-flex items-center gap-2 ${mutedInk}`}>
                <CheckCircle2 className="h-3.5 w-3.5 text-[#0E8A5F]" />
                Viewing Show-Up Rate
              </span>
              <span className="font-semibold tabular-nums">{buyer.showUpRate}%</span>
            </div>
          </div>

          <p className={`text-[11px] ${mutedInk}`}>
            Zero brokers ever receive your contact details until you approve Smart Reveal.
          </p>
        </div>
      </motion.div>
    </div>
  );
}
