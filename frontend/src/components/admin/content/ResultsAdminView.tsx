"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { LuDownload, LuPlus, LuRefreshCw, LuUpload } from "react-icons/lu";
import {
  deleteResultAction,
  importResultsAction,
  recalculateRanksAction,
  releaseResultsAction,
  saveResultAction,
} from "@/app/actions/adminContent";
import { Badge, Button, Checkbox, Field, Modal, Notice, Select, TextInput, Textarea } from "@/components/ui";
import type { ApiAdminAlbum, ApiAdminMediaItem, ApiAdminResult, ApiAdminResultList, ApiResultImportOutcome, ApiResultRace, ApiResultStatus } from "@/lib/api";
import { RESULT_TEMPLATE_CSV, resultRowsFromCsv, type ParsedResultSheet } from "@/lib/content/csv";
import { RESULT_STATUS_LABEL, distanceSlug, formatRaceTime, parseRaceTime } from "@/lib/content/format";
import { AdminActionProvider, AdminTable, FormActions, formatDateTime, td, useAdminAction } from "@/components/admin/shared";
import { AlbumsPanel, VideosPanel } from "./MediaAdminView";
import { ContentHeader, ContentStatusBadge, fileInputClass } from "./common";

const STATUSES: ApiResultStatus[] = ["FINISHED", "DNF", "DNS", "DSQ"];

function listHref(raceId: string, q: string, status: string, page = 1) {
  const params = new URLSearchParams({ race: raceId });
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  if (page > 1) params.set("page", String(page));
  return `/admin/results?${params.toString()}`;
}

