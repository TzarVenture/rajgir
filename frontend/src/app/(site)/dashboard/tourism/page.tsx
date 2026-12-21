import Link from "next/link";
import { LuCalendarCheck, LuHotel, LuInbox, LuMapPin, LuPackage } from "react-icons/lu";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";
import { DashboardHeading, DetailList, SectionCard } from "@/components/dashboard/DashboardParts";
import { MiniBarChart, MiniDonutChart, QuickActionsCard } from "@/components/dashboard/overview/OverviewWidgets";
import { Badge, Notice, StatCard } from "@/components/ui";
import type { BadgeTone } from "@/components/ui/Badge";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";

export const metadata = {
  title: "Hotel & Tourism Partner Dashboard | Rajgir Marathon 2027",
};

const PARTNER_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  approved: { label: "Approved", tone: "success" },
  pending: { label: "Awaiting approval", tone: "warning" },
  rejected: { label: "Not approved", tone: "error" },
};

export default async function TourismOverviewPage() {
  const data = await requirePartnerDashboard("TOURISM_PARTNER");
  const p = data.profile;
  const status = PARTNER_STATUS[String(p.status ?? "pending").toLowerCase()] ?? { label: String(p.status), tone: "neutral" as BadgeTone };

  const ctx = await authContext();
  const [pkgRes, bookingRes] = ctx ? await Promise.all([api.tourism.partnerPackages(ctx), api.tourism.partnerBookings(ctx)]) : [null, null];
  const packages = pkgRes?.success ? (pkgRes.data?.packages ?? []) : null;
  const bookings = bookingRes?.success ? (bookingRes.data ?? []) : null;
  const live = packages?.filter((x) => x.status === "APPROVED").length ?? 0;
  const inReview = packages?.filter((x) => x.status === "PENDING").length ?? 0;
  const waiting = bookings?.filter((b) => b.status === "REQUESTED").length ?? 0;
  const confirmed = bookings?.filter((b) => b.status === "CONFIRMED").length ?? 0;

  return (
    <div className="space-y-6 lg:space-y-8">
      <DashboardHeading
        eyebrow={
          <>
            <Badge tone="brand">Tourism &amp; Hospitality Partner</Badge>
            <Badge tone={status.tone}>{status.label}</Badge>
          </>
        }
        title={String(p.businessName ?? "Hospitality Partner")}
        subtitle={`Manager: ${data.identity.fullName} • ${data.identity.email}`}
      />

      {status.label !== "Approved" ? (
        <Notice tone="warning" title="Your partner account is awaiting approval">
          You can prepare packages now. They can be submitted for review and shown to guests once the organisers approve your account.
        </Notice>
      ) : null}
      {waiting ? (
        <Notice tone="info" title={`${waiting} booking request${waiting === 1 ? "" : "s"} waiting for your reply`}>
          Requests expire if not answered within 48 hours. <Link href="/dashboard/tourism/bookings" className="font-semibold underline">Review them now</Link>.
        </Notice>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Live packages" value={packages ? String(live) : "—"} hint={inReview ? `${inReview} in review` : "Shown on the Tourism page"} icon={LuPackage} />
        <StatCard label="Requests waiting" value={bookings ? String(waiting) : "—"} hint="Reply within 48 hours" icon={LuInbox} />
        <StatCard label="Confirmed bookings" value={bookings ? String(confirmed) : "—"} hint="Paid and upcoming" icon={LuCalendarCheck} />
        <StatCard label="Location" value={String(p.location ?? "Rajgir")} hint={String(p.distanceFromStartLine || String(p.serviceType ?? ""))} icon={LuMapPin} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <MiniBarChart
          title="Package Status"
          emptyText="No packages added yet."
          data={[
            { label: "Live packages", value: live, color: "#137a45" },
            { label: "In review", value: inReview, color: "#c78a12" },
            { label: "Other / draft", value: Math.max(0, (packages?.length ?? 0) - live - inReview), color: "#767684" },
          ]}
        />
        <MiniDonutChart
          title="Booking Pipeline"
          centerLabel="Bookings"
          emptyText="No booking requests yet."
          data={[
            { label: "Confirmed", value: confirmed, color: "#137a45" },
            { label: "Awaiting reply", value: waiting, color: "#c78a12" },
            { label: "Other", value: Math.max(0, (bookings?.length ?? 0) - confirmed - waiting), color: "#1f4fb5" },
          ]}
        />
      </div>

      <QuickActionsCard
        actions={[
          { label: "Manage Packages", description: "Create or update stays, tours & transfers", href: "/dashboard/tourism/packages" },
          { label: "Booking Requests", description: waiting ? `${waiting} awaiting reply (48h window)` : "View guest reservations", href: "/dashboard/tourism/bookings" },
          { label: "Partner Profile", description: "Update property details & photo", href: "/dashboard/tourism/profile" },
          { label: "Partner Support", description: "Reach the hospitality desk", href: "/dashboard/tourism/support" },
        ]}
      />

      <SectionCard title="Partner Profile">
        <DetailList
          rows={[
            { label: "Business / Property Name", value: String(p.businessName ?? "—") },
            { label: "Service Type", value: String(p.serviceType ?? "—") },
            { label: "Location", value: String(p.location ?? "—") },
            { label: "Distance from Start Line", value: String(p.distanceFromStartLine || "—") },
          ]}
        />
      </SectionCard>

      <SectionCard title="How bookings work" description="Guests request, you accept, they pay, it's confirmed.">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-charcoal-700">
          <li>
            Add a package (room, stay package, transfer or tour) and submit it. The organisers review it before it appears on the Tourism page.
          </li>
          <li>Runners, volunteers and visitors send a booking request. Nothing is charged yet and the dates are held for 48 hours.</li>
          <li>You accept or decline. Accepted guests get 24 hours to pay online; the booking is confirmed once paid and you see their contact details.</li>
          <li>On the day, mark the guest as checked in (or a no-show). If you must cancel a paid booking, the guest is refunded in full.</li>
        </ol>
        <p className="mt-3 flex items-center gap-2 text-xs text-charcoal-500">
          <LuHotel className="h-4 w-4" aria-hidden /> Your capacity per date is never oversold: requests and accepted bookings hold places until they expire.
        </p>
      </SectionCard>
    </div>
  );
}
