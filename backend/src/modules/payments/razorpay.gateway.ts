import { BadGatewayException, Injectable, Logger, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { GatewayOrder, PaymentGateway } from './payment.gateway';

const ORDERS_URL = 'https://api.razorpay.com/v1/orders';

/** Constant-time comparison of two hex/text signatures of any length. */
function safeEqual(expected: string, given: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

/**
 * Razorpay over its REST API (no SDK: one POST and two HMAC checks). Keys come from the environment at
 * call time: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET (orders + Checkout signature) and RAZORPAY_WEBHOOK_SECRET.
 */
@Injectable()
export class RazorpayGateway extends PaymentGateway implements OnModuleInit {
  private readonly logger = new Logger(RazorpayGateway.name);

  onModuleInit() {
    if (!this.isConfigured()) {
      this.logger.warn('Razorpay is not configured (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET): payment endpoints answer 503.');
    } else if (process.env.NODE_ENV === 'production' && this.keyId().startsWith('rzp_test_')) {
      this.logger.warn('Razorpay TEST keys are active in production. Switch to live keys before taking real payments.');
    }
    if (this.isConfigured() && !process.env.RAZORPAY_WEBHOOK_SECRET) {
      this.logger.warn('RAZORPAY_WEBHOOK_SECRET is not set: webhooks are rejected, payments confirm only through the browser verify call.');
    }
  }

  keyId(): string {
    return process.env.RAZORPAY_KEY_ID ?? '';
  }

  private keySecret(): string {
    return process.env.RAZORPAY_KEY_SECRET ?? '';
  }

  isConfigured(): boolean {
    return Boolean(this.keyId() && this.keySecret());
  }

  async createOrder(input: { amountPaise: number; receipt: string; notes?: Record<string, string> }): Promise<GatewayOrder> {
    if (!this.isConfigured()) throw new ServiceUnavailableException('Payments are not configured.');

    let res: Response;
    try {
      res = await fetch(ORDERS_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Basic ${Buffer.from(`${this.keyId()}:${this.keySecret()}`).toString('base64')}`,
        },
        body: JSON.stringify({ amount: input.amountPaise, currency: 'INR', receipt: input.receipt, notes: input.notes ?? {} }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      this.logger.error(`Razorpay order request failed: ${(error as Error).message}`);
      throw new BadGatewayException('The payment service could not be reached. Please try again.');
    }

    const body = (await res.json().catch(() => null)) as { id?: string; amount?: number; currency?: string; receipt?: string; error?: { description?: string } } | null;
    if (!res.ok || !body?.id) {
      // The description is Razorpay's own message (no secrets); keep the user-facing text generic.
      this.logger.error(`Razorpay order rejected (${res.status}): ${body?.error?.description ?? 'no description'}`);
      throw new BadGatewayException('The payment service rejected the request. Please try again.');
    }
    return { id: body.id, amountPaise: body.amount ?? input.amountPaise, currency: body.currency ?? 'INR', receipt: body.receipt ?? input.receipt };
  }

  verifyPaymentSignature(orderId: string, paymentId: string, signature: string): boolean {
    const secret = this.keySecret();
    if (!secret || !orderId || !paymentId || !signature) return false;
    const expected = createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
    return safeEqual(expected, signature);
  }

  verifyWebhookSignature(rawBody: Buffer | string, signature: string | undefined): boolean {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET ?? '';
    if (!secret || !signature) return false;
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    return safeEqual(expected, signature);
  }
}
