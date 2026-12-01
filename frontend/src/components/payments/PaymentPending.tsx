import { LuCreditCard } from "react-icons/lu";
import { LinkButton, Notice } from "@/components/ui";
import { PAY_PAGE } from "@/lib/payments";

/**
 * Shown instead of anything that only exists for a paid registration (bib pass, invoice, QR). It points the runner
 * to the payment page; once the payment is confirmed the real content appears.
 */
export function PaymentPending({ what }: { what: string }) {
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Notice tone="warning" title="Payment pending">
        Your registration is saved, but it is not confirmed until the payment is complete. Your {what} will appear here as soon as the payment goes through.
      </Notice>
      <LinkButton href={PAY_PAGE} size="lg" icon={LuCreditCard}>
        Complete payment
      </LinkButton>
    </div>
  );
}
