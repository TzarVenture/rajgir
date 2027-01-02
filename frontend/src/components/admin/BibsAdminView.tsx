"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  LuBell,
  LuDownload,
  LuPencil,
  LuPlus,
  LuRefreshCw,
  LuSearch,
  LuShieldBan,
  LuShieldCheck,
  LuSparkles,
  LuTrash2,
  LuUpload,
} from "react-icons/lu";
import { adminCreateNotificationAction, adminDeleteUserAction, adminSetUserStatusAction } from "@/app/actions/adminOps";
import {
  autoAllocateAllBibsAction,
  autoAllocateBibAction,
  bulkUploadBibsAction,
  createBibAction,
  deleteBibAction,
  exportBibsCsvAction,
  previewAutoAllocateBibsAction,
  updateBibAction,
} from "@/app/actions/bibs";
import { Badge, Button, Field, Modal, Notice, Select, StatCard, TextInput, Textarea } from "@/components/ui";
import type { ApiBib, ApiBibList, ApiBibStatus } from "@/lib/api";
import { downloadWorkbook } from "@/lib/spreadsheet";

const BIB_SAMPLE_ROWS = [
  { registrationNumber: "RJG-2027-10K-1001", bibNumber: "21045", rfidTag: "E20034120001" },
  { registrationNumber: "RJG-2027-10K-1002", bibNumber: "104829", rfidTag: "" },
];

const BIB_TEMPLATE_CSV = [
  "registrationNumber,bibNumber,rfidTag",
  ...BIB_SAMPLE_ROWS.map((r) => `${r.registrationNumber},${r.bibNumber},${r.rfidTag}`),
].join("\r\n");

const BIB_CODE_REGEX = /^\d{4,6}$/;

const STATUS_BADGE: Record<ApiBibStatus, { label: string; tone: "neutral" | "info" | "success" | "warning" | "error" }> = {
  AVAILABLE: { label: "In stock", tone: "neutral" },
  ASSIGNED: { label: "Assigned", tone: "info" },
  ISSUED: { label: "Issued", tone: "success" },
  LOST: { label: "Lost", tone: "error" },
  DAMAGED: { label: "Damaged", tone: "warning" },
  VOID: { label: "Void / Replaced", tone: "neutral" },
};

const ALL_STATUSES: ApiBibStatus[] = ["AVAILABLE", "ASSIGNED", "ISSUED", "LOST", "DAMAGED", "VOID"];

const ALLOWED_TRANSITIONS: Record<ApiBibStatus, ApiBibStatus[]> = {
  AVAILABLE: ["AVAILABLE", "ASSIGNED", "VOID"],
  ASSIGNED: ["ASSIGNED", "ISSUED", "LOST", "DAMAGED", "VOID"],
  ISSUED: ["ISSUED", "LOST", "DAMAGED", "VOID"],
  LOST: ["LOST"],
  DAMAGED: ["DAMAGED"],
  VOID: ["VOID"],
};

export interface RunnerBibBucketData {
  bucket: string;
  counts: { paid: number; paidMissingBib: number; unpaid: number; registered: number; unregistered: number };
  items: Array<{
    userId: string;
    registrationId: string | null;
    registrationNumber: string | null;
    name: string;
    email: string;
    phone: string | null;
    accountStatus: string;
    raceDistance: string | null;
    raceTitle: string | null;
    paymentStatus: string;
    bibNumber: string | null;
    kitCollectedAt: string | null;
    createdAt: string;
  }>;
}

type RunnerRow = RunnerBibBucketData["items"][number];

/**
 * Dedicated Admin Bib & RFID management view backed by the `bibs` table:
 * - Tab 1: Bibs & RFID (CRUD, soft-void history, 4–6 char validation, bulk upload & auto-allocate with row errors)
 * - Tab 2: Runners (Paid, Unpaid, Registered, Not Registered) with Warn/Notify, Suspend/Reactivate, and Delete actions
 */
