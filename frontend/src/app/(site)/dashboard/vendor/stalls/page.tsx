import Link from "next/link";
import { loadVendorPortal } from "@/lib/vendorPortal";
import { vendorCategoryLabel } from "@/lib/vendors";
import { DashboardHeading, SectionCard } from "@/components/dashboard/DashboardParts";
import { VendorStallMarketplace } from "@/components/dashboard/vendor/VendorStallMarketplace";
import { Badge, Notice, buttonClasses } from "@/components/ui";

export const metadata = {
  title: "Book a Stall | Rajgir Marathon 2027",
};

/** Released stalls the vendor can buy online (Razorpay). Stalls in another vendor's checkout are hidden. */
export default async function VendorStallsPage() {
  const { dashboard, stalls } = await loadVendorPortal({ stalls: true });
  const p = dashboard.profile;

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">Stall Booking</Badge>}
        title="Book a Stall"
        subtitle="Pick a released stall and pay online once your product list is approved. The stall is held for you while you pay."
        actions={
          <Link href="/dashboard/vendor/stall" className={buttonClasses({ variant: "secondary", size: "md" })}>
            My Stall
          </Link>
        }
      />

      {stalls ? (
        <SectionCard
          title="Released expo stalls"
          description={`Your category: ${vendorCategoryLabel(String(p.stallCategory ?? ""), p.categoryOther as string | null)} • requested size: ${String(p.stallSize ?? "—")}`}
        >
          <VendorStallMarketplace data={stalls} />
        </SectionCard>
      ) : (
        <Notice tone="error" title="Could not load stalls">
          We could not reach the server. Please refresh in a moment.
        </Notice>
      )}
    </div>
  );
}
