import { loadVendorPortal } from "@/lib/vendorPortal";
import { DashboardHeading, SectionCard } from "@/components/dashboard/DashboardParts";
import { VendorProductsManager } from "@/components/vendorOps/VendorProductsManager";
import { Badge, Notice } from "@/components/ui";

export const metadata = {
  title: "My Products | Rajgir Marathon 2027",
};

/** What the vendor will sell. The organisers approve the list before the vendor can pay for a stall. */
export default async function VendorProductsPage() {
  const { products, stalls } = await loadVendorPortal({ products: true, stalls: true });

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">Products</Badge>}
        title="My Products"
        subtitle="List everything you will sell at your stall. The organisers review the list before you pay for a stall."
      />
      {products ? (
        <SectionCard title="Product list" description="Each item is approved or not by the organisers. You are notified of every decision.">
          <VendorProductsManager data={products} stalls={stalls?.availableStalls ?? []} electricPowerRequired={Boolean(stalls?.vendor?.electricPowerRequired)} />
        </SectionCard>
      ) : (
        <Notice tone="error" title="Could not load your products">
          We could not reach the server. Please refresh in a moment.
        </Notice>
      )}
    </div>
  );
}
