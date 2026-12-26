import Link from "next/link";
import { loadVendorPortal } from "@/lib/vendorPortal";
import { formatDateTime } from "@/lib/event";
import { STALL_ORDER_STATUS_LABEL } from "@/lib/vendors";
import { DashboardHeading, DetailList, SectionCard } from "@/components/dashboard/DashboardParts";
import { Badge, Notice, buttonClasses } from "@/components/ui";
import type { BadgeTone } from "@/components/ui";

export const metadata = {
  title: "Payments & Receipts | Rajgir Marathon 2027",
};

const TONE: Record<string, BadgeTone> = { PAID: "success", REFUND_DUE: "warning", REFUNDED: "info" };

/** Every stall payment of this vendor with its receipt details and refund state (refunds are recorded by admins). */
export default async function VendorPaymentsPage() {
  const { orders } = await loadVendorPortal({ orders: true });

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">Billing</Badge>}
        title="Payments & Receipts"
        subtitle="Stall fees include 18% GST. Keep the payment ID for any query with the expo desk."
        actions={
          <Link href="/dashboard/vendor/support" className={buttonClasses({ variant: "secondary", size: "md" })}>
            Payment query
          </Link>
        }
      />

      {orders === null ? (
        <Notice tone="error" title="Could not load payments">
          We could not reach the server. Please refresh in a moment.
        </Notice>
      ) : orders.length === 0 ? (
        <Notice tone="info" title="No payments yet">
          Your stall payment will appear here after you book a stall.
        </Notice>
      ) : (
        orders.map((o) => (
          <SectionCard
            key={o.id}
            title={`Stall ${o.stallNumber ?? "—"}${o.expoZone ? ` • ${o.expoZone}` : ""}`}
            description={`Receipt ${o.receipt}`}
            tag={<Badge tone={TONE[o.status] ?? "neutral"}>{STALL_ORDER_STATUS_LABEL[o.status] ?? o.status}</Badge>}
          >
            {o.status === "REFUND_DUE" ? (
              <Notice tone="warning" title="This payment will be refunded" className="mb-3">
                {o.failureReason ?? "The stall could not be confirmed."} The organisers refund it in full to the original payment method.
              </Notice>
            ) : null}
            <DetailList
              rows={[
                { label: "Amount Paid", value: `₹${o.amount.toLocaleString("en-IN")}` },
                ...(o.powerFee ? [{ label: "of which power point", value: `₹${o.powerFee.toLocaleString("en-IN")}` }] : []),
                { label: "of which GST (18%)", value: `₹${o.gstAmount.toLocaleString("en-IN")}` },
                { label: "Taxable Value", value: `₹${(o.amount - o.gstAmount).toLocaleString("en-IN")}` },
                { label: "Paid On", value: o.paidAt ? formatDateTime(o.paidAt) : "—" },
                { label: "Payment ID", value: o.providerPaymentId ?? "—" },
                { label: "Method", value: o.method ?? "Razorpay" },
                ...(o.status === "REFUNDED"
                  ? [
                      { label: "Refunded On", value: o.refundedAt ? formatDateTime(o.refundedAt) : "—" },
                      { label: "Refund Reference", value: o.refundReference ?? "—" },
                    ]
                  : []),
              ]}
            />
          </SectionCard>
        ))
      )}
    </div>
  );
}
