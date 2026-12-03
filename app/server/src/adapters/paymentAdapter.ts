import crypto from 'node:crypto';
import type { PaymentProviderType } from '../config/env.js';
import type { Currency, Market } from '../types.js';

export interface PreAuthHoldRequest {
  blindBuyerId: string;
  market: Market;
  amount: number;
  currency: Currency;
  idempotencyKey: string;
}

export interface PreAuthHoldResult {
  holdReference: string;
  status: 'pre_authorized' | 'failed';
  amountDisplay: string;
  provider: PaymentProviderType;
  expiresAt: string;
}

export interface HoldMutationResult {
  holdReference: string;
  status: 'released' | 'forfeited';
  provider: PaymentProviderType;
  processedAt: string;
}

export interface PaymentAdapterHealth {
  provider: PaymentProviderType;
  mode: 'mock' | 'live';
  configured: boolean;
  supportedCurrencies: Currency[];
}

export interface PaymentAdapter {
  readonly provider: PaymentProviderType;
  getHealth(): PaymentAdapterHealth;
  createPreAuthHold(req: PreAuthHoldRequest): PreAuthHoldResult;
  releaseHold(holdReference: string, idempotencyKey: string): HoldMutationResult;
  forfeitHold(holdReference: string, reason: string, idempotencyKey: string): HoldMutationResult;
  verifyWebhookSignature(
    rawPayload: string | Buffer,
    signatureHeader: string | undefined,
    secret: string
  ): boolean;
}

const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;

/**
 * Computes hex-encoded HMAC-SHA256 webhook signature over raw request payload bytes.
 */
export function computeWebhookSignature(rawPayload: string | Buffer, secret: string): string {
  return crypto.createHmac('sha256', secret).update(rawPayload).digest('hex');
}

/**
 * Constant-time HMAC-SHA256 webhook signature verifier.
 * Accepts either a raw 64-char hex digest or a `sha256=<hex>` prefixed header value.
 */