export function BibsAdminView({
  data,
  runnersData,
  initialTab = "bibs",
  filter,
}: {
  data: ApiBibList;
  runnersData: RunnerBibBucketData | null;
  initialTab?: "bibs" | "runners";
  filter: { q?: string; status?: ApiBibStatus; raceCategoryId?: string; page: number; bucket?: string };
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ tone: "success" | "error" | "warning"; text: string } | null>(null);
  const [autoFailures, setAutoFailures] = useState<Array<{ row: number; registrationNumber: string; runnerName: string; reason: string }>>([]);

  // Add / Edit modal
  const [editing, setEditing] = useState<ApiBib | "new" | null>(null);
  const [form, setForm] = useState({
    bibNumber: "",
    rfidTag: "",
    registrationNumber: "",
    raceCategoryId: "",
    status: "ASSIGNED" as ApiBibStatus,
    notes: "",
  });

  // Void / Remove modal
  const [deleting, setDeleting] = useState<ApiBib | null>(null);

  // Bulk CSV modal
  const [bulkOpen, setBulkOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [bulkResult, setBulkResult] = useState<{
    assignedCount: number;
    skippedCount: number;
    skipped: Array<{ row: number; registrationNumber: string; runnerName: string; bibNumber: string; reason: string }>;
  } | null>(null);

  // Allocation preview modal
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewItems, setPreviewItems] = useState<
    Array<{ registrationNumber: string; runnerName: string; raceDistance: string; estimatedFinishTime: string | null; proposedBib: string | null }>
  >([]);

  // Runner oversight modals (Notify/Warn & Delete)
  const [notifyTarget, setNotifyTarget] = useState<{ runner: RunnerRow; kind: "warn" | "notify" } | null>(null);
  const [notifyTitle, setNotifyTitle] = useState("");
  const [notifyMessage, setNotifyMessage] = useState("");
  const [deleteUserTarget, setDeleteUserTarget] = useState<RunnerRow | null>(null);
  const [runnerRaceFilter, setRunnerRaceFilter] = useState<string>("all");

  const autoAssignRunner = async (r: RunnerRow) => {
    if (!r.registrationNumber) return;
    setBusy(`assign-${r.registrationNumber}`);
    setFlash(null);
    const res = await autoAllocateBibAction(r.registrationNumber);
    setBusy(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not assign bib." });
    setFlash({ tone: "success", text: `Assigned bib #${res.data?.bibNumber ?? ""} to ${r.name} (${r.raceDistance}).` });
    router.refresh();
  };

  const tab = initialTab;
  const bucket = filter.bucket ?? "paid";

  const openNew = () => {
    setForm({ bibNumber: "", rfidTag: "", registrationNumber: "", raceCategoryId: "", status: "ASSIGNED", notes: "" });
    setEditing("new");
  };

  const openEdit = (b: ApiBib) => {
    setForm({
      bibNumber: b.bibNumber,
      rfidTag: b.rfidTag ?? "",
      registrationNumber: b.registration?.registrationNumber ?? "",
      raceCategoryId: b.raceCategoryId ?? "",
      status: b.status,
      notes: b.notes ?? "",
    });
    setEditing(b);
  };

  const bibCodeValid = BIB_CODE_REGEX.test(form.bibNumber.trim().toUpperCase());

  const saveBib = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("save");
    setFlash(null);
    const bibNumber = form.bibNumber.trim().toUpperCase();
    if (!BIB_CODE_REGEX.test(bibNumber)) {
      setBusy(null);
      setFlash({ tone: "error", text: "Bib number must be 4 to 6 digits (0–9)." });
      return;
    }
    const res =
      editing === "new"
        ? await createBibAction({
            bibNumber,
            rfidTag: form.rfidTag.trim() || null,
            registrationNumber: form.registrationNumber.trim().toUpperCase() || null,
            raceCategoryId: form.raceCategoryId || null,
            status: form.registrationNumber.trim() ? form.status : "AVAILABLE",
            notes: form.notes.trim() || null,
          })
        : await updateBibAction(editing!.id, {
            bibNumber,
            rfidTag: form.rfidTag.trim() || null,
            registrationNumber: form.registrationNumber.trim().toUpperCase() || null,
            status: form.status,
            notes: form.notes.trim() || null,
          });
    setBusy(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not save bib." });
    setEditing(null);
    setFlash({ tone: "success", text: editing === "new" ? `Bib ${bibNumber} saved.` : `Bib ${bibNumber} updated.` });
    router.refresh();
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy("delete");
    const res = await deleteBibAction(deleting.id);
    setBusy(null);
    setDeleting(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not void bib." });
    setFlash({ tone: "success", text: `Bib ${deleting.bibNumber} voided (history preserved).` });
    router.refresh();
  };

  const openAllocatePreview = async () => {
    setBusy("preview");
    setFlash(null);
    const res = await previewAutoAllocateBibsAction();
    setBusy(null);
    if (!res.success || !res.data) return setFlash({ tone: "error", text: res.error ?? "Could not load allocation preview." });
    setPreviewItems(res.data.items);
    setPreviewOpen(true);
  };

  const downloadCsv = async (format: "printer" | "timing") => {
    setBusy(`export-${format}`);
    setFlash(null);
    const res = await exportBibsCsvAction(format);
    setBusy(null);
    if (!res.success || !res.data) return setFlash({ tone: "error", text: res.error ?? "Export failed." });
    const blob = new Blob([res.data.csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = res.data.filename;
    a.click();
    URL.revokeObjectURL(url);
    setFlash({ tone: "success", text: `Downloaded ${res.data.filename}.` });
  };

  const autoAllocateAll = async () => {
    setBusy("auto-all");
    setFlash(null);
    setAutoFailures([]);
    const res = await autoAllocateAllBibsAction();
    setBusy(null);
    setPreviewOpen(false);
    if (!res.success || !res.data) return setFlash({ tone: "error", text: res.error ?? "Auto-allocation failed." });
    const failures = res.data.failures ?? [];
    setAutoFailures(failures);
    setFlash({
      tone: failures.length > 0 ? "warning" : "success",
      text: res.data.message ?? "Auto-allocated missing bibs for paid runners.",
    });
    router.refresh();
  };

  const autoAllocateOne = async (b: ApiBib) => {
    const regNo = b.registration?.registrationNumber;
    if (!regNo) return;
    setBusy(b.id);
    setFlash(null);
    const res = await autoAllocateBibAction(regNo);
    setBusy(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not re-issue bib." });
    setFlash({ tone: "success", text: `New bib ${res.data?.bibNumber} assigned to ${regNo}. Previous bib marked void.` });
    router.refresh();
  };

  const submitBulk = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const items = lines
      .map((line) => {
        const parts = line.split(/[,\t]+/).map((p) => p.trim());
        return { registrationNumber: parts[0] ?? "", bibNumber: parts[1] ?? "", rfidTag: parts[2] || null };
      })
      .filter((i) => i.registrationNumber && i.bibNumber && i.registrationNumber.toLowerCase() !== "registrationnumber");
    if (items.length === 0) {
      setFlash({ tone: "error", text: "Paste at least one valid row: registrationNumber, bibNumber, rfidTag (optional)." });
      return;
    }
    setBusy("bulk");
    setBulkResult(null);
    const res = await bulkUploadBibsAction(items);
    setBusy(null);
    if (!res.success || !res.data) return setFlash({ tone: "error", text: res.error ?? "Bulk upload failed." });
    setBulkResult(res.data);
    router.refresh();
  };

  const submitNotify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifyTarget) return;
    setBusy("notify");
    const res = await adminCreateNotificationAction({
      title: notifyTitle.trim(),
      channel: "IN_APP",
      audience: notifyTarget.runner.email,
      message: notifyMessage.trim(),
      sendNow: true,
    });
    setBusy(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not send notification." });
    setNotifyTarget(null);
    setFlash({ tone: "success", text: `${notifyTarget.kind === "warn" ? "Warning" : "Notification"} sent to ${notifyTarget.runner.name}.` });
  };

  const toggleSuspend = async (runner: RunnerRow) => {
    const next = runner.accountStatus === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";
    setBusy(`suspend-${runner.userId}`);
    const res = await adminSetUserStatusAction(runner.userId, next);
    setBusy(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not update runner status." });
    setFlash({ tone: "success", text: `${runner.name} is now ${next === "SUSPENDED" ? "suspended" : "active"}.` });
    router.refresh();
  };

  const confirmDeleteUser = async () => {
    if (!deleteUserTarget) return;
    setBusy("delete-user");
    const res = await adminDeleteUserAction(deleteUserTarget.userId);
    setBusy(null);
    setDeleteUserTarget(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not delete runner account." });
    setFlash({ tone: "success", text: `Deleted account for ${deleteUserTarget.name}. Active bibs were voided.` });
    router.refresh();
  };

  const hrefFor = (patch: Partial<typeof filter> & { tab?: "bibs" | "runners" }) => {
    const p = new URLSearchParams();
    const nextTab = patch.tab ?? tab;
    if (nextTab === "bibs") p.set("tab", "inventory");
    const next = { ...filter, ...patch };
    if (next.q) p.set("q", next.q);
    if (nextTab === "bibs" && next.status) p.set("status", next.status);
    if (nextTab === "bibs" && next.raceCategoryId) p.set("race", next.raceCategoryId);
    if (nextTab === "bibs" && next.page > 1) p.set("page", String(next.page));
    if (nextTab === "runners" && next.bucket) p.set("bucket", next.bucket);
    return `/admin/bibs${p.size ? `?${p}` : ""}`;
  };

  const s = data.summary;
  const rc = runnersData?.counts;
  const statusChoices = editing && editing !== "new" ? ALLOWED_TRANSITIONS[editing.status] : ALL_STATUSES;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Total bibs" value={s.total} />
        <StatCard label="Assigned" value={s.assigned} />
        <StatCard label="Issued" value={s.issued} />
        <StatCard label="Paid, missing bib" value={s.runnersMissingBib} hint="Confirmed payments only" />
        <StatCard label="Void / Lost / Damaged" value={s.voided + s.lostOrDamaged} />
      </div>

      {/* Primary Section Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-charcoal-200 pb-3">
        <Link
          href={hrefFor({ tab: "runners", bucket })}
          className={`rounded-btn px-4 py-2 text-sm font-semibold transition ${
            tab === "runners" ? "bg-charcoal-900 text-white" : "bg-white text-charcoal-700 hover:bg-charcoal-100"
          }`}
        >
          Assign Bibs ({s.runnersMissingBib > 0 ? `${s.runnersMissingBib} pending` : rc?.paid ?? 0})
        </Link>
        <Link
          href={hrefFor({ tab: "bibs", page: 1 })}
          className={`rounded-btn px-4 py-2 text-sm font-semibold transition ${
            tab === "bibs" ? "bg-charcoal-900 text-white" : "bg-white text-charcoal-700 hover:bg-charcoal-100"
          }`}
        >
          Assigned Bibs &amp; History ({s.total})
        </Link>
      </div>

      {flash ? <Notice tone={flash.tone}>{flash.text}</Notice> : null}

      {autoFailures.length > 0 ? (
        <Notice tone="warning" title={`${autoFailures.length} paid runner(s) could not be auto-allocated`}>
          <ul className="mt-1 max-h-56 list-disc space-y-0.5 overflow-y-auto pl-4 text-xs">
            {autoFailures.map((f, i) => (
              <li key={i}>
                Row {f.row}: <strong>{f.runnerName}</strong> ({f.registrationNumber}) — {f.reason}
              </li>
            ))}
          </ul>
        </Notice>
      ) : null}

      {tab === "bibs" ? (
        <>
          <div className="flex flex-col gap-3 rounded-card border border-charcoal-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
            <form action="/admin/bibs" method="get" className="flex flex-1 flex-wrap items-center gap-2">
              {filter.status ? <input type="hidden" name="status" value={filter.status} /> : null}
              {filter.raceCategoryId ? <input type="hidden" name="race" value={filter.raceCategoryId} /> : null}
              <div className="relative min-w-[220px] flex-1">
                <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400" aria-hidden />
                <TextInput name="q" defaultValue={filter.q ?? ""} placeholder="Search bib, RFID, runner or reg no." className="pl-9" />
              </div>
              <Button type="submit" size="sm" variant="secondary">
                Search
              </Button>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={LuSparkles}
                loading={busy === "preview" || busy === "auto-all"}
                disabled={s.runnersMissingBib === 0 || Boolean(busy)}
                onClick={openAllocatePreview}
                className="whitespace-nowrap"
              >
                Preview &amp; allocate ({s.runnersMissingBib})
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={LuDownload}
                loading={busy === "export-printer"}
                disabled={Boolean(busy)}
                onClick={() => downloadCsv("printer")}
                className="whitespace-nowrap"
              >
                Printer CSV
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={LuDownload}
                loading={busy === "export-timing"}
                disabled={Boolean(busy)}
                onClick={() => downloadCsv("timing")}
                className="whitespace-nowrap"
              >
                Timing CSV
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={LuUpload}
                disabled={Boolean(busy)}
                onClick={() => {
                  setBulkResult(null);
                  setBulkOpen(true);
                }}
                className="whitespace-nowrap"
              >
                Bulk upload CSV
              </Button>
              <Button type="button" size="sm" variant="primary" icon={LuPlus} onClick={openNew} className="whitespace-nowrap">
                Add / Assign bib
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 rounded-card border border-charcoal-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-14 shrink-0 text-[11px] font-bold uppercase tracking-wide text-charcoal-500">Status</span>
              <Link
                href={hrefFor({ status: undefined, page: 1 })}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  !filter.status ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
                }`}
              >
                All
              </Link>
              {ALL_STATUSES.map((st) => (
                <Link
                  key={st}
                  href={hrefFor({ status: st, page: 1 })}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    filter.status === st ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
                  }`}
                >
                  {STATUS_BADGE[st].label}
                </Link>
              ))}
            </div>

            {data.races.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-charcoal-100 pt-2.5">
                <span className="w-14 shrink-0 text-[11px] font-bold uppercase tracking-wide text-charcoal-500">Race</span>
                <Link
                  href={hrefFor({ raceCategoryId: undefined, page: 1 })}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    !filter.raceCategoryId ? "border-brand-red bg-brand-red text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
                  }`}
                >
                  All races
                </Link>
                {data.races.map((rc) => (
                  <Link
                    key={rc.id}
                    href={hrefFor({ raceCategoryId: rc.id, page: 1 })}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      filter.raceCategoryId === rc.id
                        ? "border-brand-red bg-brand-red text-white"
                        : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
                    }`}
                  >
                    {rc.distance}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>

          <div className="overflow-x-auto rounded-card border border-charcoal-200 bg-white">
            <table className="w-full min-w-[820px] table-fixed text-left text-sm">
              <colgroup>
                <col className="w-[14%]" />
                <col className="w-[16%]" />
                <col className="w-[26%]" />
                <col className="w-[14%]" />
                <col className="w-[12%]" />
                <col className="w-[18%]" />
              </colgroup>
              <thead className="bg-charcoal-50 text-xs font-bold uppercase text-charcoal-500">
                <tr>
                  <th className="px-4 py-3">Bib</th>
                  <th className="px-4 py-3">RFID Tag</th>
                  <th className="px-4 py-3">Runner</th>
                  <th className="px-4 py-3">Race</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-charcoal-100">
                {data.bibs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-charcoal-500">
                      No bibs found. Click <strong>Auto-allocate paid</strong> or <strong>Add / Assign bib</strong> to get started.
                    </td>
                  </tr>
                ) : (
                  data.bibs.map((b) => (
                    <tr key={b.id}>
                      <td className="px-4 py-3 align-top font-mono text-sm font-bold text-charcoal-900">{b.bibNumber}</td>
                      <td className="px-4 py-3 align-top font-mono text-xs text-charcoal-600">{b.rfidTag ?? "—"}</td>
                      <td className="px-4 py-3 align-top">
                        {b.registration ? (
                          <>
                            <p className="font-semibold text-charcoal-900">
                              {b.registration.user.firstName} {b.registration.user.lastName}
                            </p>
                            <p className="text-xs text-charcoal-500">{b.registration.registrationNumber}</p>
                          </>
                        ) : (
                          <span className="text-xs text-charcoal-400">Unassigned (stock)</span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-xs text-charcoal-700">{b.raceCategory ? b.raceCategory.distance : "—"}</td>
                      <td className="px-4 py-3 align-top">
                        <Badge tone={STATUS_BADGE[b.status].tone}>{STATUS_BADGE[b.status].label}</Badge>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {b.registration && (b.status === "ASSIGNED" || b.status === "ISSUED") ? (
                            <Button
                              size="sm"
                              variant="tertiary"
                              icon={LuRefreshCw}
                              loading={busy === b.id}
                              onClick={() => autoAllocateOne(b)}
                              title="Auto re-issue new bib (overrides existing)"
                              aria-label={`Re-issue bib for ${b.registration.registrationNumber}`}
                            />
                          ) : null}
                          <Button size="sm" variant="tertiary" icon={LuPencil} onClick={() => openEdit(b)} aria-label={`Edit bib ${b.bibNumber}`} />
                          {b.status !== "VOID" ? (
                            <Button
                              size="sm"
                              variant="tertiary"
                              icon={LuTrash2}
                              onClick={() => setDeleting(b)}
                              aria-label={`Void bib ${b.bibNumber}`}
                            />
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {data.totalPages > 1 ? (
            <div className="flex items-center justify-between text-sm text-charcoal-600">
              <span>
                Page {data.page} of {data.totalPages} ({data.total} total)
              </span>
              <div className="flex gap-2">
                {data.page > 1 ? (
                  <Link href={hrefFor({ page: data.page - 1 })} className="rounded-btn border border-charcoal-200 bg-white px-3 py-1.5 font-semibold hover:border-charcoal-400">
                    ← Previous
                  </Link>
                ) : null}
                {data.page < data.totalPages ? (
                  <Link href={hrefFor({ page: data.page + 1 })} className="rounded-btn border border-charcoal-200 bg-white px-3 py-1.5 font-semibold hover:border-charcoal-400">
                    Next →
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}
        </>
      ) : (
        /* Runners oversight tab */
        <div className="space-y-4">
          <div className="flex flex-col gap-2.5 rounded-card border border-charcoal-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-14 shrink-0 text-[11px] font-bold uppercase tracking-wide text-charcoal-500">Status</span>
              {(
                [
                  ["paid", `Paid (${rc?.paid ?? 0})`],
                  ["unpaid", `Unpaid / Pending (${rc?.unpaid ?? 0})`],
                  ["registered", `All Registered (${rc?.registered ?? 0})`],
                  ["unregistered", `Not Registered (${rc?.unregistered ?? 0})`],
                ] as const
              ).map(([key, label]) => (
                <Link
                  key={key}
                  href={hrefFor({ tab: "runners", bucket: key })}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    bucket === key ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
                  }`}
                >
                  {label}
                </Link>
              ))}
            </div>

            {bucket !== "unregistered" && data.races.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-charcoal-100 pt-2.5">
                <span className="w-14 shrink-0 text-[11px] font-bold uppercase tracking-wide text-charcoal-500">Race</span>
                <button
                  type="button"
                  onClick={() => setRunnerRaceFilter("all")}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    runnerRaceFilter === "all"
                      ? "border-brand-red bg-brand-red text-white"
                      : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
                  }`}
                >
                  All races
                </button>
                {data.races.map((race) => (
                  <button
                    key={race.id}
                    type="button"
                    onClick={() => setRunnerRaceFilter(race.distance)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      runnerRaceFilter === race.distance
                        ? "border-brand-red bg-brand-red text-white"
                        : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
                    }`}
                  >
                    {race.distance}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="overflow-x-auto rounded-card border border-charcoal-200 bg-white">
            <table className="w-full min-w-[860px] table-fixed text-left text-sm">
              <colgroup>
                <col className="w-[22%]" />
                <col className="w-[17%]" />
                <col className="w-[11%]" />
                <col className="w-[11%]" />
                <col className="w-[9%]" />
                <col className="w-[30%]" />
              </colgroup>
              <thead className="bg-charcoal-50 text-xs font-bold uppercase text-charcoal-500">
                <tr>
                  <th className="px-4 py-3">Runner</th>
                  <th className="px-4 py-3">Registration</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Bib</th>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-charcoal-100">
                {(() => {
                  const filtered = (runnersData?.items ?? []).filter(
                    (r) => bucket === "unregistered" || runnerRaceFilter === "all" || r.raceDistance === runnerRaceFilter,
                  );
                  if (filtered.length === 0) {
                    return (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-charcoal-500">
                          No runners in this group{runnerRaceFilter !== "all" ? ` for ${runnerRaceFilter}` : ""}.
                        </td>
                      </tr>
                    );
                  }
                  return filtered.map((r) => {
                    const paid = r.paymentStatus === "CONFIRMED" || r.paymentStatus === "PAID";
                    return (
                    <tr key={`${r.userId}-${r.registrationId ?? "none"}`}>
                      <td className="px-4 py-3 align-top">
                        <p className="font-semibold text-charcoal-900">{r.name}</p>
                        <p className="text-xs text-charcoal-500">
                          {r.email}
                          {r.phone ? ` · ${r.phone}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3 align-top text-xs">
                        {r.registrationNumber ? (
                          <>
                            <p className="font-mono font-semibold text-charcoal-900">{r.registrationNumber}</p>
                            <p className="text-charcoal-500">{r.raceDistance}</p>
                          </>
                        ) : (
                          <span className="text-charcoal-400">Not registered</span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <Badge
                          tone={paid ? "success" : r.paymentStatus === "NONE" ? "neutral" : "warning"}
                        >
                          {r.paymentStatus === "NONE" ? "None" : r.paymentStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 align-top font-mono text-xs font-bold">
                        {r.bibNumber ? <Badge tone="info">{r.bibNumber}</Badge> : <span className="text-charcoal-400">—</span>}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <Badge tone={r.accountStatus === "SUSPENDED" ? "error" : "success"}>
                          {r.accountStatus === "SUSPENDED" ? "Suspended" : "Active"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {paid && r.registrationNumber ? (
                            <Button
                              size="sm"
                              variant={r.bibNumber ? "secondary" : "primary"}
                              icon={LuSparkles}
                              loading={busy === `assign-${r.registrationNumber}`}
                              onClick={() => autoAssignRunner(r)}
                              title="Assign next sequential bib in this race's range"
                            >
                              {r.bibNumber ? "Re-issue" : "Assign bib"}
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="tertiary"
                            icon={LuBell}
                            onClick={() => {
                              setNotifyTarget({ runner: r, kind: "notify" });
                              setNotifyTitle(paid ? "Update about your race bib" : "Complete your Rajgir Marathon registration");
                              setNotifyMessage("");
                            }}
                            title="Send notification or warning"
                          >
                            Notify
                          </Button>
                          <Button
                            size="sm"
                            variant="tertiary"
                            icon={r.accountStatus === "SUSPENDED" ? LuShieldCheck : LuShieldBan}
                            loading={busy === `suspend-${r.userId}`}
                            onClick={() => toggleSuspend(r)}
                            title={r.accountStatus === "SUSPENDED" ? "Reactivate account" : "Suspend account"}
                          >
                            {r.accountStatus === "SUSPENDED" ? "Activate" : "Suspend"}
                          </Button>
                          <Button
                            size="sm"
                            variant="tertiary"
                            icon={LuTrash2}
                            onClick={() => setDeleteUserTarget(r)}
                            aria-label={`Delete ${r.name}`}
                          />
                        </div>
                      </td>
                    </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      <Modal open={editing !== null} onClose={() => !busy && setEditing(null)} title={editing === "new" ? "Add or assign bib" : `Edit bib ${editing?.bibNumber}`}>
        <form onSubmit={saveBib} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field htmlFor="bib-code" label="Bib number (4–6 digits)" required hint="Manual 4–6 digit bib (use Auto-allocate paid for sequential race ranges)">
              <TextInput
                id="bib-code"
                inputMode="numeric"
                value={form.bibNumber}
                onChange={(e) => setForm((f) => ({ ...f, bibNumber: e.target.value.replace(/\D/g, "").slice(0, 6) }))}
                maxLength={6}
                required
                placeholder="e.g. 21045"
                className="font-mono tracking-wider"
              />
              {form.bibNumber.length > 0 && !bibCodeValid ? (
                <p className="mt-1 text-xs font-medium text-red-700" role="alert">
                  Enter 4 to 6 digits (currently {form.bibNumber.length}).
                </p>
              ) : null}
            </Field>
            <Field htmlFor="bib-rfid" label="RFID tag (optional)">
              <TextInput id="bib-rfid" value={form.rfidTag} onChange={(e) => setForm((f) => ({ ...f, rfidTag: e.target.value }))} maxLength={64} placeholder="E2003412..." />
            </Field>
            <Field htmlFor="bib-reg" label="Registration number (optional)" hint="Paid runners only. Overrides existing bib.">
              <TextInput id="bib-reg" value={form.registrationNumber} onChange={(e) => setForm((f) => ({ ...f, registrationNumber: e.target.value.toUpperCase() }))} maxLength={32} placeholder="RJG-2027-10K-1042" />
            </Field>
            <Field htmlFor="bib-status" label="Status">
              <Select id="bib-status" value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as ApiBibStatus }))}>
                {statusChoices.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_BADGE[st].label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {editing === "new" ? (
            <Field htmlFor="bib-race" label="Race category (optional)">
              <Select id="bib-race" value={form.raceCategoryId} onChange={(e) => setForm((f) => ({ ...f, raceCategoryId: e.target.value }))}>
                <option value="">Auto from runner / any</option>
                {data.races.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.distance} · {r.title}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field htmlFor="bib-notes" label="Notes (optional)">
            <Textarea id="bib-notes" rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} maxLength={300} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={Boolean(busy)} onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy === "save"} disabled={!bibCodeValid}>
              Save bib
            </Button>
          </div>
        </form>
      </Modal>

      {/* Bulk CSV Modal */}
      <Modal open={bulkOpen} onClose={() => !busy && setBulkOpen(false)} title="Bulk upload manual bibs" size="lg">
        <form onSubmit={submitBulk} className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="min-w-0 flex-1 text-xs text-charcoal-600">
              Paste one row per line: <code>registrationNumber, bibNumber, rfidTag (optional)</code>. Bib numbers must be 4 to 6 digits (0–9). Paid runners only; overrides existing bibs.
            </p>
            <div className="flex shrink-0 flex-wrap gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={LuDownload}
                onClick={() => void downloadWorkbook([{ name: "Bibs Template", rows: BIB_SAMPLE_ROWS }], "bibs-upload-template.xlsx")}
              >
                Sample Excel (.xlsx)
              </Button>
              <a
                href={`data:text/csv;charset=utf-8,${encodeURIComponent(BIB_TEMPLATE_CSV)}`}
                download="bibs-upload-template.csv"
                className="inline-flex items-center gap-1 rounded-btn border border-charcoal-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-charcoal-700 hover:border-brand-red hover:text-brand-red"
              >
                <LuDownload className="h-3.5 w-3.5" aria-hidden /> Sample CSV
              </a>
            </div>
          </div>
          <Textarea
            rows={8}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={"RJG-2027-10K-1001, 21045, E20034120001\nRJG-2027-10K-1002, 104829"}
            className="font-mono text-xs"
          />
          {bulkResult ? (
            <Notice tone={bulkResult.skippedCount > 0 ? "warning" : "success"} title={`${bulkResult.assignedCount} assigned · ${bulkResult.skippedCount} skipped`}>
              {bulkResult.skipped.length > 0 ? (
                <ul className="mt-1 max-h-56 list-disc space-y-0.5 overflow-y-auto pl-4 text-xs">
                  {bulkResult.skipped.map((sk, i) => (
                    <li key={i}>
                      Row {sk.row}: <strong>{sk.runnerName}</strong> ({sk.registrationNumber}, bib <code>{sk.bibNumber}</code>) — {sk.reason}
                    </li>
                  ))}
                </ul>
              ) : (
                "All rows saved successfully."
              )}
            </Notice>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={Boolean(busy)} onClick={() => setBulkOpen(false)}>
              Close
            </Button>
            <Button type="submit" icon={LuUpload} loading={busy === "bulk"}>
              Upload &amp; assign
            </Button>
          </div>
        </form>
      </Modal>

      {/* Allocation preview modal */}
      <Modal
        open={previewOpen}
        onClose={() => !busy && setPreviewOpen(false)}
        title={`Preview bib allocation (${previewItems.length} paid runners)`}
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={Boolean(busy)} onClick={() => setPreviewOpen(false)}>
              Cancel
            </Button>
            <Button type="button" icon={LuSparkles} loading={busy === "auto-all"} disabled={previewItems.length === 0} onClick={autoAllocateAll}>
              Confirm &amp; allocate all
            </Button>
          </div>
        }
      >
        <p className="mb-3 text-xs text-charcoal-600">
          Ordered by race category and expected finish time (fastest first; blank times last). Each runner receives the next sequential number in their race&apos;s block.
        </p>
        <div className="max-h-72 overflow-y-auto rounded-btn border border-charcoal-200">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-charcoal-50 font-bold uppercase text-charcoal-500">
              <tr>
                <th className="px-3 py-2">Runner</th>
                <th className="px-3 py-2">Race</th>
                <th className="px-3 py-2">Finish time</th>
                <th className="px-3 py-2">Proposed bib</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100">
              {previewItems.map((it) => (
                <tr key={it.registrationNumber}>
                  <td className="px-3 py-2">
                    <span className="font-semibold text-charcoal-900">{it.runnerName}</span>
                    <span className="ml-1.5 font-mono text-charcoal-500">{it.registrationNumber}</span>
                  </td>
                  <td className="px-3 py-2">{it.raceDistance}</td>
                  <td className="px-3 py-2 font-mono">{it.estimatedFinishTime || "—"}</td>
                  <td className="px-3 py-2 font-mono font-bold">
                    {it.proposedBib ? <Badge tone="info">{it.proposedBib}</Badge> : <Badge tone="error">Range full</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>

      {/* Void confirmation modal */}
      <Modal
        open={deleting !== null}
        onClose={() => !busy && setDeleting(null)}
        title={`Void bib ${deleting?.bibNumber}?`}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={Boolean(busy)} onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button type="button" loading={busy === "delete"} onClick={confirmDelete}>
              Yes, void bib
            </Button>
          </div>
        }
      >
        <p className="text-sm text-charcoal-700">
          This marks bib <strong>{deleting?.bibNumber}</strong> as <strong>VOID</strong> (preserving audit history)
          {deleting?.registration ? ` and unassigns it from ${deleting.registration.registrationNumber}` : ""}.
        </p>
      </Modal>

      {/* Notify / Warn runner modal */}
      <Modal
        open={notifyTarget !== null}
        onClose={() => !busy && setNotifyTarget(null)}
        title={`Notify ${notifyTarget?.runner.name ?? ""}`}
      >
        <form onSubmit={submitNotify} className="space-y-3">
          <Field htmlFor="bib-notify-title" label="Title" required>
            <TextInput id="bib-notify-title" value={notifyTitle} onChange={(e) => setNotifyTitle(e.target.value)} required maxLength={120} />
          </Field>
          <Field htmlFor="bib-notify-msg" label="Message" required>
            <Textarea id="bib-notify-msg" rows={4} value={notifyMessage} onChange={(e) => setNotifyMessage(e.target.value)} required maxLength={500} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={Boolean(busy)} onClick={() => setNotifyTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy === "notify"}>
              Send notification
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete runner account confirmation */}
      <Modal
        open={deleteUserTarget !== null}
        onClose={() => !busy && setDeleteUserTarget(null)}
        title={`Delete ${deleteUserTarget?.name ?? ""}?`}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={Boolean(busy)} onClick={() => setDeleteUserTarget(null)}>
              Cancel
            </Button>
            <Button type="button" loading={busy === "delete-user"} onClick={confirmDeleteUser}>
              Yes, delete account
            </Button>
          </div>
        }
      >
        <p className="text-sm text-charcoal-700">
          This permanently deletes the runner account <strong>{deleteUserTarget?.email}</strong>. Any active bibs assigned to this runner will be marked <strong>VOID</strong> to preserve bib history.
        </p>
      </Modal>
    </div>
  );
}
