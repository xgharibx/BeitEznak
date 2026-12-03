import type { BrokerTier, IntentTier, MaskedSession } from '../types';
import { Shield, ShieldAlert, ShieldCheck, Flame, Lock, Award } from 'lucide-react';

export function IntentTierBadge({ tier }: { tier: IntentTier }) {
  if (tier === 'gold') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[#4D3D20] bg-[#261F12] px-2 py-0.5 text-xs font-medium text-[#E5C687]">
        <Award className="h-3.5 w-3.5 text-[#D4AF6A]" />
        Gold BPI
      </span>
    );
  }
  if (tier === 'silver') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[#2B4358] bg-[#13202D] px-2 py-0.5 text-xs font-medium text-[#A8CBE8]">
        <ShieldCheck className="h-3.5 w-3.5 text-[#67A5DA]" />
        Silver BPI
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-[#2A3340] bg-[#161C24] px-2 py-0.5 text-xs font-medium text-[#9CA6B4]">
      <Shield className="h-3.5 w-3.5 text-[#7A8696]" />
      Explorer
    </span>
  );
}

export function BrokerTierBadge({ tier }: { tier: BrokerTier }) {
  if (tier === 'elite') {
    return (
      <span className="inline-flex items-center rounded border border-[#4D3D20] bg-[#261F12] px-2 py-0.5 text-xs font-medium text-[#E5C687]">
        Elite
      </span>
    );
  }
  if (tier === 'pro') {
    return (
      <span className="inline-flex items-center rounded border border-[#1B4A3B] bg-[#0D261F] px-2 py-0.5 text-xs font-medium text-[#53D8A8]">
        Pro
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded border border-[#2A3340] bg-[#161C24] px-2 py-0.5 text-xs font-medium text-[#9CA6B4]">
      Standard
    </span>
  );
}

export function SessionStatusBadge({ status }: { status: MaskedSession['status'] }) {
  if (status === 'burned') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[#5C1F25] bg-[#2B1215] px-2 py-0.5 text-xs font-medium text-[#F58A8E]">
        <Flame className="h-3.5 w-3.5 text-[#E5484D]" />
        Bridge Burned
      </span>
    );
  }
  if (status === 'revealed') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[#4D3D20] bg-[#261F12] px-2 py-0.5 text-xs font-medium text-[#E5C687]">
        <Lock className="h-3.5 w-3.5 text-[#D4AF6A]" />
        Deal Locked
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-[#1B4A3B] bg-[#0D261F] px-2 py-0.5 text-xs font-medium text-[#53D8A8]">
      <ShieldCheck className="h-3.5 w-3.5 text-[#18A874]" />
      Shield Active
    </span>
  );
}

export function BaitFlagBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-[#5C1F25] bg-[#2B1215] px-2 py-0.5 text-xs font-medium text-[#F58A8E]">
      <ShieldAlert className="h-3.5 w-3.5 text-[#E5484D]" />
      Bait-Price Warning
    </span>
  );
}
