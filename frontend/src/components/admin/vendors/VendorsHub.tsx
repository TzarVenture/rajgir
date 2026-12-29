"use client";

import { useState } from "react";
import { LuBoxes, LuCreditCard, LuHand, LuScale, LuStore } from "react-icons/lu";
import type { AdminSectionData } from "@/lib/admin/sectionData";
import {
  ExpoStallsSection,
  StallPaymentsSection,
  VendorApplicationsSection,
} from "@/components/admin/sections/vendors";
import { AdminStallInterests, AdminVendorAppeals } from "@/components/admin/vendors/AdminStallInterests";

type VendorTab = "applications" | "interests" | "appeals" | "stalls" | "payments";

/** Unified Admin Vendor route (/admin/vendors): Applications, Stall Interests, Extra-Stall Appeals, Expo Stalls, and Payments. */
export function VendorsHub({
  vendors,
  stalls,
  stallOrders,
  stallInterests = [],
  vendorAppeals = [],
}: {
  vendors: AdminSectionData["applications"]["vendors"];
  stalls: AdminSectionData["stalls"];
  stallOrders: AdminSectionData["stallOrders"];
  stallInterests?: AdminSectionData["stallInterests"];
  vendorAppeals?: AdminSectionData["vendorAppeals"];
}) {
  const [tab, setTab] = useState<VendorTab>("applications");

  const pendingInterests = stallInterests.filter((i) => i.status === "PENDING").length;
  const pendingAppeals = vendorAppeals.filter((a) => a.status === "PENDING").length;

  const tabs: Array<{ key: VendorTab; label: string; count: number; icon: typeof LuStore }> = [
    { key: "applications", label: "Applications & Compliance", count: vendors.length, icon: LuStore },
    { key: "interests", label: "Stall Interests", count: pendingInterests, icon: LuHand },
    { key: "appeals", label: "Extra-Stall Appeals", count: pendingAppeals, icon: LuScale },
    { key: "stalls", label: "Expo Stalls", count: stalls.length, icon: LuBoxes },
    { key: "payments", label: "Payments & Refunds", count: stallOrders.length, icon: LuCreditCard },
  ];

  return (
    <div className="space-y-4">
      <nav aria-label="Vendor management sections" className="flex flex-wrap items-center gap-1 border-b border-charcoal-200">
        {tabs.map((t) => {
          const active = tab === t.key;
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => setTab(t.key)}
              className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold transition ${
                active
                  ? "border-brand-red text-brand-red-dark"
                  : "border-transparent text-charcoal-600 hover:border-charcoal-300 hover:text-charcoal-900"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden />
              <span>{t.label}</span>
              <span className={`rounded-full px-1.5 text-[11px] font-bold leading-5 tabular-nums ${active ? "bg-brand-red-light text-brand-red-dark" : "bg-charcoal-100 text-charcoal-600"}`}>
                {t.count}
              </span>
            </button>
          );
        })}
      </nav>

      {tab === "applications" ? <VendorApplicationsSection vendors={vendors} stalls={stalls} /> : null}
      {tab === "interests" ? <AdminStallInterests interests={stallInterests} stalls={stalls} /> : null}
      {tab === "appeals" ? <AdminVendorAppeals appeals={vendorAppeals} /> : null}
      {tab === "stalls" ? <ExpoStallsSection stalls={stalls} /> : null}
      {tab === "payments" ? <StallPaymentsSection orders={stallOrders} /> : null}
    </div>
  );
}
