"use client";

import React from "react";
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
import { QuickBand } from "@/components/home/QuickBand";
import { WhyRajgir } from "@/components/home/WhyRajgir";
import type { RaceCategoryView } from "@/lib/raceCategory";

/**
 * Real-site homepage (client part). app/(site)/page.tsx loads the race categories on the server and
 * passes them in; every section that shows races uses that list (from the race_categories table).
 * The page only composes sections; each lives in components/home/.
 * Motion (CSS keyframes, scroll reveal, count-up, countdown, route map) is documented in
 * (site)/site-theme.css and respects prefers-reduced-motion.
 */
export function HomePage({ categories, categoriesAvailable }: { categories: RaceCategoryView[]; categoriesAvailable: boolean }) {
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

        <QuickBand categories={categories} />
        <RaceCategories categories={categories} available={categoriesAvailable} />
        <RolesHub categories={categories} />
        <HowItWorks />
        <PlatformFeatures />
        <CourseMap categories={categories} />
        <WhyRajgir />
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