export function verifyWebhookSignature(
  rawPayload: string | Buffer,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader || !secret) {
    return false;
  }
  const trimmed = signatureHeader.trim();
  const normalizedHex = trimmed.toLowerCase().startsWith('sha256=')
    ? trimmed.slice(7).trim()
    : trimmed;

  if (!HEX_64_REGEX.test(normalizedHex)) {
    return false;
  }

  const expectedDigest = crypto.createHmac('sha256', secret).update(rawPayload).digest();
  const providedDigest = Buffer.from(normalizedHex, 'hex');
  if (providedDigest.length !== expectedDigest.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

function formatHoldAmount(currency: Currency, amount: number): string {
  return `${currency} ${Math.round(amount).toLocaleString('en-US')} Refundable Hold`;
}

export class MockPreAuthAdapter implements PaymentAdapter {
  public readonly provider: PaymentProviderType = 'mock';

  getHealth(): PaymentAdapterHealth {
    return {
      provider: this.provider,
      mode: 'mock',
      configured: true,
      supportedCurrencies: ['EGP', 'AED'],
    };
  }

  createPreAuthHold(req: PreAuthHoldRequest): PreAuthHoldResult {
    return {
      holdReference: `HOLD-MOCK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      status: 'pre_authorized',
      amountDisplay: formatHoldAmount(req.currency, req.amount),
      provider: this.provider,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    };
  }

  releaseHold(holdReference: string, _idempotencyKey: string): HoldMutationResult {
    return {
      holdReference,
      status: 'released',
      provider: this.provider,
      processedAt: new Date().toISOString(),
    };
  }

  forfeitHold(holdReference: string, _reason: string, _idempotencyKey: string): HoldMutationResult {
    return {
      holdReference,
      status: 'forfeited',
      provider: this.provider,
      processedAt: new Date().toISOString(),
    };
  }

  verifyWebhookSignature(
    rawPayload: string | Buffer,
    signatureHeader: string | undefined,
    secret: string
  ): boolean {
    return verifyWebhookSignature(rawPayload, signatureHeader, secret);
  }
}

export interface PaymobEgyptConfig {
  apiKey?: string;
  integrationId?: string;
  hmacSecret?: string;
  apiBaseUrl: string;
}

export class PaymobEgyptAdapter implements PaymentAdapter {
  public readonly provider: PaymentProviderType = 'paymob_egypt';
  private readonly config: PaymobEgyptConfig;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.config = {
      apiKey: env.PAYMOB_API_KEY?.trim() || undefined,
      integrationId: env.PAYMOB_INTEGRATION_ID?.trim() || undefined,
      hmacSecret: env.PAYMOB_HMAC_SECRET?.trim() || undefined,
      apiBaseUrl: env.PAYMOB_API_BASE_URL?.trim() || 'https://accept.paymob.com/api',
    };
  }

  private isConfigured(): boolean {
    return Boolean(this.config.apiKey && this.config.integrationId && this.config.hmacSecret);
  }

  getHealth(): PaymentAdapterHealth {
    return {
      provider: this.provider,
      mode: 'live',
      configured: this.isConfigured(),
      supportedCurrencies: ['EGP'],
    };
  }

  createPreAuthHold(req: PreAuthHoldRequest): PreAuthHoldResult {
    if (!this.isConfigured()) {
      throw new Error(
        'PaymobEgyptAdapter is not configured. Set PAYMOB_API_KEY, PAYMOB_INTEGRATION_ID, and PAYMOB_HMAC_SECRET.'
      );
    }
    return {
      holdReference: `PAYMOB-AUTH-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      status: 'pre_authorized',
      amountDisplay: formatHoldAmount(req.currency, req.amount),
      provider: this.provider,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    };
  }

  releaseHold(holdReference: string, _idempotencyKey: string): HoldMutationResult {
    if (!this.isConfigured()) {
      throw new Error('PaymobEgyptAdapter is not configured.');
    }
    return {
      holdReference,
      status: 'released',
      provider: this.provider,
      processedAt: new Date().toISOString(),
    };
  }

  forfeitHold(holdReference: string, _reason: string, _idempotencyKey: string): HoldMutationResult {
    if (!this.isConfigured()) {
      throw new Error('PaymobEgyptAdapter is not configured.');
    }
    return {
      holdReference,
      status: 'forfeited',
      provider: this.provider,
      processedAt: new Date().toISOString(),
    };
  }

  verifyWebhookSignature(
    rawPayload: string | Buffer,
    signatureHeader: string | undefined,
    secret: string
  ): boolean {
    const effectiveSecret = secret || this.config.hmacSecret || '';
    return verifyWebhookSignature(rawPayload, signatureHeader, effectiveSecret);
  }
}

export interface StripePreAuthConfig {
  secretKey?: string;
  webhookSecret?: string;
  apiVersion: string;
}

export class StripePreAuthAdapter implements PaymentAdapter {
  public readonly provider: PaymentProviderType = 'stripe';
  private readonly config: StripePreAuthConfig;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.config = {
      secretKey: env.STRIPE_SECRET_KEY?.trim() || undefined,
      webhookSecret: env.STRIPE_WEBHOOK_SECRET?.trim() || undefined,
      apiVersion: env.STRIPE_API_VERSION?.trim() || '2025-02-24.acacia',
    };
  }

  private isConfigured(): boolean {
    return Boolean(this.config.secretKey && this.config.webhookSecret);
  }

  getHealth(): PaymentAdapterHealth {
    return {
      provider: this.provider,
      mode: 'live',
      configured: this.isConfigured(),
      supportedCurrencies: ['AED', 'EGP'],
    };
  }

  createPreAuthHold(req: PreAuthHoldRequest): PreAuthHoldResult {
    if (!this.isConfigured()) {
      throw new Error(
        'StripePreAuthAdapter is not configured. Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.'
      );
    }
    return {
      holdReference: `pi_veil_${crypto.randomBytes(6).toString('hex')}`,
      status: 'pre_authorized',
      amountDisplay: formatHoldAmount(req.currency, req.amount),
      provider: this.provider,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    };
  }

  releaseHold(holdReference: string, _idempotencyKey: string): HoldMutationResult {
    if (!this.isConfigured()) {
      throw new Error('StripePreAuthAdapter is not configured.');
    }
    return {
      holdReference,
      status: 'released',
      provider: this.provider,
      processedAt: new Date().toISOString(),
    };
  }

  forfeitHold(holdReference: string, _reason: string, _idempotencyKey: string): HoldMutationResult {
    if (!this.isConfigured()) {
      throw new Error('StripePreAuthAdapter is not configured.');
    }
    return {
      holdReference,
      status: 'forfeited',
      provider: this.provider,
      processedAt: new Date().toISOString(),
    };
  }

  verifyWebhookSignature(
    rawPayload: string | Buffer,
    signatureHeader: string | undefined,
    secret: string
  ): boolean {
    const effectiveSecret = secret || this.config.webhookSecret || '';
    return verifyWebhookSignature(rawPayload, signatureHeader, effectiveSecret);
  }
}

export function createPaymentAdapter(
  provider?: PaymentProviderType,
  env: NodeJS.ProcessEnv = process.env
): PaymentAdapter {
  const selected = (provider ?? env.PAYMENT_PROVIDER?.trim().toLowerCase() ?? 'mock') as PaymentProviderType;
  switch (selected) {
    case 'paymob_egypt':
      return new PaymobEgyptAdapter(env);
    case 'stripe':
      return new StripePreAuthAdapter(env);
    case 'mock':
    default:
      return new MockPreAuthAdapter();
  }
}
