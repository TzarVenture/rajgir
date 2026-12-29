import Link from "next/link";
import { loadVendorPortal } from "@/lib/vendorPortal";
import { EVENT, formatDate } from "@/lib/event";
import { defaultMoveInLabel, vendorCategoryLabel } from "@/lib/vendors";
import { DashboardHeading, DetailList, SectionCard } from "@/components/dashboard/DashboardParts";
import { Badge, Notice, buttonClasses } from "@/components/ui";

export const metadata = {
  title: "My Stall & Move-in | Rajgir Marathon 2027",
};

/** The vendor's booked stall: what the organisers set (number, zone, move-in, notes) — read-only, admin-controlled. */
export default async function VendorStallPage() {
  const { dashboard, stalls } = await loadVendorPortal({ stalls: true });
  const p = dashboard.profile;
  const stall = stalls?.allocatedStall ?? null;
  const status = String(p.status ?? "pending");

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone={stall ? "success" : "warning"}>{stall ? "Stall booked" : "No stall yet"}</Badge>}
        title="My Stall & Move-in"
        subtitle="Your stall number, zone and setup schedule, as set by the expo team."
        actions={
          <Link href="/dashboard/vendor/profile" className={buttonClasses({ variant: "secondary", size: "md" })}>
            Update Power Needs
          </Link>
        }
      />

      {!stall ? (
        <Notice tone="info" title="You have no stall yet">
          {status === "approved" ? (
            <>
              Book one from the released stalls.{" "}
              <Link href="/dashboard/vendor/stalls" className="font-semibold underline">
                Book a Stall
              </Link>
            </>
          ) : status === "pending" ? (
            "Stall booking opens once your application is approved."
          ) : (
            "Contact the expo desk for help."
          )}
        </Notice>
      ) : (
        <>
          <SectionCard title={`Stall ${stall.stallNumber}`} description={stall.expoZone}>
            <DetailList
              rows={[
                { label: "Business", value: String(p.businessName ?? "—") },
                { label: "Stall Number", value: stall.stallNumber },
                { label: "Expo Zone", value: stall.expoZone },
                { label: "Stall Size", value: stall.stallSize },
                { label: "Category", value: vendorCategoryLabel(String(p.stallCategory ?? ""), p.categoryOther as string | null) },
                { label: "Booked On", value: stall.allocatedAt ? formatDate(stall.allocatedAt) : "—" },
              ]}
            />
          </SectionCard>

          <SectionCard title="Move-in & expo days" description="Provisional until the organisers publish the exhibitor handbook.">
            <DetailList
              rows={[
                { label: "Move-in Slot", value: stall.moveInSlot || String(p.moveInSlot || defaultMoveInLabel()) },
                { label: "Expo Venue", value: EVENT.expo.venue },
                ...(stall.mapsLink || (stall.latitude != null && stall.longitude != null)
                  ? [
                      {
                        label: "GPS Location",
                        value: (
                          <a
                            href={
                              stall.latitude != null && stall.longitude != null
                                ? `https://www.google.com/maps/search/?api=1&query=${stall.latitude},${stall.longitude}`
                                : stall.mapsLink!
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-brand-red underline"
                          >
                            Open in Google Maps →
                          </a>
                        ),
                      },
                    ]
                  : []),
                ...EVENT.expo.days.map((d, i) => ({ label: `Expo Day ${i + 1}`, value: `${formatDate(`${d.date}T00:00:00+05:30`)} • ${d.hours}` })),
                { label: "Power Required", value: p.electricPowerRequired ? "Yes — 220V supply" : "No" },
                ...(p.adminNotes ? [{ label: "Coordinator Notes", value: String(p.adminNotes) }] : []),
                ...(stall.notes ? [{ label: "Stall Includes", value: stall.notes }] : []),
              ]}
            />
          </SectionCard>
        </>
      )}
    </div>
  );
}
