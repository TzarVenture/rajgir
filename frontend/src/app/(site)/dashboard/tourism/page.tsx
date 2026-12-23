import Link from "next/link";
import { LuBanknote, LuCalendarCheck, LuCreditCard, LuHotel, LuInbox, LuMapPin, LuPackage, LuRefreshCw, LuTrendingUp } from "react-icons/lu";
import { requirePartnerDashboard } from "@/lib/groupPartnerData";
import { DashboardHeading, DetailList, SectionCard } from "@/components/dashboard/DashboardParts";
import { MiniBarChart, MiniDonutChart, QuickActionsCard } from "@/components/dashboard/overview/OverviewWidgets";
import { Badge, Notice, StatCard } from "@/components/ui";
import type { BadgeTone } from "@/components/ui/Badge";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { computeTourismStats, groupByMonth, groupByPackage } from "@/lib/tourismAnalytics";
import { formatInr } from "@/lib/tourismPackages";

export const metadata = {
  title: "Hotel & Tourism Partner Dashboard | Rajgir Marathon 2027",
};

const PARTNER_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  approved: { label: "Approved", tone: "success" },
  pending: { label: "Awaiting approval", tone: "warning" },
  rejected: { label: "Not approved", tone: "error" },
};

/** Tourism Partner Overview: all package, booking, and revenue analytics live here. */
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
  const stats = computeTourismStats(bookings ?? []);
  const byPackage = groupByPackage(bookings ?? []).slice(0, 6);
  const byMonth = groupByMonth(bookings ?? [], "revenue");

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
      {stats.requested ? (
        <Notice tone="info" title={`${stats.requested} booking request${stats.requested === 1 ? "" : "s"} waiting for your reply`}>
          Requests expire if not answered within 48 hours.{" "}
          <Link href="/dashboard/tourism/bookings" className="font-semibold underline">
            Review them now
          </Link>
          .
        </Notice>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Live packages" value={packages ? String(live) : "—"} hint={inReview ? `${inReview} in review` : "Shown on the Tourism page"} icon={LuPackage} />
        <StatCard label="Requests waiting" value={bookings ? String(stats.requested) : "—"} hint="Reply within 48 hours" icon={LuInbox} />
        <StatCard label="Confirmed & checked in" value={bookings ? String(stats.confirmed + stats.checkedIn) : "—"} hint={`${stats.checkedIn} checked in`} icon={LuCalendarCheck} />
        <StatCard label="Conversion rate" value={bookings ? `${stats.conversionRatePct}%` : "—"} hint={`${formatInr(stats.pendingPipelineInr)} open pipeline`} icon={LuTrendingUp} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Gross collected" value={bookings ? formatInr(stats.grossCollectedInr) : "—"} hint={`${stats.paidCount} paid booking${stats.paidCount === 1 ? "" : "s"}`} icon={LuBanknote} />
        <StatCard label="Net revenue" value={bookings ? formatInr(stats.netRevenueInr) : "—"} hint="After refunds & refunds due" icon={LuTrendingUp} />
        <StatCard
          label="Refunds due / refunded"
          value={bookings ? formatInr(stats.refundsDueInr + stats.refundedInr) : "—"}
          hint={`${stats.refundsDueCount} due · ${stats.refundedCount} refunded`}
          icon={LuRefreshCw}
        />
        <StatCard label="Avg. paid booking" value={bookings ? formatInr(stats.avgPaidBookingInr) : "—"} hint={String(p.location ?? "Rajgir")} icon={LuCreditCard} />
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
            { label: "Confirmed / Checked in", value: stats.confirmed + stats.checkedIn, color: "#137a45" },
            { label: "Needs reply", value: stats.requested, color: "#c78a12" },
            { label: "Awaiting payment", value: stats.awaitingPayment, color: "#1f4fb5" },
            { label: "Cancelled / Declined / Expired", value: stats.cancelled + stats.declined + stats.expired + stats.noShow, color: "#767684" },
          ]}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <MiniBarChart
          title="Revenue by Package"
          emptyText="No paid bookings yet."
          formatValue={formatInr}
          data={byPackage.map((pkg, i) => ({
            label: pkg.label,
            value: pkg.revenueInr,
            hint: `${pkg.paidCount} paid`,
            color: i === 0 ? "#137a45" : i === 1 ? "#1f4fb5" : "#c78a12",
          }))}
        />
        <MiniBarChart
          title="Monthly Revenue Trend"
          emptyText="No monthly revenue data yet."
          formatValue={formatInr}
          data={byMonth.map((m) => ({
            label: m.label,
            value: m.value,
            color: "#1f4fb5",
          }))}
        />
      </div>

      <QuickActionsCard
        actions={[
          { label: "Packages & Listings", description: "Create or update stays, tours & transfers", href: "/dashboard/tourism/packages" },
          { label: "Bookings", description: stats.requested ? `${stats.requested} awaiting reply (48h window)` : "View & manage guest bookings", href: "/dashboard/tourism/bookings" },
          { label: "Payments", description: "Pending, paid, refunded & cancelled records", href: "/dashboard/tourism/payments" },
          { label: "Partner Profile", description: "Update property details & photo", href: "/dashboard/tourism/profile" },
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
          <li>Add a package (room, stay package, transfer or tour) and submit it. The organisers review it before it appears on the Tourism page.</li>
          <li>Runners, volunteers and visitors send a booking request. Nothing is charged yet and the dates are held for 48 hours.</li>
          <li>You accept or decline. Accepted guests get 24 hours to pay online; the booking is confirmed once paid and you see their contact details.</li>
          <li>On the day, mark the guest as checked in (or a no-show). If you must cancel a paid booking, the guest is refunded in full.</li>
        </ol>
        <p className="mt-3 flex items-center gap-2 text-xs text-charcoal-500">
          <LuHotel className="h-4 w-4" aria-hidden /> Your capacity per date is never oversold: requests and accepted bookings hold places until they expire.
        </p>
        <p className="mt-1 flex items-center gap-2 text-xs text-charcoal-500">
          <LuMapPin className="h-4 w-4" aria-hidden /> {String(p.location ?? "Rajgir")}
        </p>
      </SectionCard>
    </div>
  );
}
