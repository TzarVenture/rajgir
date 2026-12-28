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
  const sectorLabel = sector ? (sector.trim().toLowerCase().startsWith("sector") ? sector.trim() : `Sector ${sector.trim()}`) : null;

  return (
    <div className="flex flex-col gap-3 rounded-card border border-charcoal-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-start sm:justify-between sm:p-5">
      <div className="min-w-0">
        <h1 className="font-barlow text-2xl font-bold leading-tight text-charcoal-900 sm:text-3xl">
          {title}
        </h1>
        <p className="mt-1 text-xs text-charcoal-600 sm:text-sm">{description}</p>
      </div>

      <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
        <div className="flex flex-wrap items-center gap-2">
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
                ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                : duty === "ON_BREAK"
                  ? "border border-amber-200 bg-amber-50 text-amber-700"
                  : "border border-charcoal-200 bg-charcoal-100 text-charcoal-700"
            )}
          >
            <span
              className={cn(
                "h-2 w-2 rounded-full",
                duty === "ON_DUTY"
                  ? "animate-pulse bg-emerald-500"
                  : duty === "ON_BREAK"
                    ? "bg-amber-500"
                    : "bg-charcoal-400"
              )}
            />
            {DUTY_LABELS[duty] ?? duty}
          </span>
        </div>

        {station ? (
          <div className="inline-flex items-center gap-2 rounded-btn border border-charcoal-200 bg-surface-soft px-3 py-1.5 text-xs font-medium text-charcoal-700">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: sectorColor }} />
            <span>
              <strong>{station}</strong>
              {sectorLabel ? (
                <>
                  <span className="mx-1.5 text-charcoal-300">|</span>
                  <span>{sectorLabel}</span>
                </>
              ) : null}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
