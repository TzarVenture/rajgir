"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { downloadWorkbook, readSpreadsheetRows } from "@/lib/spreadsheet";
import { Avatar } from "@/components/profile/Avatar";
import {
  LuCheck,
  LuCopy,
  LuDownload,
  LuEye,
  LuEyeOff,
  LuFileSpreadsheet,
  LuPencil,
  LuPlus,
  LuSend,
  LuShieldAlert,
  LuTrash2,
  LuUpload,
  LuUsers,
  LuWandSparkles,
} from "react-icons/lu";
import {
  addManagedRunnerAction,
  bulkAddManagedRunnersAction,
  deleteManagedRunnerAction,
  submitQuotaAppealAction,
  updateManagedRunnerAction,
} from "@/app/actions/groupOps";
import type { ApiGroupDashboard, ApiManagedRunner, ApiManagedRunnerInput } from "@/lib/api";
import type { RaceCategoryView } from "@/lib/raceCategory";
import { Badge, Button, Field, Modal, Notice, Select, TextInput, Textarea } from "@/components/ui";

const GENDERS = ["Male", "Female", "Other"];
const BLOOD_GROUPS = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];
const TSHIRT_SIZES = ["XS", "S", "M", "L", "XL", "XXL"];

const SOURCE_LABELS: Record<ApiManagedRunner["registrationSource"], string> = {
  SELF_REGISTERED: "Self Registered",
  SCHOOL_REGISTERED: "School Registered",
  CORPORATE_REGISTERED: "Corporate Registered",
  TEAM_REGISTERED: "Team Registered",
};

function generateStrongPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "@#$!";
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)];
  const chars = [
    pick(upper),
    pick(lower),
    pick(digits),
    pick(symbols),
    pick(upper),
    pick(lower),
    pick(digits),
    pick(lower),
    pick(digits),
    pick(upper),
  ];
  return chars.sort(() => Math.random() - 0.5).join("");
}

