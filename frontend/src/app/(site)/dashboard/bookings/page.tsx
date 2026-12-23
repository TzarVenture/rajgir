import type { Metadata } from "next";
import { LuCompass } from "react-icons/lu";
import { DashboardHeading } from "@/components/dashboard/DashboardParts";
import { TripsList } from "@/components/tourism/TripsList";
import { EmptyState, LinkButton, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "My Bookings | Rajgir Marathon 2027",
  description: "All stays, packages, transfers and tours you have booked, cancelled, or had cancelled.",
};

/** Pure bookings page for any signed-in member's tourism bookings. */
export default async function DashboardBookingsPage() {
  await requireUser("/dashboard/bookings");
  const ctx = await authContext();
  const res = ctx ? await api.tourism.myBookings(ctx) : null;
  const bookings = res?.success && res.data ? res.data : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <DashboardHeading
          title="My Bookings"
          subtitle="All packages you have booked, pending requests, completed trips, and cancellations by you, the partner, or admin."
        />
        <LinkButton href="/tourism" variant="secondary" size="sm">
          Browse Tourism
        </LinkButton>
      </div>

      {!res?.success ? (
        <Notice tone="warning" title="Your bookings could not be loaded">
          {res?.error ?? "Please refresh the page in a moment."}
        </Notice>
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={LuCompass}
          title="No bookings yet"
          description="Find verified stays, race-weekend packages, transfers and tours on the Tourism page."
          action={<LinkButton href="/tourism">Explore Tourism</LinkButton>}
        />
      ) : (
        <TripsList bookings={bookings} />
      )}
    </div>
  );
}
