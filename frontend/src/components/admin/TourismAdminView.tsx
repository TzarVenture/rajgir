"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { adminDeleteTourismPackageAction, adminUpdateTourismPackageAction, featureTourismPackageAction, reviewTourismPackageAction } from "@/app/actions/tourism";
import { PackageEditor, inputOf } from "@/components/dashboard/tourism/PackageManager";
import { Badge, Button, Field, Modal, Notice, Textarea } from "@/components/ui";
import type { ApiTourismAdminPackage, ApiTourismAdminPartner, ApiTourismManagedReview, ApiTourismPackageStatus, ApiTourismReviewReport } from "@/lib/api";
import { PACKAGE_STATUS, amenityLabel, formatDay, kindLabel, priceLine, toCsv } from "@/lib/tourismPackages";
import { AdminTable, formatDateTime, td } from "./shared";
import { EMPTY_QUERY, ListToolbar, ReviewReportsPanel, ReviewsPanel, VerificationPanel, downloadCsv, matchesText, overlapsRange, type ListQuery } from "./TourismAdminExtras";

/**
 * Each tourism job has its own sidebar page: packages, partner verification, guest reviews and partner
 * applications. Bookings and refunds live in the Bookings section (AdminBookingsView), the single place for them.
 */
export type TourismAdminSection = "packages" | "verification" | "reviews" | "partners";
type PackageFilter = "PENDING" | "APPROVED" | "OTHER" | "ALL";

type Dialog =
  | { kind: "reject" | "hide"; pkg: ApiTourismAdminPackage }
  | { kind: "detail"; pkg: ApiTourismAdminPackage }
  | { kind: "editPackage"; pkg: ApiTourismAdminPackage }
  | null;

const HEADINGS: Record<TourismAdminSection, { title: string; description: string }> = {
  packages: {
    title: "Tourism Packages",
    description: "Review partner packages before they go live, correct them, feature the best ones, or take them down.",
  },
  verification: { title: "Partner Verification", description: "Check the documents partners upload before they get the verified badge." },
  reviews: { title: "Guest Reviews", description: "Moderate what guests write about their stays and trips." },
  partners: { title: "Partner Applications", description: "Hotels, transport and guides who applied as tourism partners." },
};

const pill = (active: boolean) =>
  `rounded-full border px-3.5 py-1.5 text-sm font-semibold ${active ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"}`;