function normalizeDateString(raw: unknown): string {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    // Convert Excel serial date (days since 1899-12-30) to YYYY-MM-DD
    const ms = Math.round((raw - 25569) * 86_400_000);
    const dt = new Date(ms);
    if (!isNaN(dt.getTime())) {
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
      const d = String(dt.getUTCDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
  }
  return String(raw ?? "").trim();
}

export function GroupRosterManager({
  initial,
  memberLabel,
  defaultRelation,
  categories,
}: {
  initial: ApiGroupDashboard;
  memberLabel: string;
  defaultRelation: string;
  /** Open race categories from the race_categories table (admin console > Events), loaded by the page. */
  categories: RaceCategoryView[];
}) {
  const router = useRouter();
  const [runners, setRunners] = useState<ApiManagedRunner[]>(initial.runners);
  const [quota, setQuota] = useState(initial.quota);
  // Categories a runner can be added to (open, inside the registration window and not full); the
  // server re-checks age, capacity and the window on every add and edit.
  const availableDistances = categories.filter((c) => c.bookable).map((c) => c.distance);
  const timedDistances = new Set(categories.filter((c) => c.isTimed).map((c) => c.distance));
  const categoryLabel = (distance: string) => {
    const c = categories.find((x) => x.distance === distance);
    return c ? `${c.distance} · ${c.title} · ₹${c.fee.toLocaleString("en-IN")} · ${c.minAge}+` : distance;
  };
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");

  const defaultCity = String(initial.profile.city ?? "Rajgir");
  const defaultState = String(initial.profile.state ?? "Bihar");
  const defaultPincode = String(initial.profile.pincode ?? "803116");

  const makeEmptyForm = (): ApiManagedRunnerInput => ({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    password: "",
    categoryDistance: "",
    dateOfBirth: "",
    gender: "Male",
    bloodGroup: "O+",
    tshirtSize: "M",
    bibName: "",
    emergencyName: "",
    emergencyRelation: defaultRelation,
    emergencyPhone: "",
    medicalNotes: "",
    city: defaultCity,
    state: defaultState,
    pincode: defaultPincode,
    estimatedFinishTime: "",
  });

  // Manual Add Modal
  const [manualOpen, setManualOpen] = useState(false);
  const [form, setForm] = useState<ApiManagedRunnerInput>(makeEmptyForm);
  const [manualError, setManualError] = useState("");
  const [manualPending, startManualTransition] = useTransition();

  // Edit Runner Modal
  const [editTarget, setEditTarget] = useState<ApiManagedRunner | null>(null);
  const [editForm, setEditForm] = useState<Partial<ApiManagedRunnerInput>>({});
  const [editError, setEditError] = useState("");
  const [editPending, startEditTransition] = useTransition();

  // Delete Runner Modal
  const [deleteTarget, setDeleteTarget] = useState<ApiManagedRunner | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [deletePending, startDeleteTransition] = useTransition();

  // CSV / Excel Import Modal
  const [importOpen, setImportOpen] = useState(false);
  const [parsedRows, setParsedRows] = useState<ApiManagedRunnerInput[]>([]);
  const [fileName, setFileName] = useState("");
  const [importError, setImportError] = useState("");
  const [importSuccess, setImportSuccess] = useState("");
  const [importPending, startImportTransition] = useTransition();

  // Appeal Modal
  const [appealOpen, setAppealOpen] = useState(false);
  const [appealQuota, setAppealQuota] = useState(String(Math.max(100, quota.maxRunnerQuota + 50)));
  const [appealReason, setAppealReason] = useState("");
  const [appealError, setAppealError] = useState("");
  const [appealPending, startAppealTransition] = useTransition();

  const atLimit = quota.used >= quota.maxRunnerQuota;
  const pct = Math.min(100, Math.round((quota.used / Math.max(1, quota.maxRunnerQuota)) * 100));

  const copyPassword = async (userId: string, pwd: string) => {
    try {
      await navigator.clipboard.writeText(pwd);
      setCopiedId(userId);
      setTimeout(() => setCopiedId((cur) => (cur === userId ? null : cur)), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setManualError("");
    if (!form.password || form.password.trim().length < 8) {
      setManualError("Password is required (at least 8 characters). Enter one or click Auto-Generate.");
      return;
    }
    const payload: ApiManagedRunnerInput = {
      ...form,
      categoryDistance: undefined,
      bibName: (form.bibName.trim() || form.firstName.trim()).toUpperCase().slice(0, 20),
      estimatedFinishTime: form.categoryDistance && timedDistances.has(form.categoryDistance) ? form.estimatedFinishTime?.trim() || undefined : undefined,
    };
    startManualTransition(async () => {
      const res = await addManagedRunnerAction(payload);
      if (!res.success || !res.data) {
        setManualError(res.error ?? "Failed to add runner.");
        return;
      }
      setRunners((prev) => [...res.data!.runners, ...prev]);
      setQuota((q) => ({
        ...q,
        used: q.used + res.data!.count,
        remaining: Math.max(0, q.maxRunnerQuota - (q.used + res.data!.count)),
      }));
      setForm(makeEmptyForm());
      setManualOpen(false);
      router.refresh();
    });
  };

  const openEditModal = (r: ApiManagedRunner) => {
    setEditError("");
    setEditTarget(r);
    setEditForm({
      firstName: r.firstName,
      lastName: r.lastName,
      phone: r.phone ?? "",
      categoryDistance: r.distance,
      dateOfBirth: r.dateOfBirth ? r.dateOfBirth.slice(0, 10) : "",
      gender: r.gender,
      bloodGroup: r.bloodGroup,
      tshirtSize: r.tshirtSize,
      bibName: r.bibName,
      emergencyName: r.emergencyName,
      emergencyRelation: r.emergencyRelation,
      emergencyPhone: r.emergencyPhone,
      medicalNotes: r.medicalNotes ?? "",
      city: r.city ?? defaultCity,
      state: r.state ?? defaultState,
      pincode: r.pincode ?? defaultPincode,
      estimatedFinishTime: r.estimatedFinishTime ?? "",
    });
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setEditError("");
    startEditTransition(async () => {
      const res = await updateManagedRunnerAction(editTarget.userId, editForm);
      if (!res.success || !res.data) {
        setEditError(res.error ?? "Could not update runner.");
        return;
      }
      setRunners((prev) => prev.map((item) => (item.userId === editTarget.userId ? res.data!.runner : item)));
      setEditTarget(null);
      router.refresh();
    });
  };

  const handleDeleteRunner = (r: ApiManagedRunner) => {
    if (r.bibNumber || r.kitCollectedAt) return;
    setDeleteError("");
    setDeleteTarget(r);
  };

  const confirmDeleteRunner = () => {
    if (!deleteTarget) return;
    setDeleteError("");
    setActionError("");
    const target = deleteTarget;
    startDeleteTransition(async () => {
      const res = await deleteManagedRunnerAction(target.userId);
      if (!res.success) {
        setDeleteError(res.error ?? "Could not delete runner.");
        return;
      }
      setRunners((prev) => prev.filter((item) => item.userId !== target.userId));
      setQuota((q) => ({
        ...q,
        used: Math.max(0, q.used - 1),
        remaining: q.maxRunnerQuota - Math.max(0, q.used - 1),
      }));
      setDeleteTarget(null);
      router.refresh();
    });
  };

  const handleDownloadTemplate = () => {
    const sample = [
      {
        firstName: "Aarav",
        lastName: "Kumar",
        email: "aarav.kumar@example.com",
        phone: "9876543210",
        password: "Rjg@8492Km",
        categoryDistance: availableDistances[0] ?? "10 KM",
        dateOfBirth: "2004-05-14",
        gender: "Male",
        bibName: "AARAV K",
        bloodGroup: "O+",
        tshirtSize: "M",
        emergencyName: "Sunita Devi",
        emergencyRelation: defaultRelation,
        emergencyPhone: "9876543211",
        medicalNotes: "",
        city: defaultCity,
        state: defaultState,
        pincode: defaultPincode,
        estimatedFinishTime: "0:58",
      },
    ];
    void downloadWorkbook([{ name: "Runners", rows: sample }], `rajgir_marathon_${memberLabel.toLowerCase()}_template.xlsx`);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError("");
    setImportSuccess("");
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);

    try {
      const raw = await readSpreadsheetRows(file);

      if (raw.length === 0) {
        setImportError("The uploaded file contains 0 rows.");
        setParsedRows([]);
        return;
      }

      const mapped: ApiManagedRunnerInput[] = raw.map((row) => {
        const fn = String(row.firstName ?? row["First Name"] ?? row.first_name ?? "").trim();
        return {
          firstName: fn,
          lastName: String(row.lastName ?? row["Last Name"] ?? row.last_name ?? "").trim(),
          email: String(row.email ?? row["Email"] ?? "").trim(),
          phone: String(row.phone ?? row["Phone"] ?? row["Mobile"] ?? "").trim(),
          password: String(row.password ?? row["Password"] ?? "").trim(),
          // No guessing: a row without a distance is rejected by the server with the list of open categories.
          categoryDistance: String(row.categoryDistance ?? row["Distance"] ?? row.distance ?? "").trim(),
          dateOfBirth: normalizeDateString(row.dateOfBirth ?? row["DOB"] ?? row.dob ?? ""),
          gender: String(row.gender ?? row["Gender"] ?? "Male").trim(),
          bibName: String(row.bibName ?? row["Bib Name"] ?? fn).trim().toUpperCase().slice(0, 20),
          bloodGroup: String(row.bloodGroup ?? row["Blood Group"] ?? "O+").trim(),
          tshirtSize: String(row.tshirtSize ?? row["T-Shirt Size"] ?? "M").trim().toUpperCase(),
          emergencyName: String(row.emergencyName ?? row["Emergency Name"] ?? "").trim(),
          emergencyRelation: String(row.emergencyRelation ?? row["Emergency Relation"] ?? defaultRelation).trim(),
          emergencyPhone: String(row.emergencyPhone ?? row["Emergency Phone"] ?? "").trim(),
          medicalNotes: String(row.medicalNotes ?? row["Medical Notes"] ?? "").trim() || undefined,
          city: String(row.city ?? row["City"] ?? defaultCity).trim(),
          state: String(row.state ?? row["State"] ?? defaultState).trim(),
          pincode: String(row.pincode ?? row["Pincode"] ?? defaultPincode).trim(),
          estimatedFinishTime: String(row.estimatedFinishTime ?? row["Estimated Finish"] ?? "").trim() || undefined,
        };
      });

      setParsedRows(mapped);
    } catch {
      setImportError("Could not read file. Please upload a valid .xlsx or .csv file.");
      setParsedRows([]);
    }
  };

  const emptyPwdCount = parsedRows.filter((r) => !r.password || r.password.length < 8).length;

  const handleAutoFillBulkPasswords = () => {
    setParsedRows((prev) =>
      prev.map((row) => ({
        ...row,
        password: row.password && row.password.length >= 8 ? row.password : generateStrongPassword(),
      }))
    );
  };

  const handleBulkSubmit = () => {
    setImportError("");
    setImportSuccess("");
    if (emptyPwdCount > 0) {
      setImportError(`${emptyPwdCount} row(s) are missing a valid password (min 8 chars). Fill them in your sheet or click "Auto-fill empty passwords".`);
      return;
    }
    startImportTransition(async () => {
      const res = await bulkAddManagedRunnersAction(parsedRows);
      if (!res.success || !res.data) {
        setImportError(res.error ?? "Bulk upload failed.");
        return;
      }
      const { count, runners: imported, skipped = 0, errors = [] } = res.data;
      if (imported.length > 0) {
        setRunners((prev) => [...imported, ...prev]);
        setQuota((q) => ({
          ...q,
          used: q.used + count,
          remaining: Math.max(0, q.maxRunnerQuota - (q.used + count)),
        }));
      }
      if (skipped > 0 && errors.length > 0) {
        const preview = errors
          .slice(0, 5)
          .map((er) => `Row ${er.row} (${er.email}): ${er.reason}`)
          .join(" | ");
        const more = errors.length > 5 ? ` (+${errors.length - 5} more)` : "";
        setImportError(`Skipped ${skipped} row(s): ${preview}${more}`);
      }
      if (count > 0) {
        setImportSuccess(
          skipped > 0
            ? `Imported ${count} valid ${memberLabel.toLowerCase()}(s). ${skipped} invalid row(s) were skipped — see details above.`
            : `Successfully registered ${count} ${memberLabel.toLowerCase()}(s) with login accounts!`,
        );
      }
      setParsedRows([]);
      setFileName("");
      router.refresh();
    });
  };

  const handleAppealSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppealError("");
    const num = Number(appealQuota);
    if (!Number.isFinite(num) || num <= quota.maxRunnerQuota) {
      setAppealError(`Please request more than your current limit (${quota.maxRunnerQuota}).`);
      return;
    }
    startAppealTransition(async () => {
      const res = await submitQuotaAppealAction({ requestedQuota: num, reason: appealReason });
      if (!res.success) {
        setAppealError(res.error ?? "Failed to submit appeal.");
        return;
      }
      setQuota((q) => ({
        ...q,
        appealStatus: "PENDING",
        appealRequestedQuota: num,
        appealReason,
      }));
      setAppealOpen(false);
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      {/* Quota Meter & Actions */}
      <section className="rounded-card border border-charcoal-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <LuUsers className="h-5 w-5 shrink-0 text-brand-red" aria-hidden />
              <h3 className="text-base font-extrabold text-charcoal-900">
                {memberLabel} Runner Quota ({quota.used} / {quota.maxRunnerQuota})
              </h3>
              {quota.appealStatus === "PENDING" && <Badge tone="warning">Appeal Pending ({quota.appealRequestedQuota})</Badge>}
              {quota.appealStatus === "APPROVED" && <Badge tone="success">Quota Upgraded</Badge>}
            </div>
            <p className="text-sm text-charcoal-600">
              Registered {memberLabel.toLowerCase()}s receive individual runner logins, Bib numbers, and QR registration passes.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
            <Button
              type="button"
              variant="primary"
              icon={LuPlus}
              disabled={atLimit}
              onClick={() => {
                setForm(makeEmptyForm());
                setManualOpen(true);
              }}
            >
              Add {memberLabel}
            </Button>
            <Button
              type="button"
              variant="secondary"
              icon={LuUpload}
              disabled={atLimit}
              onClick={() => setImportOpen(true)}
            >
              Upload CSV / Excel
            </Button>
            <Button type="button" variant="secondary" icon={LuSend} onClick={() => setAppealOpen(true)}>
              Appeal for 50+ Limit
            </Button>
          </div>
        </div>

        <div className="mt-4">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-charcoal-100">
            <div
              className={`h-full rounded-full transition-all ${atLimit ? "bg-brand-red" : "bg-emerald-600"}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-charcoal-500">
            <span>{quota.remaining} slots remaining before Admin appeal required</span>
            <span>{pct}% used</span>
          </div>
        </div>

        {atLimit && (
          <Notice tone="warning" className="mt-4">
            <LuShieldAlert className="mr-1.5 inline h-4 w-4" />
            You have reached your limit of {quota.maxRunnerQuota} runners. Click{" "}
            <strong>Appeal for 50+ Limit</strong> to request additional slots from Admin.
          </Notice>
        )}
      </section>

      {actionError && <Notice tone="error">{actionError}</Notice>}

      {/* Roster List & Table */}
      <section className="rounded-card border border-charcoal-200 bg-white overflow-hidden">
        <div className="border-b border-charcoal-200 px-4 py-4 sm:px-5 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-extrabold text-charcoal-900">
            Registered {memberLabel}s ({runners.length})
          </h3>
          <Button type="button" variant="secondary" size="sm" icon={LuDownload} onClick={handleDownloadTemplate}>
            Excel Template
          </Button>
        </div>

        {runners.length === 0 ? (
          <div className="p-8 text-center text-sm text-charcoal-500">
            No {memberLabel.toLowerCase()}s added yet. Use <strong>Add {memberLabel}</strong> or{" "}
            <strong>Upload CSV / Excel</strong> to register participants.
          </div>
        ) : (
          <>
            {/* Mobile card view */}
            <div className="divide-y divide-charcoal-100 md:hidden">
              {runners.map((r) => {
                const locked = Boolean(r.bibNumber || r.kitCollectedAt);
                const revealed = Boolean(revealedIds[r.userId]);
                return (
                  <div key={r.id} className="space-y-2 p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-charcoal-900">{r.registrationNumber}</span>
                      <Badge tone="success">{r.paymentStatus ?? "CONFIRMED"}</Badge>
                    </div>
                    <div className="flex items-start gap-3">
                      <Avatar name={r.fullName} src={r.avatarUrl} size="xs" />
                      <div className="min-w-0">
                        <p className="font-bold text-charcoal-900">{r.fullName}</p>
                        <p className="break-all text-xs text-charcoal-500">
                          {r.email} {r.phone ? `• ${r.phone}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-charcoal-700">
                      <span className="font-semibold">{r.distance}</span>
                      <span>• {r.ageOnRaceDay} yrs</span>
                      <span>• Bib: {r.bibName} ({r.tshirtSize})</span>
                    </div>
                    <div className="pt-1">
                      {r.passwordChangedAt || !r.initialTempPassword ? (
                        <Badge tone="success">Password Reset by Runner</Badge>
                      ) : (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono rounded bg-charcoal-100 px-2 py-0.5">
                            {revealed ? r.initialTempPassword : "••••••••"}
                          </span>
                          <button
                            type="button"
                            onClick={() => setRevealedIds((p) => ({ ...p, [r.userId]: !p[r.userId] }))}
                            className="text-charcoal-600 hover:text-charcoal-900"
                            aria-label="Toggle password"
                          >
                            {revealed ? <LuEyeOff className="h-4 w-4" /> : <LuEye className="h-4 w-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => copyPassword(r.userId, r.initialTempPassword!)}
                            className="text-charcoal-600 hover:text-brand-red"
                            aria-label="Copy password"
                          >
                            {copiedId === r.userId ? <LuCheck className="h-4 w-4 text-emerald-600" /> : <LuCopy className="h-4 w-4" />}
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button type="button" size="sm" variant="secondary" icon={LuPencil} onClick={() => openEditModal(r)}>
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={LuTrash2}
                        disabled={locked || deletePending}
                        onClick={() => handleDeleteRunner(r)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table view */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-charcoal-50 text-xs font-bold uppercase text-charcoal-500">
                  <tr>
                    <th className="px-4 py-3">Reg. Number</th>
                    <th className="px-4 py-3">Participant</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Bib / Tee</th>
                    <th className="px-4 py-3">Login Password</th>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-charcoal-100">
                  {runners.map((r) => {
                    const locked = Boolean(r.bibNumber || r.kitCollectedAt);
                    const revealed = Boolean(revealedIds[r.userId]);
                    return (
                      <tr key={r.id} className="hover:bg-charcoal-50/50">
                        <td className="px-4 py-3 font-mono text-xs font-bold text-charcoal-900">
                          {r.registrationNumber || <span className="font-sans font-medium text-charcoal-400">Pending</span>}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-start gap-3">
                            <Avatar name={r.fullName} src={r.avatarUrl} size="xs" />
                            <div className="min-w-0">
                              <p className="font-semibold text-charcoal-900">{r.fullName}</p>
                              <p className="text-xs text-charcoal-500">
                                {r.email} {r.phone ? `• ${r.phone}` : ""}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium text-charcoal-700">
                          {r.distance ? (
                            <>
                              {r.distance} <span className="text-xs text-charcoal-500">({r.ageOnRaceDay} yrs)</span>
                            </>
                          ) : (
                            <Badge tone="neutral">Not selected yet</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-charcoal-700">
                          <span className="font-semibold">{r.bibName}</span> • {r.tshirtSize}
                        </td>
                        <td className="px-4 py-3">
                          {r.passwordChangedAt || !r.initialTempPassword ? (
                            <Badge tone="success">Password Reset by Runner</Badge>
                          ) : (
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-mono rounded bg-charcoal-100 px-2 py-0.5 text-charcoal-800">
                                {revealed ? r.initialTempPassword : "••••••••"}
                              </span>
                              <button
                                type="button"
                                onClick={() => setRevealedIds((p) => ({ ...p, [r.userId]: !p[r.userId] }))}
                                className="text-charcoal-500 hover:text-charcoal-900"
                                title={revealed ? "Hide password" : "Show password"}
                              >
                                {revealed ? <LuEyeOff className="h-4 w-4" /> : <LuEye className="h-4 w-4" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => copyPassword(r.userId, r.initialTempPassword!)}
                                className="text-charcoal-500 hover:text-brand-red"
                                title="Copy initial password"
                              >
                                {copiedId === r.userId ? <LuCheck className="h-4 w-4 text-emerald-600" /> : <LuCopy className="h-4 w-4" />}
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone="neutral">{SOURCE_LABELS[r.registrationSource] ?? r.registrationSource}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex gap-2">
                            <Button type="button" size="sm" variant="secondary" icon={LuPencil} onClick={() => openEditModal(r)}>
                              Edit
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              icon={LuTrash2}
                              disabled={locked || deletePending}
                              title={locked ? "Cannot delete after bib/kit issue" : "Delete runner"}
                              onClick={() => handleDeleteRunner(r)}
                            >
                              Delete
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Modal 1: Manual Add Runner (Full Standard Fields + Required Password) */}
      <Modal open={manualOpen} onClose={() => setManualOpen(false)} title={`Add ${memberLabel} Runner`}>
        <form onSubmit={handleManualSubmit} className="space-y-4">
          {manualError && <Notice tone="error">{manualError}</Notice>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field htmlFor="mr-fn" label="First Name" required>
              <TextInput
                id="mr-fn"
                value={form.firstName}
                onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value, bibName: f.bibName || e.target.value.toUpperCase() }))}
                required
              />
            </Field>
            <Field htmlFor="mr-ln" label="Last Name" required>
              <TextInput id="mr-ln" value={form.lastName} onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))} required />
            </Field>
            <Field htmlFor="mr-email" label="Email (for runner login)" required>
              <TextInput id="mr-email" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} required />
            </Field>
            <Field htmlFor="mr-phone" label="Mobile (10 digits)" required>
              <TextInput
                id="mr-phone"
                type="tel"
                inputMode="numeric"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="10-digit number"
                required
              />
            </Field>
            <div className="sm:col-span-2">
              <Field htmlFor="mr-pwd" label="Initial Login Password (min 8 chars)" required>
                <div className="flex gap-2">
                  <TextInput
                    id="mr-pwd"
                    value={form.password}
                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                    placeholder="Type manually or click Auto-Generate"
                    minLength={8}
                    required
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={LuWandSparkles}
                    onClick={() => setForm((f) => ({ ...f, password: generateStrongPassword() }))}
                  >
                    Auto-Generate
                  </Button>
                </div>
              </Field>
            </div>
            <div className="sm:col-span-2 rounded-xl border border-charcoal-200 bg-charcoal-50/70 px-3.5 py-2.5 text-xs text-charcoal-700">
              Race category is assigned later: new runners start with <strong>no race selected</strong> (same as &ldquo;Skip for now&rdquo;). Go to <strong>Races &amp; Payments</strong> to pick race categories and pay in bulk to issue bibs.
            </div>
            <Field htmlFor="mr-dob" label="Date of Birth" required>
              <TextInput id="mr-dob" type="date" value={form.dateOfBirth} onChange={(e) => setForm((f) => ({ ...f, dateOfBirth: e.target.value }))} required />
            </Field>
            <Field htmlFor="mr-gen" label="Gender" required>
              <Select id="mr-gen" value={form.gender} onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value }))}>
                {GENDERS.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </Select>
            </Field>
            <Field htmlFor="mr-bib" label="Name on Bib" required>
              <TextInput id="mr-bib" maxLength={20} value={form.bibName} onChange={(e) => setForm((f) => ({ ...f, bibName: e.target.value.toUpperCase() }))} required />
            </Field>
            <Field htmlFor="mr-bg" label="Blood Group" required>
              <Select id="mr-bg" value={form.bloodGroup} onChange={(e) => setForm((f) => ({ ...f, bloodGroup: e.target.value }))}>
                {BLOOD_GROUPS.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </Select>
            </Field>
            <Field htmlFor="mr-tee" label="T-Shirt Size" required>
              <Select id="mr-tee" value={form.tshirtSize} onChange={(e) => setForm((f) => ({ ...f, tshirtSize: e.target.value }))}>
                {TSHIRT_SIZES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </Select>
            </Field>
            {Boolean(form.categoryDistance && timedDistances.has(form.categoryDistance)) && (
              <Field htmlFor="mr-est" label="Expected Finish (H:MM, optional)">
                <TextInput id="mr-est" value={form.estimatedFinishTime ?? ""} onChange={(e) => setForm((f) => ({ ...f, estimatedFinishTime: e.target.value }))} placeholder="e.g. 2:05" />
              </Field>
            )}
            <Field htmlFor="mr-en" label="Emergency Contact Name" required>
              <TextInput id="mr-en" value={form.emergencyName} onChange={(e) => setForm((f) => ({ ...f, emergencyName: e.target.value }))} required />
            </Field>
            <Field htmlFor="mr-er" label="Emergency Relation" required>
              <TextInput id="mr-er" value={form.emergencyRelation} onChange={(e) => setForm((f) => ({ ...f, emergencyRelation: e.target.value }))} required />
            </Field>
            <Field htmlFor="mr-ep" label="Emergency Phone" required>
              <TextInput id="mr-ep" type="tel" inputMode="numeric" value={form.emergencyPhone} onChange={(e) => setForm((f) => ({ ...f, emergencyPhone: e.target.value }))} required />
            </Field>
            <Field htmlFor="mr-med" label="Medical Notes (optional)">
              <TextInput id="mr-med" value={form.medicalNotes ?? ""} onChange={(e) => setForm((f) => ({ ...f, medicalNotes: e.target.value }))} placeholder="Allergies, asthma, etc." />
            </Field>
            <Field htmlFor="mr-city" label="City" required>
              <TextInput id="mr-city" value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} required />
            </Field>
            <Field htmlFor="mr-state" label="State" required>
              <TextInput id="mr-state" value={form.state} onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))} required />
            </Field>
            <Field htmlFor="mr-pin" label="Pincode" required>
              <TextInput id="mr-pin" inputMode="numeric" maxLength={6} value={form.pincode} onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))} required />
            </Field>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setManualOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={manualPending}>
              {manualPending ? "Registering..." : `Register ${memberLabel}`}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal 2: Edit Runner */}
      <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title={`Edit ${memberLabel} — ${editTarget?.fullName ?? ""}`}>
        <form onSubmit={handleEditSubmit} className="space-y-4">
          {editError && <Notice tone="error">{editError}</Notice>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field htmlFor="ed-fn" label="First Name" required>
              <TextInput id="ed-fn" value={editForm.firstName ?? ""} onChange={(e) => setEditForm((f) => ({ ...f, firstName: e.target.value }))} required />
            </Field>
            <Field htmlFor="ed-ln" label="Last Name" required>
              <TextInput id="ed-ln" value={editForm.lastName ?? ""} onChange={(e) => setEditForm((f) => ({ ...f, lastName: e.target.value }))} required />
            </Field>
            <Field htmlFor="ed-phone" label="Mobile (10 digits)" required>
              <TextInput id="ed-phone" type="tel" inputMode="numeric" value={editForm.phone ?? ""} onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))} required />
            </Field>
            <Field htmlFor="ed-dist" label="Race Category" required>
              <Select
                id="ed-dist"
                value={editForm.categoryDistance ?? ""}
                disabled={Boolean(editTarget?.bibNumber || editTarget?.kitCollectedAt)}
                onChange={(e) => setEditForm((f) => ({ ...f, categoryDistance: e.target.value }))}
              >
                {/* Open categories, plus the runner's current one even if it is now paused or full. */}
                {Array.from(new Set([...(editForm.categoryDistance ? [editForm.categoryDistance] : []), ...availableDistances])).map((d) => (
                  <option key={d} value={d}>{categoryLabel(d)}</option>
                ))}
              </Select>
            </Field>
            <Field htmlFor="ed-bib" label="Name on Bib" required>
              <TextInput id="ed-bib" value={editForm.bibName ?? ""} onChange={(e) => setEditForm((f) => ({ ...f, bibName: e.target.value.toUpperCase() }))} required />
            </Field>
            <Field htmlFor="ed-tee" label="T-Shirt Size" required>
              <Select id="ed-tee" value={editForm.tshirtSize ?? "M"} onChange={(e) => setEditForm((f) => ({ ...f, tshirtSize: e.target.value }))}>
                {TSHIRT_SIZES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </Select>
            </Field>
            <Field htmlFor="ed-en" label="Emergency Contact" required>
              <TextInput id="ed-en" value={editForm.emergencyName ?? ""} onChange={(e) => setEditForm((f) => ({ ...f, emergencyName: e.target.value }))} required />
            </Field>
            <Field htmlFor="ed-ep" label="Emergency Phone" required>
              <TextInput id="ed-ep" type="tel" inputMode="numeric" value={editForm.emergencyPhone ?? ""} onChange={(e) => setEditForm((f) => ({ ...f, emergencyPhone: e.target.value }))} required />
            </Field>
            <Field htmlFor="ed-city" label="City" required>
              <TextInput id="ed-city" value={editForm.city ?? ""} onChange={(e) => setEditForm((f) => ({ ...f, city: e.target.value }))} required />
            </Field>
            <Field htmlFor="ed-pin" label="Pincode" required>
              <TextInput id="ed-pin" inputMode="numeric" value={editForm.pincode ?? ""} onChange={(e) => setEditForm((f) => ({ ...f, pincode: e.target.value }))} required />
            </Field>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={editPending}>{editPending ? "Saving..." : "Save Changes"}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal 3: CSV / Excel Bulk Import */}
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title={`Bulk Import ${memberLabel}s (CSV / Excel)`}>
        <div className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-btn bg-charcoal-50 p-3 text-xs text-charcoal-700">
            <span className="flex items-center gap-2">
              <LuFileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-600" />
              Use our updated template (includes login email, phone, password &amp; full runner fields).
            </span>
            <Button type="button" variant="secondary" size="sm" icon={LuDownload} onClick={handleDownloadTemplate}>
              Download Template
            </Button>
          </div>

          {importError && <Notice tone="error">{importError}</Notice>}
          {importSuccess && (
            <Notice tone="success">
              <LuCheck className="mr-1 inline h-4 w-4" /> {importSuccess}
            </Notice>
          )}

          <input
            type="file"
            accept=".xlsx,.csv"
            onChange={handleFileChange}
            className="block w-full rounded-btn border border-charcoal-200 p-2 text-sm text-charcoal-700 file:mr-3 file:rounded-btn file:border-0 file:bg-brand-red-light file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-brand-red-dark"
          />

          {parsedRows.length > 0 && (
            <div className="space-y-2">
              {emptyPwdCount > 0 && (
                <div className="flex items-center justify-between gap-2 rounded-btn bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                  <span>{emptyPwdCount} row(s) have missing/short passwords.</span>
                  <Button type="button" size="sm" variant="secondary" icon={LuWandSparkles} onClick={handleAutoFillBulkPasswords}>
                    Auto-fill empty passwords
                  </Button>
                </div>
              )}
              <div className="max-h-56 overflow-x-auto overflow-y-auto rounded-btn border border-charcoal-200">
                <table className="min-w-[540px] w-full text-left text-xs">
                  <thead className="bg-charcoal-50 font-bold text-charcoal-600">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Email</th>
                      <th className="px-3 py-2">Distance</th>
                      <th className="px-3 py-2">Password</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-charcoal-100">
                    {parsedRows.map((r, i) => (
                      <tr key={i}>
                        <td className="px-3 py-1.5">{i + 1}</td>
                        <td className="px-3 py-1.5 font-semibold">{r.firstName} {r.lastName}</td>
                        <td className="px-3 py-1.5">{r.email || "—"}</td>
                        <td className="px-3 py-1.5">{r.categoryDistance}</td>
                        <td className="px-3 py-1.5 font-mono">{r.password ? r.password : <span className="text-brand-red">Missing</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pt-2">
            <span className="truncate text-xs text-charcoal-500">
              {fileName ? `${fileName} (${parsedRows.length} rows ready)` : "No file selected"}
            </span>
            <div className="flex flex-wrap justify-end gap-3">
              <Button type="button" variant="secondary" onClick={() => setImportOpen(false)}>Close</Button>
              <Button type="button" variant="primary" disabled={parsedRows.length === 0 || importPending} onClick={handleBulkSubmit}>
                {importPending ? "Importing..." : `Import ${parsedRows.length} Runner(s)`}
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal 4: Quota Appeal (50+ Runners) */}
      <Modal open={appealOpen} onClose={() => setAppealOpen(false)} title="Request Higher Runner Quota (50+)">
        <form onSubmit={handleAppealSubmit} className="space-y-4">
          <p className="text-sm text-charcoal-600">
            Default limit is 50 runners per organization. Submit an appeal to Race Admin for larger contingents.
          </p>
          {appealError && <Notice tone="error">{appealError}</Notice>}
          <Field htmlFor="ap-quota" label="Total Runners Needed" required>
            <TextInput
              id="ap-quota"
              type="number"
              min={quota.maxRunnerQuota + 1}
              max={5000}
              value={appealQuota}
              onChange={(e) => setAppealQuota(e.target.value)}
              required
            />
          </Field>
          <Field htmlFor="ap-reason" label="Reason / Contingent Details" required>
            <Textarea
              id="ap-reason"
              rows={3}
              value={appealReason}
              onChange={(e) => setAppealReason(e.target.value)}
              placeholder="E.g., Our college has 150 students participating in the 5K and 10K."
              required
            />
          </Field>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setAppealOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={appealPending}>
              {appealPending ? "Submitting..." : "Submit Appeal"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal 5: Delete Runner Confirmation */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deletePending && setDeleteTarget(null)}
        title={`Remove ${memberLabel}?`}
      >
        <div className="space-y-4">
          {deleteError && <Notice tone="error">{deleteError}</Notice>}
          <p className="text-sm text-charcoal-700">
            Are you sure you want to remove{" "}
            <strong className="text-charcoal-900">{deleteTarget?.fullName}</strong>{" "}
            (<span className="font-mono text-xs">{deleteTarget?.registrationNumber}</span>) from your roster?
          </p>
          <p className="text-xs text-charcoal-500">
            This permanently deletes their runner registration and login account, and frees 1 slot in your{" "}
            {quota.maxRunnerQuota}-runner quota.
          </p>
          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={deletePending}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              icon={LuTrash2}
              disabled={deletePending}
              onClick={confirmDeleteRunner}
            >
              {deletePending ? "Removing..." : `Delete ${memberLabel}`}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
