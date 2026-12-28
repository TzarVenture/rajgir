import { loadVendorPortal } from "@/lib/vendorPortal";
import { DashboardHeading, SectionCard } from "@/components/dashboard/DashboardParts";
import { VendorThread } from "@/components/vendorOps/VendorThread";
import { Badge, Notice } from "@/components/ui";

export const metadata = {
  title: "Messages | Rajgir Marathon 2027",
};

/** The vendor's conversation with the expo desk, including a record of every review and stall change. */
export default async function VendorMessagesPage() {
  const { messages } = await loadVendorPortal({ messages: true });

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone="brand">Messages</Badge>}
        title="Messages"
        subtitle="Write to the expo desk about your products, stall, payment or move-in. Every decision about your stall is recorded here too."
      />
      {messages ? (
        <SectionCard title="Expo desk">
          <VendorThread messages={messages} viewer="vendor" />
        </SectionCard>
      ) : (
        <Notice tone="error" title="Could not load your messages">
          We could not reach the server. Please refresh in a moment.
        </Notice>
      )}
    </div>
  );
}
