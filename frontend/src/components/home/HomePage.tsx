"use client";

import React from "react";
import Link from "next/link";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import PreviewBanner from "@/components/layout/PreviewBanner";
import { usePreviewMode } from "@/components/layout/PreviewContext";
import { Amenities } from "@/components/home/Amenities";
import { ClubsSpotlight } from "@/components/home/ClubsSpotlight";
import { CourseMap } from "@/components/home/CourseMap";
import { FactsMarquee } from "@/components/home/FactsMarquee";
import { HeroBento } from "@/components/home/HeroBento";
import { Faq } from "@/components/home/Faq";
import { HowItWorks } from "@/components/home/HowItWorks";
import { PlatformFeatures } from "@/components/home/PlatformFeatures";
import { RolesHub } from "@/components/home/RolesHub";
import { Newsletter } from "@/components/home/Newsletter";
import { Partners } from "@/components/home/Partners";
import { RaceCategories } from "@/components/home/RaceCategories";
import { WhyRajgir } from "@/components/home/WhyRajgir";
import { RouteMapSection } from "@/components/raceRoute/RouteMapSection";
import { PackageCard } from "@/components/tourism/PackageCard";
import type { ApiTourismPackage } from "@/lib/api";
import type { RaceCategoryView } from "@/lib/raceCategory";
import type { ApiRaceRoute } from "@/lib/raceRoute";

/**
 * Real-site homepage (client part). app/(site)/page.tsx loads the race categories on the server and
 * passes them in; every section that shows races uses that list (from the race_categories table).
 * The page only composes sections; each lives in components/home/.
 * Motion (CSS keyframes, scroll reveal, count-up, countdown, route map) is documented in
 * (site)/site-theme.css and respects prefers-reduced-motion.
 */
export function HomePage({
  categories,
  categoriesAvailable,
  tourismPackages = [],
  routes = [],
}: {
  categories: RaceCategoryView[];
  categoriesAvailable: boolean;
  tourismPackages?: ApiTourismPackage[];
  /** Course maps of the open races (GET /events/routes); races without one show their fallback image. */
  routes?: ApiRaceRoute[];
}) {
  const isPreview = usePreviewMode();

  return (
    <div className="rd flex min-h-screen flex-col selection:bg-[var(--rd-accent)] selection:text-white">
      {/* Without JavaScript the scroll-reveal start state would hide content, so show everything. */}
      <noscript>
        <style>{`.rj-reveal{opacity:1!important;transform:none!important}.rj-underline{transform:scaleX(1)!important}`}</style>
      </noscript>

      {isPreview && <PreviewBanner />}
      <SiteHeader hasPreviewBanner={isPreview} />

      <main className="flex-1">
        <HeroBento categories={categories} />
        <FactsMarquee />

        <RaceCategories categories={categories} available={categoriesAvailable} routes={routes} />
        <RouteMapSection categories={categories} routes={routes} />
        <RolesHub categories={categories} />
        <HowItWorks />
        <PlatformFeatures />
        <CourseMap categories={categories} />
        <WhyRajgir />
        {tourismPackages.length > 0 ? (
          <section className="mx-auto w-full max-w-[1200px] px-4 py-14 sm:px-6 lg:px-8">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-brand-red">Official Race Hospitality</p>
                <h2 className="mt-1 font-barlow text-3xl font-bold uppercase text-charcoal-900 sm:text-4xl">
                  Stays &amp; Travel Packages
                </h2>
                <p className="mt-1 text-sm text-charcoal-600">
                  Verified hotels, shuttles, and guided heritage tours near the start line.
                </p>
              </div>
              <Link href="/tourism" className="text-sm font-bold text-brand-red hover:underline">
                View all stays &amp; packages →
              </Link>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {tourismPackages.map((pkg) => (
                <PackageCard key={pkg.id} pkg={pkg} />
              ))}
            </div>
          </section>
        ) : null}
        <Amenities />
        <ClubsSpotlight />
        <Partners />
        <Faq categories={categories} />
        <Newsletter />
      </main>

      <SiteFooter />
    </div>
  );
}
