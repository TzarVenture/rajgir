"use client";

import { CertificateModal, type CertificateData } from "@/components/dashboard/CertificateModal";
import type { ApiPublicResultDetail } from "@/lib/api";
import { EVENT, formatDate } from "@/lib/event";

/** The finisher certificate for a published result (same design as the runner dashboard's). */
export function ResultCertificate({ result: r }: { result: ApiPublicResultDetail }) {
  const certificate: CertificateData = {
    heading: "Certificate of Achievement",
    recipient: r.name,
    statement: (
      <>
        successfully completed the <strong>{r.distance} {r.raceTitle}</strong> at the {EVENT.name}, {EVENT.city}, on {formatDate(EVENT.raceDate)}.
      </>
    ),
    highlights: [
      { label: "Net time", value: r.netTime ?? r.gunTime ?? "-" },
      { label: "Overall", value: r.overallRank ? `#${r.overallRank}` : "-" },
      { label: r.ageCategory ?? "Age group", value: r.categoryRank ? `#${r.categoryRank}` : "-" },
    ],
    certificateId: `${r.bib ? `BIB ${r.bib} / ` : ""}${r.id.slice(0, 8).toUpperCase()}`,
    issuedOn: formatDate(EVENT.raceDate),
    signatory: "Race Director, Rajgir Marathon",
  };
  return (
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-charcoal-200 bg-white p-5">
      <div className="min-w-0">
        <h2 className="font-barlow text-xl font-bold uppercase text-charcoal-900">Finisher certificate</h2>
        <p className="mt-1 text-sm text-charcoal-600">View it, then print or save it as a PDF.</p>
      </div>
      <CertificateModal certificate={certificate} lockedReason="" buttonLabel="View certificate" />
    </section>
  );
}
