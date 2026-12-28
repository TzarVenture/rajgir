"use client";

import { useState } from "react";
import { LuAward, LuPrinter } from "react-icons/lu";
import { Button, Modal } from "@/components/ui";
import { EVENT, formatDate } from "@/lib/event";

/**
 * Clean, print-ready A4 Certificate of Appreciation for volunteers.
 * Uses native browser print-to-PDF so it works reliably with zero external libraries.
 */
export function VolunteerCertificateButton({
  volunteerName,
  volunteerId,
  role,
  station,
  totalHours,
  shiftsAttended,
}: {
  volunteerName: string;
  volunteerId: string;
  role: string;
  station: string | null;
  totalHours: number;
  shiftsAttended: number;
}) {
  const [open, setOpen] = useState(false);
  const eligible = totalHours > 0 || shiftsAttended > 0;

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        icon={LuAward}
        disabled={!eligible}
        title={eligible ? "Preview & download your volunteer certificate" : "Complete at least one shift to unlock your certificate"}
        onClick={() => setOpen(true)}
        className="shrink-0 whitespace-nowrap print:hidden"
      >
        Download certificate
      </Button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Volunteer Certificate"
        size="lg"
        footer={
          <div className="flex justify-end gap-2 print:hidden">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Close
            </Button>
            <Button type="button" icon={LuPrinter} onClick={() => window.print()}>
              Print / Save as PDF
            </Button>
          </div>
        }
      >
        <div
          id="volunteer-certificate"
          className="relative overflow-hidden rounded-xl border-4 border-brand-red/80 bg-white p-6 text-center shadow-sm sm:p-10 print:border-4 print:shadow-none"
        >
          <div className="mx-auto max-w-lg space-y-4">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-brand-red">
              Rajgir Marathon 2027
            </p>
            <h2 className="font-barlow text-3xl font-extrabold uppercase tracking-wide text-charcoal-900 sm:text-4xl">
              Certificate of Appreciation
            </h2>
            <p className="text-sm text-charcoal-600">This certificate is proudly presented to</p>
            <p className="border-b-2 border-charcoal-200 pb-2 font-barlow text-3xl font-bold text-charcoal-900 sm:text-4xl">
              {volunteerName}
            </p>
            <p className="text-sm leading-relaxed text-charcoal-700">
              in recognition of dedicated service as a <strong>{role}</strong> volunteer
              {station ? (
                <>
                  {" "}
                  at <strong>{station}</strong>
                </>
              ) : null}{" "}
              for <strong>Rajgir Marathon 2027</strong> ({formatDate(EVENT.raceDate)}).
            </p>

            <div className="grid grid-cols-3 gap-3 rounded-lg border border-charcoal-200 bg-surface-soft px-4 py-3 text-center">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-charcoal-500">Volunteer ID</p>
                <p className="mt-0.5 font-mono text-xs font-bold text-charcoal-900">{volunteerId}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-charcoal-500">Verified Hours</p>
                <p className="mt-0.5 text-sm font-bold text-charcoal-900">{totalHours.toFixed(1)} hrs</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-charcoal-500">Shifts</p>
                <p className="mt-0.5 text-sm font-bold text-charcoal-900">{shiftsAttended}</p>
              </div>
            </div>

            <div className="flex items-end justify-between pt-6 text-left text-xs text-charcoal-500">
              <div>
                <div className="mb-1 h-px w-32 bg-charcoal-300" />
                <p className="font-semibold text-charcoal-800">Race Director</p>
                <p>Rajgir Marathon</p>
              </div>
              <div className="text-right">
                <p className="font-semibold text-charcoal-800">Verified Digital Record</p>
                <p>{formatDate(new Date().toISOString())}</p>
              </div>
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}
