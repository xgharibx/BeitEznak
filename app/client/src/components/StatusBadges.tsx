import { AlertTriangle, Award, Flame, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import type { BrokerTier, IntentTier, MaskedSession } from '../types';

export function IntentTierBadge({ tier }: { tier: IntentTier }) {
  if (tier === 'gold') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B68938]/12 px-2.5 py-1 text-xs font-semibold text-[#8A631D] ring-1 ring-inset ring-[#B68938]/25">
        <Sparkles className="h-3 w-3 text-[#B68938]" />
        Gold Priority
      </span>
    );
  }
  if (tier === 'silver') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0E8A5F]/10 px-2.5 py-1 text-xs font-semibold text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/20">
        <ShieldCheck className="h-3 w-3 text-[#0E8A5F]" />
        Silver Verified
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#141517]/[0.06] px-2.5 py-1 text-xs font-medium text-[#575B63] ring-1 ring-inset ring-black/[0.06]">
      Explorer
    </span>
  );
}

export function BrokerTierBadge({ tier }: { tier: BrokerTier }) {
  if (tier === 'elite') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#141517] px-2.5 py-1 text-xs font-semibold text-[#F6E3B4]">
        <Award className="h-3 w-3 text-[#DFBA69]" />
        Top 5% Elite
      </span>
    );
  }
  if (tier === 'pro') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0E8A5F]/10 px-2.5 py-1 text-xs font-semibold text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/20">
        Pro Advisor
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-[#141517]/[0.06] px-2.5 py-1 text-xs font-medium text-[#575B63]">
      Verified
    </span>
  );
}

export function SessionStatusBadge({ status }: { status: MaskedSession['status'] }) {
  if (status === 'burned') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D92D20]/10 px-2.5 py-1 text-xs font-semibold text-[#B42318] ring-1 ring-inset ring-[#D92D20]/20">
        <Flame className="h-3 w-3 text-[#D92D20]" />
        Bridge Severed
      </span>
    );
  }
  if (status === 'revealed') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B68938]/12 px-2.5 py-1 text-xs font-semibold text-[#8A631D] ring-1 ring-inset ring-[#B68938]/25">
        <Lock className="h-3 w-3 text-[#B68938]" />
        Deal Protected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0E8A5F]/10 px-2.5 py-1 text-xs font-semibold text-[#0B6E4B] ring-1 ring-inset ring-[#0E8A5F]/20">
      <span className="h-1.5 w-1.5 rounded-full bg-[#0E8A5F]" />
      Shielded Live
    </span>
  );
}

export function BaitFlagBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D92D20]/10 px-2.5 py-1 text-xs font-semibold text-[#B42318] ring-1 ring-inset ring-[#D92D20]/25">
      <AlertTriangle className="h-3 w-3 text-[#D92D20]" />
      Suspicious Bait Price
    </span>
  );
}
