"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuCheck, LuExternalLink, LuSearch, LuX } from "react-icons/lu";
import { markRunnerArrivedAction, removeArrivalAction, updateArrivalNoteAction } from "@/app/actions/raceDay";
import { td } from "@/components/admin/shared";
import { Badge, Button, Field, Modal, Notice, TextInput, Textarea } from "@/components/ui";
import type { ApiArrivalFilter, ApiArrivalList, ApiArrivalRunner } from "@/lib/api";
import { formatIstTime, formatMetres } from "@/lib/raceVenues";

type Filter = { categoryId?: string; status: ApiArrivalFilter; q?: string; page: number };
type Dialog = { kind: "mark" | "note"; runner: ApiArrivalRunner } | null;

const WINDOW_LABEL = { NOT_YET_OPEN: "Check-in not open yet", OPEN: "Check-in open now", CLOSED: "Check-in closed" } as const;
const STATUS_TABS: { value: ApiArrivalFilter; label: string }[] = [
  { value: "all", label: "Everyone" },
  { value: "arrived", label: "Arrived" },
  { value: "missing", label: "Not arrived yet" },
];

function href(f: Partial<Filter>) {
  const p = new URLSearchParams();
  if (f.categoryId) p.set("race", f.categoryId);
  if (f.status && f.status !== "all") p.set("status", f.status);
  if (f.q) p.set("q", f.q);
  if (f.page && f.page > 1) p.set("page", String(f.page));
  const qs = p.toString();
  return `/admin/runner-arrivals${qs ? `?${qs}` : ""}`;
}

const tab = (active: boolean) =>
  `inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
    active ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
  }`;

