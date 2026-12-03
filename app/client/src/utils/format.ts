import type { Currency, Market } from '../types';

export function getCurrencyForMarket(market: Market): Currency {
  if (market === 'dubai') return 'AED';
  if (market === 'riyadh') return 'SAR';
  return 'EGP';
}

export function formatMoney(amount: number | undefined | null, currency: Currency = 'EGP'): string {
  if (amount === undefined || amount === null || Number.isNaN(amount)) {
    return `${currency} —`;
  }
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) {
    const millions = amount / 1_000_000;
    const formatted = millions % 1 === 0 ? millions.toFixed(0) : millions.toFixed(2).replace(/0$/, '');
    return `${currency} ${formatted}M`;
  }
  if (abs >= 1_000) {
    return `${currency} ${Math.round(amount).toLocaleString('en-US')}`;
  }
  return `${currency} ${amount.toLocaleString('en-US')}`;
}

export function formatExactMoney(amount: number | undefined | null, currency: Currency = 'EGP'): string {
  if (amount === undefined || amount === null || Number.isNaN(amount)) {
    return `${currency} —`;
  }
  return `${currency} ${Math.round(amount).toLocaleString('en-US')}`;
}

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatRelativeTtl(iso: string | null | undefined): string {
  if (!iso) return '—';
  const diffMs = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(diffMs)) return iso;
  if (diffMs <= 0) return 'Expired';
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(hours / 24);
  if (days >= 1) return `${days}d ${hours % 24}h left`;
  const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  return `${hours}h ${mins}m left`;
}

export function formatTierLabel(tier: string): string {
  if (!tier) return '—';
  return tier.charAt(0).toUpperCase() + tier.slice(1);
}

export function formatPaymentMode(mode: string): string {
  switch (mode) {
    case 'cash':
      return 'Cash';
    case 'installments':
      return 'Developer Installments';
    case 'mortgage':
      return 'Mortgage';
    default:
      return mode;
  }
}

export function containsArabic(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}
