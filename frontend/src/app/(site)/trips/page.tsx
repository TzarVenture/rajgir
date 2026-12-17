import type { Metadata } from "next";
import { LuCompass } from "react-icons/lu";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import { Breadcrumb, EmptyState, LinkButton, Notice, PageHero } from "@/components/ui";
import { TripsList } from "@/components/tourism/TripsList";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "My trips | Rajgir Marathon" };

/** The signed-in person's tourism bookings: pay accepted requests, see confirmations and partner contacts, cancel. */
export default async function TripsPage() {
  await requireUser("/trips");
  const ctx = await authContext();
  const res = ctx ? await api.tourism.myBookings(ctx) : null;
  const bookings = res?.success && res.data ? res.data : [];

  return (
    <div className="flex min-h-screen w-full flex-col bg-white font-manrope text-charcoal-900">
      <SiteHeader />
      <main className="flex-1 bg-surface-soft">
        <div className="mx-auto w-full max-w-[920px] px-4 pb-16 pt-6 sm:px-6 lg:px-8">
          <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Tourism", href: "/tourism" }, { label: "My trips" }]} />
          <PageHero title="My trips" subtitle="Stays, packages, transfers and tours you have requested in Rajgir." />
          <div className="mt-6">
            {!res?.success ? (
              <Notice tone="warning" title="Your bookings could not be loaded">
                {res?.error ?? "Please refresh the page in a moment."}
              </Notice>
            ) : bookings.length === 0 ? (
              <EmptyState
                icon={LuCompass}
                title="No trips yet"
                description="Find verified stays, race-weekend packages, transfers and tours on the Tourism page."
                action={<LinkButton href="/tourism">Explore Rajgir</LinkButton>}
              />
            ) : (
              <TripsList bookings={bookings} />
            )}
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
