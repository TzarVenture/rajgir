import { PortalLinkButton, PortalNotice } from "@/components/portal/primitives";
import { PAY_PAGE } from "@/lib/payments";

/**
 * Shown instead of anything that only exists for a paid registration (bib pass, invoice, QR). It points the runner
 * to the payment page; once the payment is confirmed the real content appears.
 */
export function PaymentPending({ what }: { what: string }) {
  return (
    <div className="pt-stack" style={{ maxWidth: 560 }}>
      <PortalNotice tone="warn" title="Payment pending">
        Your registration is saved, but it is not confirmed until the payment is complete. Your {what} will appear here as soon as the payment goes through.
      </PortalNotice>
      <div>
        <PortalLinkButton href={PAY_PAGE} variant="primary" icon="invoice">
          Complete payment
        </PortalLinkButton>
      </div>
    </div>
  );
}