/** One tourism section of the admin console, chosen by the page that renders it. */
export function TourismAdminView({
  section,
  packages = null,
  error = null,
  partners = null,
  verifications = null,
  reviews = null,
  reports = [],
  viewerId = null,
}: {
  section: TourismAdminSection;
  packages?: ApiTourismAdminPackage[] | null;
  error?: string | null;
  verifications?: ApiTourismAdminPartner[] | null;
  reviews?: ApiTourismManagedReview[] | null;
  reports?: ApiTourismReviewReport[];
  /** The signed-in staff member (to edit their own replies). */
  viewerId?: string | null;
  /** The partner-applications section, rendered by the server. */
  partners?: ReactNode;
}) {
  const router = useRouter();
  const [pkgFilter, setPkgFilter] = useState<PackageFilter>("ALL");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pkgQuery, setPkgQuery] = useState<ListQuery>(EMPTY_QUERY);
  const announce = (msg: { tone: "success" | "error"; text: string }) => {
    setMessage(msg);
    if (msg.tone === "success") router.refresh();
  };

  const pending = packages?.filter((p) => p.status === "PENDING").length ?? 0;
  const liveCount = packages?.filter((p) => p.status === "APPROVED").length ?? 0;
  const otherPkgCount = packages?.filter((p) => p.status !== "PENDING" && p.status !== "APPROVED").length ?? 0;
  const allPkgCount = packages?.length ?? 0;

  const pkgMatches = (s: ApiTourismPackageStatus) =>
    pkgFilter === "ALL" || (pkgFilter === "OTHER" ? s !== "PENDING" && s !== "APPROVED" : s === pkgFilter);
  const shownPackages = (packages ?? []).filter(
    (p) =>
      pkgMatches(p.status) &&
      matchesText(pkgQuery.q, p.title, p.summary, p.partner.businessName, p.partner.location, p.partner.contactName, p.partner.contactEmail, p.partner.contactPhone) &&
      overlapsRange(p.availableFrom, p.availableTo, pkgQuery.from, pkgQuery.to),
  );
  const exportPackages = () =>
    downloadCsv(
      "tourism-packages.csv",
      toCsv(
        ["Title", "Kind", "Status", "Featured", "Partner", "Location", "Price", "Per", "Runner discount %", "Capacity/date", "Available from", "Available to", "Amenities", "Bookings", "Submitted"],
        shownPackages.map((p) => [
          p.title,
          p.kind,
          p.status,
          p.featured ? "yes" : "no",
          p.partner.businessName,
          p.partner.location,
          p.priceInr,
          p.unitLabel,
          p.runnerDiscountPct,
          p.capacityPerDay,
          p.availableFrom,
          p.availableTo,
          (p.amenities ?? []).map(amenityLabel).join("; "),
          Object.values(p.bookingCounts).reduce((a, n) => a + (n ?? 0), 0),
          p.submittedAt ?? "",
        ]),
      ),
    );

  const act = async (id: string, fn: () => Promise<{ success: boolean; error?: string }>, ok: string, inDialog = false) => {
    setBusy(id);
    setMessage(null);
    setDialogError(null);
    const res = await fn();
    setBusy(null);
    if (!res.success) {
      if (inDialog) setDialogError(res.error ?? "Something went wrong.");
      else setMessage({ tone: "error", text: res.error ?? "Something went wrong." });
      return;
    }
    setDialog(null);
    setMessage({ tone: "success", text: ok });
    router.refresh();
  };

  const openDialog = (d: Dialog) => {
    setText("");
    setDialogError(null);
    setDialog(d);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">{HEADINGS[section].title}</h1>
          <p className="mt-1 text-sm text-charcoal-600">{HEADINGS[section].description}</p>
        </div>
        <a
          href="/tourism"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center justify-center rounded-btn border border-charcoal-300 bg-white px-3.5 py-2 text-sm font-semibold text-charcoal-800 hover:border-charcoal-500"
        >
          Open public Tourism page
        </a>
      </div>

      {error ? <Notice tone="warning">{error}</Notice> : null}
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}

      {section === "partners" ? (
        partners
      ) : section === "verification" ? (
        <VerificationPanel partners={verifications} onDone={announce} />
      ) : section === "reviews" ? (
        <div className="space-y-5">
          <ReviewReportsPanel reports={reports} onDone={announce} />
          <ReviewsPanel reviews={reviews} viewerId={viewerId} onDone={announce} />
        </div>
      ) : (
        <>
          <ListToolbar
            id="tp"
            query={pkgQuery}
            onChange={setPkgQuery}
            placeholder="Title, partner, contact…"
            dateLabel="Available"
            count={shownPackages.length}
            total={packages?.length ?? 0}
            onExport={exportPackages}
          />
          <nav aria-label="Filter packages" className="flex flex-wrap gap-2">
            {(
              [
                ["ALL", `All (${allPkgCount})`],
                ["PENDING", `Waiting for review (${pending})`],
                ["APPROVED", `Live (${liveCount})`],
                ["OTHER", `Draft, rejected & hidden (${otherPkgCount})`],
              ] as [PackageFilter, string][]
            ).map(([value, label]) => (
              <button key={value} type="button" className={pill(pkgFilter === value)} aria-pressed={pkgFilter === value} onClick={() => setPkgFilter(value)}>
                {label}
              </button>
            ))}
          </nav>
          <AdminTable columns={["Package", "Partner", "Price & dates", "Status", "Actions"]} empty="No packages here." isEmpty={shownPackages.length === 0} caption="Tourism packages">
            {shownPackages.map((p) => {
              const st = PACKAGE_STATUS[p.status];
              const isBusy = busy === p.id;
              return (
                <tr key={p.id}>
                  <td className={`${td} max-w-xs`}>
                    <button type="button" className="text-left font-semibold text-charcoal-900 hover:text-brand-red hover:underline" onClick={() => openDialog({ kind: "detail", pkg: p })}>
                      {p.title}
                    </button>
                    <p className="text-xs text-charcoal-500">{kindLabel(p.kind)}</p>
                  </td>
                  <td className={td}>
                    <p className="font-semibold text-charcoal-900">{p.partner.businessName}</p>
                    <p className="text-xs text-charcoal-500">
                      {p.partner.location}
                      {p.partner.status !== "approved" ? ` · partner ${p.partner.status}` : ""}
                      {p.partner.accountSuspended ? " · account suspended" : ""}
                    </p>
                  </td>
                  <td className={td}>
                    <p>{priceLine(p)}</p>
                    <p className="text-xs text-charcoal-500">
                      {formatDay(p.availableFrom)} – {formatDay(p.availableTo)} · {p.capacityPerDay}/date
                    </p>
                  </td>
                  <td className={td}>
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={st.tone}>{st.label}</Badge>
                      {p.featured ? <Badge tone="brand">Featured</Badge> : null}
                    </div>
                    {p.submittedAt && p.status === "PENDING" ? <p className="mt-1 text-xs text-charcoal-500">Sent {formatDateTime(p.submittedAt)}</p> : null}
                  </td>
                  <td className={td}>
                    <div className="flex flex-wrap justify-end gap-2">
                      {p.status === "PENDING" || p.status === "DRAFT" ? (
                        <>
                          <Button
                            size="sm"
                            loading={isBusy}
                            disabled={p.partner.status !== "approved"}
                            onClick={() => act(p.id, () => reviewTourismPackageAction(p.id, "approve", undefined, p.updatedAt), `"${p.title}" is live.`)}
                          >
                            Approve
                          </Button>
                          <Button size="sm" variant="secondary" disabled={isBusy} onClick={() => openDialog({ kind: "reject", pkg: p })}>
                            Reject
                          </Button>
                        </>
                      ) : p.status === "HIDDEN" || p.status === "REJECTED" ? (
                        <Button
                          size="sm"
                          loading={isBusy}
                          disabled={p.partner.status !== "approved"}
                          onClick={() => act(p.id, () => reviewTourismPackageAction(p.id, "approve", undefined, p.updatedAt), `"${p.title}" is live.`)}
                        >
                          Approve
                        </Button>
                      ) : null}
                      {p.status === "APPROVED" ? (
                        <>
                          <a
                            href={`/tourism/${p.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center rounded-btn border border-charcoal-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-charcoal-700 hover:border-charcoal-500"
                          >
                            View live
                          </a>
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={isBusy}
                            onClick={() => act(p.id, () => featureTourismPackageAction(p.id, !p.featured), p.featured ? "Removed from featured." : "Featured on the Tourism page.")}
                          >
                            {p.featured ? "Unfeature" : "Feature"}
                          </Button>
                          <Button size="sm" variant="tertiary" disabled={isBusy} onClick={() => openDialog({ kind: "hide", pkg: p })}>
                            Hide
                          </Button>
                        </>
                      ) : null}
                      <Button size="sm" variant="secondary" disabled={isBusy} onClick={() => openDialog({ kind: "editPackage", pkg: p })}>
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isBusy}
                        onClick={() => {
                          if (!window.confirm(`Delete "${p.title}" permanently?`)) return;
                          void act(p.id, () => adminDeleteTourismPackageAction(p.id), `Deleted "${p.title}".`);
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </AdminTable>
        </>
      )}

      {dialog?.kind === "detail" ? (
        <Modal open onClose={() => setDialog(null)} size="lg" title={dialog.pkg.title}>
          <div className="space-y-3 text-sm text-charcoal-700">
            {dialog.pkg.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={dialog.pkg.imageUrl} alt="" className="max-h-64 w-full rounded-btn object-cover" />
            ) : (
              <p className="text-charcoal-500">No photo.</p>
            )}
            <p className="font-semibold">{dialog.pkg.summary}</p>
            <p className="whitespace-pre-line">{dialog.pkg.description}</p>
            {dialog.pkg.includes.length ? (
              <ul className="list-disc pl-5">
                {dialog.pkg.includes.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            ) : null}
            <p>
              <strong>Price:</strong> {priceLine(dialog.pkg)}
              {dialog.pkg.runnerDiscountPct ? ` (${dialog.pkg.runnerDiscountPct}% runner discount)` : ""}
            </p>
            <p>
              <strong>Cancellation policy:</strong> {dialog.pkg.cancellationPolicy}
            </p>
            <p>
              <strong>Partner contact:</strong> {[dialog.pkg.partner.contactName, dialog.pkg.partner.contactPhone, dialog.pkg.partner.contactEmail].filter(Boolean).join(" · ") || "-"}
            </p>
            {dialog.pkg.adminNote ? (
              <p>
                <strong>Last note to partner:</strong> {dialog.pkg.adminNote}
              </p>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {dialog?.kind === "editPackage" ? (
        <PackageEditor
          staff
          isNew={false}
          live={dialog.pkg.status === "APPROVED"}
          initial={inputOf(dialog.pkg)}
          onClose={() => setDialog(null)}
          onSave={async (value, reason) => {
            const res = await adminUpdateTourismPackageAction(dialog.pkg.id, { ...value, reason, version: dialog.pkg.updatedAt });
            if (!res.success) return res.error ?? "We could not save this package.";
            setDialog(null);
            setMessage({ tone: "success", text: `"${value.title}" updated. The partner was notified.` });
            router.refresh();
            return null;
          }}
        />
      ) : null}

      {dialog && (dialog.kind === "reject" || dialog.kind === "hide") ? (
        <Modal
          open
          onClose={() => setDialog(null)}
          title={`${dialog.kind === "reject" ? "Reject" : "Hide"} "${dialog.pkg.title}"?`}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="md" onClick={() => setDialog(null)} disabled={busy !== null}>
                Back
              </Button>
              <Button
                size="md"
                loading={busy !== null}
                onClick={() => {
                  const note = text.trim();
                  if (note.length < 3) return setDialogError("Tell the partner what to change.");
                  const p = dialog.pkg;
                  const decision = dialog.kind;
                  return void act(
                    p.id,
                    () => reviewTourismPackageAction(p.id, decision, note, p.updatedAt),
                    decision === "reject" ? "Sent back to the partner." : "Hidden from the Tourism page.",
                    true,
                  );
                }}
              >
                {dialog.kind === "reject" ? "Reject" : "Hide package"}
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            {dialog.kind === "hide" ? <p className="text-sm text-charcoal-700">It disappears from the Tourism page. Existing bookings are not affected.</p> : null}
            <Field label="Note to the partner" htmlFor="ta-text" required>
              <Textarea id="ta-text" rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
            {dialogError ? <Notice tone="error">{dialogError}</Notice> : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
