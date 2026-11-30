"use client";

import React from "react";
import { useHeaderUser } from "@/components/layout/HeaderAuth";
import MemberHeader from "./MemberHeader";
import PublicHeader from "./PublicHeader";

interface SiteHeaderProps {
  /** If a preview top banner is rendered above the header, pass hasPreviewBanner=true */
  hasPreviewBanner?: boolean;
}

/**
 * The header of every real-site page. Visitors who are not signed in see the public header (utility bar, search,
 * Log in / Sign up, mega menu). As soon as someone is signed in they see the member header instead
 * (logo, Chat / Community / Training / Races / Results, profile menu). The footer is the same for both.
 */
export default function SiteHeader({ hasPreviewBanner = false }: SiteHeaderProps) {
  const user = useHeaderUser();
  return user ? <MemberHeader user={user} hasPreviewBanner={hasPreviewBanner} /> : <PublicHeader hasPreviewBanner={hasPreviewBanner} />;
}
