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

/**
 * Real-site homepage. The page only composes sections; each lives in components/home/.
 * Motion (CSS keyframes, scroll reveal, count-up, countdown, route map) is documented in
 * (site)/site-theme.css and respects prefers-reduced-motion.
 */
export default function RealMarathonHomePage() {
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
        <HeroBento />
        <FactsMarquee />

        <QuickBand />
        <RaceCategories />
        <RolesHub />
        <HowItWorks />
        <PlatformFeatures />
        <CourseMap />
        <WhyRajgir />
        <Amenities />
        <ClubsSpotlight />
        <Partners />
        <Faq />
        <Newsletter />
      </main>

      <SiteFooter />
    </div>
  );
}
