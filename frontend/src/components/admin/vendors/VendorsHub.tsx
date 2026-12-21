"use client";

import { useState } from "react";
import type { AdminSectionData } from "@/lib/admin/sectionData";
import { ChoiceChip } from "@/components/ui";
import {
  ExpoStallsSection,
  StallPaymentsSection,
  VendorApplicationsSection,
} from "@/components/admin/sections/vendors";

type VendorTab = "applications" | "stalls" | "payments";

/** Unified Admin Vendor route (/admin/vendors): Approvals/FSSAI, Expo Stalls & Stall Payments/Refunds. */
export function VendorsHub({
  vendors,
  stalls,
  stallOrders,
}: {
  vendors: AdminSectionData["applications"]["vendors"];
  stalls: AdminSectionData["stalls"];
  stallOrders: AdminSectionData["stallOrders"];
}) {
  const [tab, setTab] = useState<VendorTab>("applications");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Vendor management sections">
        <ChoiceChip selected={tab === "applications"} onClick={() => setTab("applications")}>
          Vendor Applications &amp; Compliance ({vendors.length})
        </ChoiceChip>
        <ChoiceChip selected={tab === "stalls"} onClick={() => setTab("stalls")}>
          Expo Stalls Inventory ({stalls.length})
        </ChoiceChip>
        <ChoiceChip selected={tab === "payments"} onClick={() => setTab("payments")}>
          Stall Payments &amp; Refunds ({stallOrders.length})
        </ChoiceChip>
      </div>

      {tab === "applications" ? <VendorApplicationsSection vendors={vendors} stalls={stalls} /> : null}
      {tab === "stalls" ? <ExpoStallsSection stalls={stalls} /> : null}
      {tab === "payments" ? <StallPaymentsSection orders={stallOrders} /> : null}
    </div>
  );
}
