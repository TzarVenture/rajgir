import type { Metadata } from "next";
import Link from "next/link";
import { LuTicket } from "react-icons/lu";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import { Breadcrumb, Notice, PageHero } from "@/components/ui";
import { TourismBrowser } from "@/components/tourism/TourismBrowser";
import { api } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Tourism | Rajgir Marathon",
  description: "Plan your Rajgir Marathon trip: book stays, packages, transfers and tours from local partners.",
};

export default async function TourismPage() {
  const [res, meta, user] = await Promise.all([api.tourism.packages(), api.tourism.meta(), getCurrentUser()]);
  const packages = res.success && res.data ? res.data : [];
  const startLine = meta.success && meta.data ? meta.data.startLine : null;

  return (
    <div className="flex min-h-screen w-full flex-col bg-white font-manrope text-charcoal-900">
      <SiteHeader />
      <main className="flex-1 bg-surface-soft">
        <div className="mx-auto w-full max-w-[1040px] px-4 pb-16 pt-6 sm:px-6 lg:px-8">
          <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Tourism" }]} />
          <PageHero
            title="Tourism"
            subtitle="Book stays, packages, transfers and tours from approved local partners."
          />

          {user ? (
            <div className="mt-6 flex flex-wrap gap-2 text-sm font-semibold">
              <Link href="/trips" className="inline-flex items-center gap-1.5 rounded-full bg-charcoal-900 px-3 py-1.5 text-white hover:bg-brand-red">
                <LuTicket className="h-4 w-4" aria-hidden /> My trips
              </Link>
            </div>
          ) : null}

          {!res.success ? (
            <Notice tone="warning" title="Bookable stays could not be loaded" className="mt-6">
              Please refresh the page in a moment.
            </Notice>
          ) : null}

          {/* Older links (menus, journeys) point at #hotels, #packages and #transport; all now live in this section. */}
          <span id="hotels" className="block scroll-mt-24" aria-hidden />
          <span id="packages" className="block scroll-mt-24" aria-hidden />
          <span id="transport" className="block scroll-mt-24" aria-hidden />
          <div id="stays" className="mt-8 scroll-mt-24">
            <TourismBrowser packages={packages} startLine={startLine} />
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