export function ResultsAdminView(props: {
  tab?: "leaderboards" | "photos" | "videos";
  races: ApiResultRace[];
  allRaces?: Array<{ id: string; label: string }>;
  race: ApiResultRace | null;
  list: ApiAdminResultList | null;
  albums?: ApiAdminAlbum[];
  videos?: ApiAdminMediaItem[];
  error: string | null;
  query: string;
  status: string;
}) {
  const activeTab = props.tab ?? "leaderboards";
  return (
    <div className="space-y-6">
      <ContentHeader
        current="/admin/results"
        title="Results Hub — Leaderboards, Photos & Videos"
        description="Manage timing leaderboards, upload race-day photos (with bib tagging), and publish finish-line videos for the /results page."
      />
      {props.error ? <Notice tone="error">{props.error}</Notice> : null}
      <nav aria-label="Results sections" className="flex flex-wrap gap-1 border-b border-charcoal-200">
        {(
          [
            ["leaderboards", "Leaderboards & Timing"],
            ["photos", "Race-Day Photos"],
            ["videos", "Race-Day Videos"],
          ] as const
        ).map(([t, label]) => (
          <Link
            key={t}
            href={t === "leaderboards" ? "/admin/results" : `/admin/results?tab=${t}`}
            aria-current={t === activeTab ? "page" : undefined}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-bold ${t === activeTab ? "border-brand-red text-charcoal-900" : "border-transparent text-charcoal-500 hover:text-charcoal-800"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <AdminActionProvider>
        {activeTab === "leaderboards" ? (
          <ResultsBody {...props} />
        ) : activeTab === "photos" ? (
          <AlbumsPanel albums={props.albums ?? []} races={props.allRaces ?? []} defaultSection="RACE_DAY" />
        ) : (
          <VideosPanel videos={props.videos ?? []} defaultSection="RACE_DAY" />
        )}
      </AdminActionProvider>
    </div>
  );
}

type Dialog = { kind: "import" } | { kind: "publish" } | { kind: "edit"; row: ApiAdminResult | null } | null;

function ResultsBody({ races, race, list, query, status }: { races: ApiResultRace[]; race: ApiResultRace | null; list: ApiAdminResultList | null; query: string; status: string }) {
  const { run, confirmRun, pending } = useAdminAction();
  const [dialog, setDialog] = useState<Dialog>(null);

  if (races.length === 0) {
    return <Notice tone="info">There are no timed races yet. Add races under Events first; results can be imported once runners have paid.</Notice>;
  }
  if (!race) return null;

  const published = race.release.status === "PUBLISHED";
  const pages = list ? Math.max(1, Math.ceil(list.total / list.pageSize)) : 1;

  return (
    <div className="space-y-5">
      <nav aria-label="Races" className="flex flex-wrap gap-2">
        {races.map((r) => (
          <Link
            key={r.id}
            href={listHref(r.id, "", "")}
            aria-current={r.id === race.id ? "page" : undefined}
            className={`flex items-center gap-2 rounded-card border px-3.5 py-2 text-sm font-semibold ${r.id === race.id ? "border-brand-red bg-brand-red/5 text-charcoal-900" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"}`}
          >
            {r.distance}
            <ContentStatusBadge status={r.release.status} />
          </Link>
        ))}
      </nav>

      <section className="rounded-card border border-charcoal-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-charcoal-900">{race.title}</h2>
            <p className="mt-1 text-sm text-charcoal-600">
              {published ? (
                <>
                  Live on the website since {formatDateTime(race.release.publishedAt)}.{" "}
                  <Link className="font-semibold text-brand-red hover:underline" href={`/results/leaderboards/${distanceSlug(race.distance)}`} target="_blank">
                    View leaderboard
                  </Link>
                </>
              ) : race.release.status === "HIDDEN" ? (
                "Taken down: the public and runners cannot see these results."
              ) : (
                "Draft: only staff can see these results."
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" icon={LuUpload} onClick={() => setDialog({ kind: "import" })}>
              Import sheet
            </Button>
            <Button type="button" size="sm" variant="secondary" icon={LuPlus} onClick={() => setDialog({ kind: "edit", row: null })}>
              Add result
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={LuRefreshCw}
              disabled={pending || race.results.total === 0}
              onClick={() =>
                run(async () => {
                  const res = await recalculateRanksAction(race.id);
                  return res.success ? { success: true, message: `Ranks worked out: ${res.data?.ranked ?? 0} finishers ranked, ${res.data?.updated ?? 0} changed.` } : res;
                }, "Ranks updated.")
              }
            >
              Work out ranks
            </Button>
            {published ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={pending}
                onClick={() =>
                  confirmRun(
                    `Take the ${race.distance} results off the website? Runners will no longer see their time or certificate until you publish again.`,
                    () => releaseResultsAction(race.id, "unpublish", false),
                    "Results taken down.",
                  )
                }
              >
                Take down
              </Button>
            ) : (
              <Button type="button" size="sm" variant="primary" disabled={pending || race.results.total === 0} onClick={() => setDialog({ kind: "publish" })}>
                Publish results
              </Button>
            )}
          </div>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ["Paid runners", race.paidRunners],
            ["Results", race.results.total],
            ["Finished", race.results.finished],
            ["DNF", race.results.dnf],
            ["DNS", race.results.dns],
            ["DSQ", race.results.dsq],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg bg-charcoal-50 px-3 py-2">
              <dt className="text-xs font-semibold text-charcoal-500">{label}</dt>
              <dd className="text-lg font-extrabold tabular-nums text-charcoal-900">{Number(value).toLocaleString("en-IN")}</dd>
            </div>
          ))}
        </dl>
        {race.release.note ? <p className="mt-3 text-sm text-charcoal-600">Note shown with the results: {race.release.note}</p> : null}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <form method="get" action="/admin/results" role="search" className="flex w-full flex-wrap gap-2 sm:w-auto">
          <input type="hidden" name="race" value={race.id} />
          <label className="min-w-0 flex-1 sm:w-72 sm:flex-none">
            <span className="sr-only">Search results</span>
            <TextInput name="q" type="search" defaultValue={query} maxLength={60} placeholder="Name, bib or registration number" />
          </label>
          <label>
            <span className="sr-only">Status</span>
            <Select name="status" defaultValue={status} className="w-40">
              <option value="">All statuses</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {RESULT_STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </label>
          <Button type="submit" size="md" variant="secondary">
            Search
          </Button>
        </form>
        {list ? <p className="text-sm text-charcoal-500">{list.total.toLocaleString("en-IN")} results</p> : null}
      </div>

      <AdminTable
        caption={`${race.distance} results`}
        columns={["Rank", "Bib", "Runner", "Status", "Gun time", "Net time", "Gender / group rank", "Age group", "Actions"]}
        isEmpty={!list || list.results.length === 0}
        empty={query || status ? "No results match." : "No results yet. Import the timing sheet to begin."}
      >
        {list?.results.map((r) => (
          <tr key={r.id}>
            <td className={`${td} font-bold tabular-nums`}>{r.overallRank ?? "—"}</td>
            <td className={`${td} font-mono text-xs`}>{r.bibNumber ?? "—"}</td>
            <td className={td}>
              <p className="font-semibold text-charcoal-900">{r.name || "—"}</p>
              <p className="font-mono text-xs text-charcoal-500">{r.registrationNumber}</p>
            </td>
            <td className={td}>
              <Badge tone={r.status === "FINISHED" ? "success" : r.status === "DSQ" ? "error" : "neutral"}>{r.status}</Badge>
            </td>
            <td className={`${td} tabular-nums`}>{formatRaceTime(r.gunTimeSeconds) || "—"}</td>
            <td className={`${td} tabular-nums`}>{formatRaceTime(r.netTimeSeconds) || "—"}</td>
            <td className={`${td} tabular-nums`}>
              {r.genderRank ?? "—"} / {r.categoryRank ?? "—"}
            </td>
            <td className={`${td} text-xs`}>{r.ageCategory ?? "—"}</td>
            <td className={td}>
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={() => setDialog({ kind: "edit", row: r })}>
                  Edit
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={pending}
                  onClick={() => confirmRun(`Delete the result for ${r.name || r.registrationNumber}?`, () => deleteResultAction(r.registrationNumber), "Result deleted.")}
                >
                  Delete
                </Button>
              </div>
            </td>
          </tr>
        ))}
      </AdminTable>

      {pages > 1 && list ? (
        <nav aria-label="Pages" className="flex items-center justify-between text-sm">
          {list.page > 1 ? (
            <Link className="font-semibold text-brand-red hover:underline" href={listHref(race.id, query, status, list.page - 1)}>
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-charcoal-500">
            Page {list.page} of {pages}
          </span>
          {list.page < pages ? (
            <Link className="font-semibold text-brand-red hover:underline" href={listHref(race.id, query, status, list.page + 1)}>
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}

      {dialog?.kind === "import" ? <ImportDialog race={race} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "publish" ? <PublishDialog race={race} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "edit" ? <ResultDialog row={dialog.row} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}

function PublishDialog({ race, onClose }: { race: ApiResultRace; onClose: () => void }) {
  const { run, pending } = useAdminAction();
  const firstTime = !race.release.publishedAt;
  const [notify, setNotify] = useState(firstTime);
  const [note, setNote] = useState(race.release.note ?? "");
  return (
    <Modal open onClose={onClose} title={`Publish ${race.distance} results`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => releaseResultsAction(race.id, "publish", notify, note.trim()), "Results published.", onClose);
        }}
      >
        <p className="text-sm text-charcoal-700">
          {race.results.total.toLocaleString("en-IN")} results go live on the leaderboard, in search and on certificates. Runners see their official time on their dashboard.
        </p>
        {race.results.total < race.paidRunners ? (
          <Notice tone="warning">
            {race.paidRunners - race.results.total} paid runners have no result. Import DNS rows for runners who did not start, if the timing sheet lists them.
          </Notice>
        ) : null}
        <Field htmlFor="rel-note" label="Note shown with the results (optional)" hint='For example "Provisional results. Final after 48 hours."'>
          <Textarea id="rel-note" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {firstTime ? (
          <Checkbox checked={notify} onChange={(e) => setNotify(e.target.checked)}>
            Tell the runners in this race that their result is out (in-app notification)
          </Checkbox>
        ) : null}
        <FormActions onCancel={onClose} pending={pending} submitLabel="Publish" />
      </form>
    </Modal>
  );
}

function ImportDialog({ race, onClose }: { race: ApiResultRace; onClose: () => void }) {
  const { run, pending } = useAdminAction();
  const [sheet, setSheet] = useState<(ParsedResultSheet & { fileName: string }) | null>(null);
  const [calculateRanks, setCalculateRanks] = useState(true);
  const [check, setCheck] = useState<ApiResultImportOutcome | null>(null);
  const [checking, startCheck] = useTransition();
  const [checkError, setCheckError] = useState<string | null>(null);
  const templateHref = useMemo(() => `data:text/csv;charset=utf-8,${encodeURIComponent(RESULT_TEMPLATE_CSV)}`, []);

  async function onFile(file: File | undefined) {
    setCheck(null);
    setCheckError(null);
    if (!file) return setSheet(null);
    if (file.size > 5 * 1024 * 1024) return setCheckError("The sheet must be 5 MB or smaller. Save it as CSV (not Excel).");
    const parsed = resultRowsFromCsv(await file.text());
    setSheet({ ...parsed, fileName: file.name });
  }

  function checkSheet() {
    if (!sheet || sheet.error) return;
    setCheckError(null);
    startCheck(async () => {
      const res = await importResultsAction(race.id, sheet.rows, { dryRun: true, calculateRanks });
      if (!res.success || !res.data) return setCheckError(res.error ?? "Could not check the sheet.");
      setCheck(res.data);
    });
  }

  const canImport = sheet && !sheet.error && check && check.summary.problems === 0;

  return (
    <Modal open onClose={onClose} title={`Import ${race.distance} results`} size="lg">
      <div className="space-y-4">
        <p className="text-sm text-charcoal-700">
          Upload the timing sheet as CSV. Each row needs a bib or registration number; status is FINISHED, DNF, DNS or DSQ; times as h:mm:ss. The sheet is checked first and saved all
          together, so a bad row never leaves half an import. Existing results for the same runners are replaced.{" "}
          <a className="inline-flex items-center gap-1 font-semibold text-brand-red hover:underline" href={templateHref} download="results-template.csv">
            <LuDownload className="h-3.5 w-3.5" aria-hidden /> Template
          </a>
        </p>
        <Field htmlFor="res-file" label="Timing sheet (.csv)">
          <input id="res-file" type="file" accept=".csv,text/csv" className={fileInputClass} onChange={(e) => onFile(e.target.files?.[0])} />
        </Field>
        <Checkbox checked={calculateRanks} onChange={(e) => { setCalculateRanks(e.target.checked); setCheck(null); }}>
          Work out overall, gender and age-group ranks from the times (recommended; ranks in the sheet are ignored)
        </Checkbox>

        {checkError ? <Notice tone="error">{checkError}</Notice> : null}
        {sheet?.error ? <Notice tone="error">{sheet.error}</Notice> : null}
        {sheet && !sheet.error ? (
          <div className="space-y-2">
            <p className="text-sm text-charcoal-600">
              {sheet.fileName}: {sheet.rows.length.toLocaleString("en-IN")} rows. Columns found: {sheet.columns.join(", ")}.
            </p>
            <div className="overflow-x-auto rounded-lg border border-charcoal-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-charcoal-50 text-charcoal-500">
                  <tr>
                    {["Bib", "Registration", "Status", "Gun", "Net", "Ranks"].map((h) => (
                      <th key={h} className="px-3 py-2 font-bold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-charcoal-100">
                  {sheet.rows.slice(0, 5).map((r, i) => (
                    <tr key={i}>
                      <td className="px-3 py-1.5">{r.bib ?? ""}</td>
                      <td className="px-3 py-1.5">{r.registrationNumber ?? ""}</td>
                      <td className="px-3 py-1.5">{r.status}</td>
                      <td className="px-3 py-1.5">{r.gunTime ?? ""}</td>
                      <td className="px-3 py-1.5">{r.netTime ?? ""}</td>
                      <td className="px-3 py-1.5">{[r.overallRank, r.genderRank, r.categoryRank].filter(Boolean).join(" / ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {check ? (
          check.summary.problems > 0 ? (
            <Notice tone="error" title={`${check.summary.problems} rows need fixing. Nothing was saved.`}>
              <ul className="mt-1 max-h-48 list-disc space-y-0.5 overflow-y-auto pl-5">
                {check.problems.map((p) => (
                  <li key={`${p.row}-${p.message}`}>
                    Row {p.row}: {p.message}
                  </li>
                ))}
              </ul>
              {check.summary.problems > check.problems.length ? <p className="mt-1">Only the first {check.problems.length} are listed.</p> : null}
            </Notice>
          ) : (
            <Notice tone="success">
              All {check.summary.valid.toLocaleString("en-IN")} rows are fine: {check.summary.create} new, {check.summary.update} replacing existing results.
            </Notice>
          )
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" size="md" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="button" variant="secondary" size="md" onClick={checkSheet} loading={checking} disabled={!sheet || Boolean(sheet.error) || pending}>
            Check sheet
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            loading={pending}
            disabled={!canImport || checking}
            onClick={() =>
              sheet &&
              run(
                async () => {
                  const res = await importResultsAction(race.id, sheet.rows, { dryRun: false, calculateRanks });
                  if (!res.success || !res.data) return { success: false, error: res.error };
                  if (!res.data.saved) return { success: false, error: `${res.data.summary.problems} rows need fixing. Nothing was saved.` };
                  return { success: true, message: `Imported ${res.data.summary.valid} results (${res.data.summary.create} new, ${res.data.summary.update} updated).` };
                },
                "Results imported.",
                onClose,
              )
            }
          >
            Import
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function ResultDialog({ row, onClose }: { row: ApiAdminResult | null; onClose: () => void }) {
  const { run, pending } = useAdminAction();
  const [form, setForm] = useState({
    registrationNumber: row?.registrationNumber ?? "",
    status: (row?.status ?? "FINISHED") as ApiResultStatus,
    gun: formatRaceTime(row?.gunTimeSeconds),
    net: formatRaceTime(row?.netTimeSeconds),
    overall: row?.overallRank?.toString() ?? "",
    gender: row?.genderRank?.toString() ?? "",
    category: row?.categoryRank?.toString() ?? "",
    ageCategory: row?.ageCategory ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  function rank(v: string): number | null | undefined {
    if (!v.trim()) return null;
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 ? n : undefined;
  }

  return (
    <Modal open onClose={onClose} title={row ? `Edit result: ${row.name || row.registrationNumber}` : "Add a result"} size="lg">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          const gun = parseRaceTime(form.gun);
          const net = parseRaceTime(form.net);
          if (Number.isNaN(gun) || Number.isNaN(net)) return setError("Times must look like 1:42:10 (hours:minutes:seconds).");
          const ranks = [rank(form.overall), rank(form.gender), rank(form.category)];
          if (ranks.some((r) => r === undefined)) return setError("Ranks must be whole numbers of 1 or more.");
          if (!form.registrationNumber.trim()) return setError("Enter the registration number.");
          run(
            () =>
              saveResultAction(form.registrationNumber.trim().toUpperCase(), {
                status: form.status,
                gunTimeSeconds: gun,
                netTimeSeconds: net,
                overallRank: ranks[0],
                genderRank: ranks[1],
                categoryRank: ranks[2],
                ageCategory: form.ageCategory.trim() || null,
              }),
            "Result saved. Use “Work out ranks” if the order changed.",
            onClose,
          );
        }}
      >
        {error ? <Notice tone="error">{error}</Notice> : null}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field htmlFor="r-reg" label="Registration number" required>
            <TextInput id="r-reg" value={form.registrationNumber} onChange={set("registrationNumber")} readOnly={Boolean(row)} maxLength={32} required />
          </Field>
          <Field htmlFor="r-status" label="Status" required>
            <Select id="r-status" value={form.status} onChange={set("status")}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {RESULT_STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field htmlFor="r-gun" label="Gun time" hint="h:mm:ss">
            <TextInput id="r-gun" value={form.gun} onChange={set("gun")} placeholder="1:42:10" inputMode="numeric" maxLength={10} />
          </Field>
          <Field htmlFor="r-net" label="Net (chip) time" hint="h:mm:ss">
            <TextInput id="r-net" value={form.net} onChange={set("net")} placeholder="1:41:55" inputMode="numeric" maxLength={10} />
          </Field>
          <Field htmlFor="r-overall" label="Overall rank">
            <TextInput id="r-overall" value={form.overall} onChange={set("overall")} inputMode="numeric" maxLength={6} />
          </Field>
          <Field htmlFor="r-gender" label="Gender rank">
            <TextInput id="r-gender" value={form.gender} onChange={set("gender")} inputMode="numeric" maxLength={6} />
          </Field>
          <Field htmlFor="r-cat" label="Age-group rank">
            <TextInput id="r-cat" value={form.category} onChange={set("category")} inputMode="numeric" maxLength={6} />
          </Field>
          <Field htmlFor="r-agecat" label="Age group" hint="Left empty: worked out from gender and age.">
            <TextInput id="r-agecat" value={form.ageCategory} onChange={set("ageCategory")} maxLength={24} placeholder="M 35-44" />
          </Field>
        </div>
        <FormActions onCancel={onClose} pending={pending} submitLabel="Save result" />
      </form>
    </Modal>
  );
}
