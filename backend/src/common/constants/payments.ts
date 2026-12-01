/**
 * Registration fees are GST-inclusive. Keep in sync with TAX.gstRatePercent in frontend/src/lib/event.ts.
 */
export const GST_RATE_PERCENT = 18;

/** The GST contained in a GST-inclusive amount (whole rupees, rounded). */
export function gstShareOfInclusive(inclusiveAmount: number): number {
  return Math.round((inclusiveAmount * GST_RATE_PERCENT) / (100 + GST_RATE_PERCENT));
}

/** Registration statuses used for runners. Anything else (including null) is treated as not paid. */
export const PAYMENT_PENDING = 'PENDING';
export const PAYMENT_CONFIRMED = 'CONFIRMED';

export const isPaid = (paymentStatus: string | null | undefined): boolean => paymentStatus === PAYMENT_CONFIRMED;
