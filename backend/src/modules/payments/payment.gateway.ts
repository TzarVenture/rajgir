/** What a gateway order looks like to the rest of the app. */
export interface GatewayOrder {
  id: string;
  amountPaise: number;
  currency: string;
  receipt: string;
}

/**
 * The payment gateway behind one small interface, so the service and the tests do not depend on a
 * specific provider (and tests never touch the network). Used as the Nest injection token.
 */
export abstract class PaymentGateway {
  /** True when the API keys are present; payment endpoints answer 503 otherwise. */
  abstract isConfigured(): boolean;
  /** The public key id the browser needs to open Checkout (safe to expose; never the secret). */
  abstract keyId(): string;
  abstract createOrder(input: { amountPaise: number; receipt: string; notes?: Record<string, string> }): Promise<GatewayOrder>;
  /** Checks the signature the browser got back from Checkout. */
  abstract verifyPaymentSignature(orderId: string, paymentId: string, signature: string): boolean;
  /** Checks a webhook's signature against the exact raw request body. */
  abstract verifyWebhookSignature(rawBody: Buffer | string, signature: string | undefined): boolean;
}
