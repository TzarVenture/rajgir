import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ApiRunnerRegistration } from "@/lib/api";
import { loadRunnerDashboard } from "@/lib/dashboardData";
import { ChooseRaceFirst, PaymentPendingGate } from "@/components/dashboard/runner/RaceNotChosen";
import { RegistrationMissing } from "@/components/dashboard/ActionItems";
import { authContext, requireUser } from "@/lib/auth/session";
import { EVENT, formatClock, formatDate, formatDateTime } from "@/lib/event";
import { loadEventInfo } from "@/lib/eventInfo.server";
import { runnerRaceDetails } from "@/lib/raceCategory";
import { qrDataUrl, runnerQrPayload } from "@/lib/qr";
import { PortalIcon } from "@/components/icons/portal/PortalIcon";
import { PageHeader, PortalNotice, PortalLinkButton, StatusBadge } from "@/components/portal/primitives";
import { BibFlipCard } from "@/components/dashboard/runner/BibFlipCard";
import { PrintSectionButton } from "@/components/dashboard/PrintSectionButton";
import { RaceSwitcher } from "@/components/dashboard/runner/RaceSwitcher";

export const metadata = {
  title: "Digital Bib Pass & Kit Pickup | Rajgir Marathon 2027",
};

export default async function RunnerBibPage({ searchParams }: { searchParams?: Promise<{ reg?: string }> }) {
  const user = await requireUser("/dashboard/runner/bib");
  if (user.role !== "RUNNER") redirect("/dashboard");

  const reg = (await searchParams)?.reg;
  const [ctx, event] = await Promise.all([authContext(), loadEventInfo()]);
  const load = ctx
    ? await loadRunnerDashboard(ctx, reg)
    : ({ kind: "error", message: "Your session has expired. Please sign in again." } as const);

  if (load.kind === "not-registered") return <RegistrationMissing roleLabel="Runner" registerHref="/register/runner" />;
  if (load.kind === "awaiting-race") return <ChooseRaceFirst feature="digital bib pass" managedByOrg={load.data.managedByOrg} />;
  if (load.kind !== "ok") {
    return (
      <PortalNotice tone="err" title="We could not load your bib pass">
        {load.kind === "error" ? load.message : "This account holds a different registration."} If this keeps happening, contact{" "}
        {EVENT.contacts.helpEmail}.
      </PortalNotice>
    );
  }

  const r: ApiRunnerRegistration = load.data;
  if (r.paymentStatus !== "CONFIRMED") {
    return (
      <PaymentPendingGate
        feature="digital bib pass and QR code"
        distance={r.distance}
        registrationNumber={r.registrationNumber}
        managedByOrg={r.managedByOrg}
      />
    );
  }
  const allRegs = r.registrations ?? [r];
  const races = allRegs.map((e) => ({ registrationNumber: e.registrationNumber, label: e.distance }));
  const category = runnerRaceDetails(r);
  const ops = category.ops;
  const fullName = `${r.firstName} ${r.lastName}`.trim();
  const startLabel = formatClock(ops.startTime);
  const qr = await qrDataUrl(runnerQrPayload(r.registrationNumber, r.qrCodeToken));
  const addons = Array.isArray(r.selectedAddons) ? r.selectedAddons : [];
  const hasHoodie = addons.some((a) => a.id === "hoodie");

  const kitItems = [
    r.bibNumber ? `Race bib #${r.bibNumber}${ops.timed ? " with RFID timing chip" : ""}` : `Race bib${ops.timed ? " with RFID timing chip" : ""}`,
    `${category?.inclusions.find((i) => /tee|jersey|t-shirt/i.test(i)) ?? "Event T-shirt"} (size ${r.tshirtSize})`,
    ...(hasHoodie ? ["Finisher hoodie (add-on)"] : []),
    "Safety pins, official route map and race-day guide",
  ];

  return (
    <div className="pt-stack" style={{ gap: 32 }}>
      <PageHeader
        title="Digital Bib Pass & Kit Pickup"
        subtitle="Interactive digital race pass with a verified QR code, bib allotment and expo kit collection instructions."
        meta={
          r.kitCollectedAt ? <StatusBadge tone="ok">Kit collected</StatusBadge> : <StatusBadge tone="warn">Kit pickup pending</StatusBadge>
        }
        actions={
          <>
            {races.length > 1 ? <RaceSwitcher races={races} active={r.registrationNumber} basePath="/dashboard/runner/bib" /> : null}
            <PrintSectionButton targetId="bib-card-print-sheet" title={`Race Pass ${r.registrationNumber}`} label="Print Bib Pass" />
          </>
        }
      />

      {allRegs.length > 1 ? (
        <section aria-label="All your race bibs" className="rounded-card border border-charcoal-200 bg-white p-3 sm:p-4">
          <p className="mb-2.5 text-xs font-bold uppercase tracking-wide text-charcoal-500">
            Your registered races &amp; bibs ({allRegs.length})
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {allRegs.map((entry) => {
              const active = entry.registrationNumber === r.registrationNumber;
              return (
                <Link
                  key={entry.registrationNumber}
                  href={`/dashboard/runner/bib?reg=${encodeURIComponent(entry.registrationNumber)}`}
                  className={`flex items-center justify-between gap-3 rounded-btn border px-3 py-2.5 text-left transition ${
                    active
                      ? "border-brand-red bg-red-50/60 text-charcoal-900"
                      : "border-charcoal-200 bg-charcoal-50/40 text-charcoal-700 hover:border-charcoal-400"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-charcoal-900">{entry.distance}</p>
                    <p className="truncate font-mono text-[11px] text-charcoal-500">{entry.registrationNumber}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-xs font-bold ${
                      entry.bibNumber
                        ? active
                          ? "bg-brand-red text-white"
                          : "bg-charcoal-900 text-white"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {entry.bibNumber ? `#${entry.bibNumber}` : "Pending"}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      <div className="pt-bib-layout">
        <section aria-label="Your bib pass">
          <div id="bib-card-container">
            <BibFlipCard
              key={r.registrationNumber}
              data={{
                eventName: event.name,
                registrationNumber: r.registrationNumber,
                bibNumber: r.bibNumber,
                bibName: r.bibName,
                distance: r.distance,
                raceTitle: r.raceTitle,
                startLabel,
                timed: ops.timed,
                color: ops.bibColor,
                ink: ops.bibInk,
                qrDataUrl: qr,
                fullName,
                bloodGroup: r.bloodGroup,
                emergencyName: r.emergencyName,
                emergencyRelation: r.emergencyRelation,
                emergencyPhone: r.emergencyPhone,
                hasMedicalNotes: Boolean(r.medicalNotes),
              }}
            />
          </div>
          {qr ? (
            <div className="mt-4 flex items-center gap-4 rounded-card border border-charcoal-200 bg-white p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt={`Kit pickup QR code for ${r.registrationNumber}`} className="h-24 w-24 shrink-0 rounded-md border border-charcoal-100 bg-white p-1" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-charcoal-900">Expo kit-pickup QR code</p>
                <p className="mt-0.5 text-xs text-charcoal-600">
                  Show this QR code with your original photo ID at the bib counter.
                </p>
                <p className="mt-1 font-mono text-xs font-semibold text-charcoal-800">
                  {r.registrationNumber}
                  {r.bibNumber ? ` · Bib #${r.bibNumber}` : ""}
                </p>
              </div>
            </div>
          ) : null}
        </section>

        <div className="pt-stack" style={{ gap: 28 }}>
          {r.kitCollectedAt ? (
            <PortalNotice tone="ok" title="Kit collected">
              Collected {formatDateTime(r.kitCollectedAt)}
              {r.kitCollectedBy && r.kitCollectedBy !== "SELF" ? ` by ${r.kitCollectedBy} (authorised proxy)` : ""}.
            </PortalNotice>
          ) : (
            <PortalNotice tone="info" title="Mandatory in-person pickup">
              Collect your race kit at the Marathon Expo before race day. There is strictly no kit distribution on race morning.
            </PortalNotice>
          )}

          <section aria-labelledby="expo-heading">
            <h2 id="expo-heading" className="pt-card__title" style={{ marginBottom: 4 }}>
              Expo
            </h2>
            <ul className="pt-ruled">
              <li>
                <span>Venue</span>
                <span>{event.expo.venue}</span>
              </li>
              {event.expo.days.map((d) => (
                <li key={d.date}>
                  <span>{formatDate(d.date, { weekday: "short", day: "numeric", month: "short" })}</span>
                  <span>{d.hours}</span>
                </li>
              ))}
              <li>
                <span>Bib allotment</span>
                <span className="pt-bib-number">{r.bibNumber ? `#${r.bibNumber}` : "Assigned before expo opens"}</span>
              </li>
            </ul>
          </section>

          <section aria-labelledby="docs-heading">
            <h2 id="docs-heading" className="pt-card__title" style={{ marginBottom: 4 }}>
              Documents to bring
            </h2>
            <ul style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6 }}>
              <li>This pass with its QR code, on your phone screen or printed</li>
              <li>An original government photo ID (Aadhaar, passport, driving licence or voter ID)</li>
              <li>
                Collecting for another runner: a signed authorisation letter, a copy of their photo ID, and your original photo ID.
              </li>
            </ul>
          </section>

          <section aria-labelledby="kit-heading">
            <h2 id="kit-heading" className="pt-card__title" style={{ marginBottom: 4 }}>
              Your race kit contains
            </h2>
            <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 8 }}>
              {kitItems.map((item) => (
                <li key={item} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <PortalIcon name="check" size={18} style={{ marginTop: 3, color: "var(--pt-red)", flexShrink: 0 }} />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          <div>
            <PortalLinkButton href="/dashboard/runner">Back to overview</PortalLinkButton>
          </div>
        </div>
      </div>
    </div>
  );
}
