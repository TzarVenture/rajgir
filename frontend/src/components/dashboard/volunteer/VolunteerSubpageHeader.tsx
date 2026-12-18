import React from "react";
import { LuCircleCheck } from "react-icons/lu";
import { Badge, cn } from "@/components/ui";
import { DUTY_LABELS } from "@/lib/volunteerDashboard";

interface VolunteerSubpageHeaderProps {
  title: string;
  description: string;
  role: string;
  station: string | null;
  sector: string | null;
  sectorColor: string;
  duty: string;
  approved: boolean;
  activeHref?: string;
}

export function VolunteerSubpageHeader({
  title,
  description,
  role,
  station,
  sector,
  sectorColor,
  duty,
  approved,
}: VolunteerSubpageHeaderProps) {
  return (
    <div className="space-y-4 rounded-card border border-charcoal-200 bg-white p-5 sm:p-6 shadow-2xs">
      {/* Status & Duty Badges */}
      <div className="flex flex-wrap items-center justify-end gap-2 border-b border-charcoal-100 pb-3">
          {approved ? (
            <Badge tone="success">
              <LuCircleCheck className="h-3 w-3" aria-hidden /> Approved
            </Badge>
          ) : (
            <Badge tone="warning">Under Review</Badge>
          )}
          <Badge tone="brand">{role}</Badge>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
              duty === "ON_DUTY"
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : duty === "ON_BREAK"
                  ? "bg-amber-50 text-amber-700 border border-amber-200"
                  : "bg-charcoal-100 text-charcoal-700 border border-charcoal-200"
            )}
          >
            <span
              className={cn(
                "h-2 w-2 rounded-full",
                duty === "ON_DUTY"
                  ? "bg-emerald-500 animate-pulse"
                  : duty === "ON_BREAK"
                    ? "bg-amber-500"
                    : "bg-charcoal-400"
              )}
            />
            {DUTY_LABELS[duty] ?? duty}
          </span>
      </div>

      {/* Main Title Area */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-barlow text-2xl sm:text-3xl font-bold text-charcoal-900 leading-tight">
            {title}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-charcoal-600">{description}</p>
        </div>
        {station ? (
          <div className="flex items-center gap-2 rounded-btn bg-surface-soft px-3 py-1.5 border border-charcoal-200 text-xs font-medium text-charcoal-700 self-start sm:self-auto shrink-0">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: sectorColor }} />
            <span>Station: <strong>{station}</strong></span>
            {sector ? <span className="text-charcoal-400">|</span> : null}
            {sector ? <span>Sector <strong>{sector}</strong></span> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
