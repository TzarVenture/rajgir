import React from "react";
import { LuCircleCheck, LuMegaphone } from "react-icons/lu";
import { Badge } from "@/components/ui";

interface InfluencerSubpageHeaderProps {
  title: string;
  description: string;
  creatorName: string;
  stageName: string | null;
  primaryPlatform: string;
  followerCount: string;
  approved: boolean;
  activeHref?: string;
}

export function InfluencerSubpageHeader({
  title,
  description,
  stageName,
  primaryPlatform,
  followerCount,
  approved,
}: InfluencerSubpageHeaderProps) {
  return (
    <div className="space-y-4 rounded-card border border-charcoal-200 bg-white p-5 sm:p-6 shadow-2xs">
      {/* Status Badges */}
      <div className="flex flex-wrap items-center justify-end gap-2 border-b border-charcoal-100 pb-3">
          {approved ? (
            <Badge tone="success">
              <LuCircleCheck className="h-3 w-3" aria-hidden /> Approved Media Partner
            </Badge>
          ) : (
            <Badge tone="warning">Under Review</Badge>
          )}
          <Badge tone="brand">
            <LuMegaphone className="h-3 w-3" aria-hidden />
            {primaryPlatform} • {followerCount}
          </Badge>
      </div>

      {/* Main Title Area */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-barlow text-2xl sm:text-3xl font-bold text-charcoal-900 leading-tight">
            {title}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-charcoal-600">{description}</p>
        </div>
        {stageName ? (
          <div className="flex items-center gap-2 rounded-btn bg-surface-soft px-3 py-1.5 border border-charcoal-200 text-xs font-mono font-bold text-charcoal-700 self-start sm:self-auto shrink-0">
            <span>{stageName}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