function Progress({ arrived, paid }: { arrived: number; paid: number }) {
  const pct = paid ? Math.round((arrived / paid) * 100) : 0;
  return (
    <div>
      <p className="text-sm text-charcoal-700">
        <strong className="text-2xl text-charcoal-900">{arrived}</strong> of {paid} runners arrived <span className="text-charcoal-500">({pct}%)</span>
      </p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-charcoal-100" aria-hidden>
        <div className="h-full bg-brand-red" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/**
 * Race-day arrivals: race tabs (all races, or one) always on top, then who has arrived, with status tabs and search
 * that keep the chosen race. Staff can mark a runner as arrived, add a note, or undo an arrival.
 */
export function RunnerArrivalsView({ data, filter }: { data: ApiArrivalList; filter: Filter }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const totals = data.summary.reduce((t, s) => ({ paid: t.paid + s.paid, arrived: t.arrived + s.arrived }), { paid: 0, arrived: 0 });
  const race = filter.categoryId ? data.summary.find((s) => s.categoryId === filter.categoryId) : undefined;
  const filtered = filter.status !== "all" || Boolean(filter.q);

  const openDialog = (kind: "mark" | "note", runner: ApiArrivalRunner) => {
    setNote(kind === "note" ? (runner.arrival?.note ?? "") : "");
    setDialogError(null);
    setDialog({ kind, runner });
  };

  async function confirm() {
    if (!dialog) return;
    const r = dialog.runner;
    setBusy(r.registrationId);
    const res = dialog.kind === "mark" ? await markRunnerArrivedAction(r.registrationId, note) : await updateArrivalNoteAction(r.arrival!.id, note);
    setBusy(null);
    if (!res.success) return setDialogError(res.error ?? "Not saved.");
    setDialog(null);
    setFlash({ tone: "success", text: dialog.kind === "mark" ? `${r.name} marked as arrived.` : "Note saved." });
    router.refresh();
  }

  async function undo(r: ApiArrivalRunner) {
    if (!r.arrival || !window.confirm(`Undo the arrival of ${r.name} (${r.registrationNumber})? They can check in again.`)) return;
    setBusy(r.registrationId);
    setFlash(null);
    const res = await removeArrivalAction(r.arrival.id);
    setBusy(null);
    setFlash(res.success ? { tone: "success", text: `Arrival of ${r.name} undone.` } : { tone: "error", text: res.error ?? "Not undone." });
    if (res.success) router.refresh();
  }

  const openCount = data.summary.filter((s) => s.window.state === "OPEN").length;
  const missingLocations = data.summary.filter((s) => !s.location).length;

  return (
    <div className="min-w-0 space-y-5">
      {/* Race tabs: always visible, so "All races" is one click away from any race. */}
      <nav aria-label="Choose a race" className="flex flex-wrap gap-2">
        <Link href={href({ status: filter.status, q: filter.q })} aria-current={!filter.categoryId ? "page" : undefined} className={tab(!filter.categoryId)}>
          All races
          <span className="text-xs font-normal opacity-80">
            {totals.arrived}/{totals.paid}
          </span>
        </Link>
        {data.summary.map((s) => (
          <Link
            key={s.categoryId}
            href={href({ categoryId: s.categoryId, status: filter.status, q: filter.q })}
            aria-current={filter.categoryId === s.categoryId ? "page" : undefined}
            className={tab(filter.categoryId === s.categoryId)}
          >
            {s.distance}
            <span className="text-xs font-normal opacity-80">
              {s.arrived}/{s.paid}
            </span>
          </Link>
        ))}
      </nav>

      {/* Consistent summary layout across "All races" and individual races so nothing jumps vertically. */}
      <section className="grid min-h-[112px] items-center gap-4 rounded-card border border-charcoal-200 bg-white p-4 md:grid-cols-[1fr_auto]">
        <div className="min-w-0 space-y-2">
          <h2 className="truncate text-lg font-bold text-charcoal-900">
            {race ? (
              <>
                {race.distance} <span className="font-normal text-charcoal-600">{race.title}</span>
              </>
            ) : (
              <>
                All races <span className="font-normal text-charcoal-600">({data.summary.length} categories)</span>
              </>
            )}
          </h2>
          <Progress arrived={race ? race.arrived : totals.arrived} paid={race ? race.paid : totals.paid} />
        </div>
        <div className="space-y-1 text-sm md:min-w-[240px] md:text-right">
          {race ? (
            <>
              <Badge tone={race.window.state === "OPEN" ? "success" : "neutral"}>{WINDOW_LABEL[race.window.state]}</Badge>
              <p className="text-xs text-charcoal-500">
                {formatIstTime(race.window.opensAt)} – {formatIstTime(race.window.closesAt)}
              </p>
              {race.location ? (
                <a href={race.location.mapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-red hover:underline">
                  <LuExternalLink className="h-4 w-4" aria-hidden /> {race.location.name ?? "Race location"}
                </a>
              ) : (
                <p className="text-xs font-semibold text-[#B45309]">
                  No location set.{" "}
                  <Link href="/admin/events" className="underline">
                    Set it in Race Categories
                  </Link>
                </p>
              )}
            </>
          ) : (
            <>
              <Badge tone={openCount > 0 ? "success" : "neutral"}>
                {openCount > 0 ? `${openCount} check-in${openCount === 1 ? "" : "s"} open` : "No check-ins open"}
              </Badge>
              <p className="text-xs text-charcoal-500">
                {data.summary.length - missingLocations} of {data.summary.length} race locations set
              </p>
              {missingLocations > 0 ? (
                <Link href="/admin/events" className="inline-block text-xs font-semibold text-[#B45309] underline">
                  {missingLocations} missing start location
                </Link>
              ) : (
                <span className="inline-block text-xs text-charcoal-500">All start locations ready</span>
              )}
            </>
          )}
        </div>
      </section>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <nav aria-label="Arrival status" className="flex flex-wrap gap-2">
          {STATUS_TABS.map((t) => (
            <Link
              key={t.value}
              href={href({ categoryId: filter.categoryId, status: t.value, q: filter.q })}
              aria-current={filter.status === t.value ? "page" : undefined}
              className={tab(filter.status === t.value)}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <form action="/admin/runner-arrivals" method="get" className="flex w-full gap-2 lg:w-auto">
          {filter.categoryId ? <input type="hidden" name="race" value={filter.categoryId} /> : null}
          {filter.status !== "all" ? <input type="hidden" name="status" value={filter.status} /> : null}
          <Field htmlFor="ra-q" label="Search runners" className="flex-1 lg:w-80">
            <TextInput id="ra-q" name="q" defaultValue={filter.q ?? ""} maxLength={80} placeholder="Name, phone, email, registration or bib" />
          </Field>
          <Button type="submit" icon={LuSearch} className="self-end">
            Search
          </Button>
        </form>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm text-charcoal-600">
        <span>
          Showing <strong className="text-charcoal-900">{data.total}</strong> runner{data.total === 1 ? "" : "s"}
          {race ? ` in ${race.distance}` : " in all races"}
          {filter.status === "arrived" ? " who arrived" : filter.status === "missing" ? " not arrived yet" : ""}
          {filter.q ? ` matching "${filter.q}"` : ""}
          {pages > 1 ? ` · page ${data.page} of ${pages}` : ""}
        </span>
        {filtered ? (
          <Link href={href({ categoryId: filter.categoryId })} className="inline-flex items-center gap-1 font-semibold text-brand-red hover:underline">
            <LuX className="h-4 w-4" aria-hidden /> Clear filters
          </Link>
        ) : null}
      </div>

      {flash ? <Notice tone={flash.tone}>{flash.text}</Notice> : null}

      <div className="min-w-0 overflow-x-auto rounded-card border border-charcoal-200 bg-white">
        <table className="w-full min-w-[780px] table-fixed text-left text-sm">
          <caption className="sr-only">Runner arrivals</caption>
          <colgroup>
            <col className="w-[32%]" />
            <col className="w-[12%]" />
            <col className="w-[12%]" />
            <col className="w-[26%]" />
            <col className="w-[18%]" />
          </colgroup>
          <thead className="bg-charcoal-50 text-xs font-bold uppercase text-charcoal-500">
            <tr>
              <th scope="col" className="whitespace-nowrap px-4 py-3">Runner</th>
              <th scope="col" className="whitespace-nowrap px-4 py-3">Race</th>
              <th scope="col" className="whitespace-nowrap px-4 py-3">Bib</th>
              <th scope="col" className="whitespace-nowrap px-4 py-3">Arrival</th>
              <th scope="col" className="whitespace-nowrap px-4 py-3 text-right">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-charcoal-100">
            {data.runners.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-charcoal-500">
                  No runners match.
                </td>
              </tr>
            ) : (
              data.runners.map((r) => (
                <tr key={r.registrationId}>
                  <td className={`${td} break-words`}>
                    <p className="font-semibold text-charcoal-900">{r.name}</p>
                    <p className="text-xs text-charcoal-500">
                      {r.registrationNumber} · {r.phone ?? r.email}
                    </p>
                  </td>
                  <td className={`${td} whitespace-nowrap`}>
                    <Link href={href({ categoryId: r.category.id, status: filter.status })} className="font-semibold hover:text-brand-red hover:underline">
                      {r.category.distance}
                    </Link>
                  </td>
                  <td className={`${td} whitespace-nowrap font-mono`}>{r.bibNumber ?? "-"}</td>
                  <td className={`${td} break-words`}>
                    {r.arrival ? (
                      <>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="success">Arrived {formatIstTime(r.arrival.arrivedAt)}</Badge>
                          <Badge tone={r.arrival.method === "GPS" ? "info" : "neutral"}>{r.arrival.method === "GPS" ? "Phone GPS" : "Marked by staff"}</Badge>
                        </div>
                        <p className="mt-1 text-xs text-charcoal-500">
                          {r.arrival.method === "GPS"
                            ? `${r.arrival.distanceM != null ? `${formatMetres(r.arrival.distanceM)} from the start point` : ""}${r.arrival.accuracyM != null ? ` (GPS ±${formatMetres(r.arrival.accuracyM)})` : ""}`
                            : `By ${r.arrival.markedBy ?? "staff"}`}
                        </p>
                        {r.arrival.note ? <p className="text-xs text-charcoal-700">Note: {r.arrival.note}</p> : null}
                      </>
                    ) : (
                      <Badge tone="warning">Not arrived</Badge>
                    )}
                  </td>
                  <td className={td}>
                    <div className="flex flex-wrap justify-end gap-2">
                      {r.arrival ? (
                        <>
                          <Button size="sm" variant="secondary" disabled={busy === r.registrationId} onClick={() => openDialog("note", r)}>
                            Note
                          </Button>
                          <Button size="sm" variant="tertiary" loading={busy === r.registrationId} onClick={() => undo(r)}>
                            Undo
                          </Button>
                        </>
                      ) : (
                        <Button size="sm" icon={LuCheck} disabled={busy === r.registrationId} onClick={() => openDialog("mark", r)} className="whitespace-nowrap">
                          Mark arrived
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-between text-sm">
          {filter.page > 1 ? (
            <Link href={href({ ...filter, page: filter.page - 1 })} className="font-semibold text-brand-red hover:underline">
              ← Previous
            </Link>
          ) : (
            <span />
          )}
          {filter.page < pages ? (
            <Link href={href({ ...filter, page: filter.page + 1 })} className="font-semibold text-brand-red hover:underline">
              Next →
            </Link>
          ) : null}
        </nav>
      ) : null}

      {dialog ? (
        <Modal
          open
          onClose={() => setDialog(null)}
          title={dialog.kind === "mark" ? `Mark ${dialog.runner.name} as arrived?` : `Note for ${dialog.runner.name}`}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDialog(null)} disabled={busy !== null}>
                Cancel
              </Button>
              <Button onClick={confirm} loading={busy !== null}>
                {dialog.kind === "mark" ? "Mark arrived" : "Save note"}
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            {dialog.kind === "mark" ? (
              <p className="text-sm text-charcoal-700">
                {dialog.runner.name} is registered for the <strong>{dialog.runner.category.distance}</strong>. Use this when they are at the start but could not check in by
                phone. The time is now and your name is recorded.
              </p>
            ) : null}
            <Field htmlFor="ra-note" label={dialog.kind === "mark" ? "Note (optional)" : "Note"}>
              <Textarea id="ra-note" rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="No phone; bib checked at the start." />
            </Field>
            {dialogError ? <Notice tone="error">{dialogError}</Notice> : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
