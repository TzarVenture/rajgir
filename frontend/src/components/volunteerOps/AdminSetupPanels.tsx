"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LuClock, LuPencil, LuPlus, LuTrash2, LuUserCheck } from "react-icons/lu";
import {
  createVolunteerShiftTemplateAction,
  createVolunteerSupervisorAction,
  deleteVolunteerShiftTemplateAction,
  deleteVolunteerSupervisorAction,
  updateVolunteerShiftTemplateAction,
  updateVolunteerSupervisorAction,
} from "@/app/actions/volunteerOps";
import { Badge, Button, Field, Modal, Notice, Select, TextInput, Textarea } from "@/components/ui";
import type { ApiVolunteerShiftTemplate, ApiVolunteerStation, ApiVolunteerSupervisor } from "@/lib/api";
import { VOLUNTEER_ROLES } from "./labels";

const EMPTY_SUP = { name: "", phone: "", email: "", sector: "", notes: "" };
const EMPTY_TPL = { name: "", shiftDate: "", startTime: "04:30", endTime: "10:30", defaultRole: "", notes: "" };

/**
 * Reusable Master Setup panels: create Supervisors and Shift Templates once,
 * then pick them from dropdowns when configuring stations or assigning shifts.
 */
export function AdminSetupPanels({
  supervisors,
  shiftTemplates,
  stations = [],
}: {
  supervisors: ApiVolunteerSupervisor[];
  shiftTemplates: ApiVolunteerShiftTemplate[];
  stations?: ApiVolunteerStation[];
}) {
  const router = useRouter();
  const [flash, setFlash] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Supervisor modal
  const [supModal, setSupModal] = useState<ApiVolunteerSupervisor | "new" | null>(null);
  const [supForm, setSupForm] = useState(EMPTY_SUP);

  // Shift template modal
  const [tplModal, setTplModal] = useState<ApiVolunteerShiftTemplate | "new" | null>(null);
  const [tplForm, setTplForm] = useState(EMPTY_TPL);

  // Graceful delete confirmation modal (replaces native browser confirm dialog)
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: "supervisor"; item: ApiVolunteerSupervisor }
    | { kind: "timing"; item: ApiVolunteerShiftTemplate }
    | null
  >(null);

  const openNewSup = () => {
    setSupForm(EMPTY_SUP);
    setSupModal("new");
  };
  const openEditSup = (s: ApiVolunteerSupervisor) => {
    setSupForm({ name: s.name, phone: s.phone, email: s.email ?? "", sector: s.sector ?? "", notes: s.notes ?? "" });
    setSupModal(s);
  };

  const saveSup = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFlash(null);
    const payload = {
      name: supForm.name.trim(),
      phone: supForm.phone.trim(),
      email: supForm.email.trim() || undefined,
      sector: supForm.sector.trim() || undefined,
      notes: supForm.notes.trim() || undefined,
    };
    const res =
      supModal === "new"
        ? await createVolunteerSupervisorAction(payload)
        : await updateVolunteerSupervisorAction(supModal!.id, payload);
    setBusy(false);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not save supervisor." });
    setSupModal(null);
    setFlash({ tone: "success", text: supModal === "new" ? "Supervisor added." : "Supervisor updated." });
    router.refresh();
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setBusy(true);
    setFlash(null);
    const res =
      pendingDelete.kind === "supervisor"
        ? await deleteVolunteerSupervisorAction(pendingDelete.item.id)
        : await deleteVolunteerShiftTemplateAction(pendingDelete.item.id);
    const label = pendingDelete.item.name;
    const noun = pendingDelete.kind === "supervisor" ? "supervisor" : "shift timing";
    setBusy(false);
    setPendingDelete(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? `Could not delete ${noun}.` });
    setFlash({ tone: "success", text: `${label} deleted.` });
    router.refresh();
  };

  const openNewTpl = () => {
    setTplForm(EMPTY_TPL);
    setTplModal("new");
  };
  const openEditTpl = (t: ApiVolunteerShiftTemplate) => {
    setTplForm({
      name: t.name,
      shiftDate: t.shiftDate ?? "",
      startTime: t.startTime,
      endTime: t.endTime,
      defaultRole: t.defaultRole ?? "",
      notes: t.notes ?? "",
    });
    setTplModal(t);
  };

  const saveTpl = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFlash(null);
    const payload = {
      name: tplForm.name.trim(),
      shiftDate: tplForm.shiftDate || null,
      startTime: tplForm.startTime,
      endTime: tplForm.endTime,
      defaultRole: tplForm.defaultRole || null,
      notes: tplForm.notes.trim() || null,
    };
    const res =
      tplModal === "new"
        ? await createVolunteerShiftTemplateAction(payload)
        : await updateVolunteerShiftTemplateAction(tplModal!.id, payload);
    setBusy(false);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not save shift template." });
    setTplModal(null);
    setFlash({ tone: "success", text: tplModal === "new" ? "Shift timing added." : "Shift timing updated." });
    router.refresh();
  };

  return (
    <div className="space-y-4 h-full">
      {flash ? <Notice tone={flash.tone}>{flash.text}</Notice> : null}

      <div className="grid h-full gap-4 md:grid-cols-2">
        {/* Step 1: Supervisors */}
        <section className="flex flex-col rounded-card border border-charcoal-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-charcoal-900">
                <LuUserCheck className="h-4 w-4 text-brand-red" aria-hidden /> 1. Supervisors
              </h2>
              <p className="text-xs text-charcoal-500">Create supervisors first, then pick them when adding a station or assigning volunteers.</p>
            </div>
            <Button size="sm" variant="secondary" icon={LuPlus} onClick={openNewSup} className="shrink-0 whitespace-nowrap">
              Add supervisor
            </Button>
          </div>

          {supervisors.length === 0 ? (
            <p className="rounded-btn border border-dashed border-charcoal-300 px-3 py-5 text-center text-xs text-charcoal-500">
              No reusable supervisors yet. Add your first supervisor to stop retyping numbers.
            </p>
          ) : (
            <ul className="divide-y divide-charcoal-100">
              {supervisors.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-charcoal-900">{s.name}</span>
                    </div>
                    <p className="text-xs text-charcoal-500">
                      {s.phone}
                      {s.email ? ` · ${s.email}` : ""}
                      {s._count ? ` · ${s._count.stations} stations, ${s._count.shifts} shifts` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button size="sm" variant="tertiary" icon={LuPencil} onClick={() => openEditSup(s)} aria-label={`Edit ${s.name}`} />
                    <Button size="sm" variant="tertiary" icon={LuTrash2} disabled={busy} onClick={() => setPendingDelete({ kind: "supervisor", item: s })} aria-label={`Delete ${s.name}`} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Step 2: Shift Timings */}
        <section className="flex flex-col rounded-card border border-charcoal-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-charcoal-900">
                <LuClock className="h-4 w-4 text-brand-red" aria-hidden /> 2. Shift Timings
              </h2>
              <p className="text-xs text-charcoal-500">Create time slots once, then pick them when assigning volunteers to any station.</p>
            </div>
            <Button size="sm" variant="secondary" icon={LuPlus} onClick={openNewTpl} className="shrink-0 whitespace-nowrap">
              Add timing
            </Button>
          </div>

          {shiftTemplates.length === 0 ? (
            <p className="rounded-btn border border-dashed border-charcoal-300 px-3 py-5 text-center text-xs text-charcoal-500">
              No shift timings yet (e.g. Morning Shift 04:30 – 10:30, Afternoon Shift 10:00 – 16:00).
            </p>
          ) : (
            <ul className="divide-y divide-charcoal-100">
              {shiftTemplates.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-charcoal-900">{t.name}</span>
                      <Badge tone="info">
                        {t.startTime} – {t.endTime}
                      </Badge>
                    </div>
                    <p className="text-xs text-charcoal-500">
                      {t.shiftDate ? `Default ${t.shiftDate}` : "Any date"}
                      {t._count ? ` · ${t._count.shifts} shifts` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button size="sm" variant="tertiary" icon={LuPencil} onClick={() => openEditTpl(t)} aria-label={`Edit ${t.name}`} />
                    <Button size="sm" variant="tertiary" icon={LuTrash2} disabled={busy} onClick={() => setPendingDelete({ kind: "timing", item: t })} aria-label={`Delete ${t.name}`} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Supervisor Modal */}
      <Modal
        open={supModal !== null}
        onClose={() => setSupModal(null)}
        title={supModal === "new" ? "Add reusable supervisor" : "Edit supervisor"}
      >
        <form onSubmit={saveSup} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field htmlFor="sup-name" label="Full name" required>
              <TextInput id="sup-name" value={supForm.name} onChange={(e) => setSupForm((f) => ({ ...f, name: e.target.value }))} required maxLength={128} />
            </Field>
            <Field htmlFor="sup-phone" label="Mobile number" required hint="10 digits">
              <TextInput
                id="sup-phone"
                type="tel"
                inputMode="numeric"
                pattern="\d{10}"
                value={supForm.phone}
                onChange={(e) => setSupForm((f) => ({ ...f, phone: e.target.value.replace(/\D/g, "").slice(0, 10) }))}
                required
              />
            </Field>
            <Field htmlFor="sup-email" label="Email (optional)">
              <TextInput id="sup-email" type="email" value={supForm.email} onChange={(e) => setSupForm((f) => ({ ...f, email: e.target.value }))} maxLength={160} />
            </Field>
          </div>
          <Field htmlFor="sup-notes" label="Notes (optional)">
            <Textarea id="sup-notes" rows={2} value={supForm.notes} onChange={(e) => setSupForm((f) => ({ ...f, notes: e.target.value }))} maxLength={300} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSupModal(null)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Save supervisor
            </Button>
          </div>
        </form>
      </Modal>

      {/* Shift Timing Modal */}
      <Modal
        open={tplModal !== null}
        onClose={() => setTplModal(null)}
        title={tplModal === "new" ? "Add shift timing" : "Edit shift timing"}
      >
        <form onSubmit={saveTpl} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field htmlFor="tpl-name" label="Slot name" required hint='e.g. "Morning Shift"'>
              <TextInput id="tpl-name" value={tplForm.name} onChange={(e) => setTplForm((f) => ({ ...f, name: e.target.value }))} required maxLength={80} />
            </Field>
            <Field htmlFor="tpl-date" label="Default date (optional)">
              <TextInput
                id="tpl-date"
                type="date"
                min={new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date())}
                value={tplForm.shiftDate}
                onChange={(e) => setTplForm((f) => ({ ...f, shiftDate: e.target.value }))}
              />
            </Field>
            <Field htmlFor="tpl-start" label="Start time (IST)" required>
              <TextInput id="tpl-start" type="time" value={tplForm.startTime} onChange={(e) => setTplForm((f) => ({ ...f, startTime: e.target.value }))} required />
            </Field>
            <Field htmlFor="tpl-end" label="End time (IST)" required>
              <TextInput id="tpl-end" type="time" value={tplForm.endTime} onChange={(e) => setTplForm((f) => ({ ...f, endTime: e.target.value }))} required />
            </Field>
          </div>
          <Field htmlFor="tpl-notes" label="Notes (optional)">
            <Textarea id="tpl-notes" rows={2} value={tplForm.notes} onChange={(e) => setTplForm((f) => ({ ...f, notes: e.target.value }))} maxLength={300} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setTplModal(null)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Save timing
            </Button>
          </div>
        </form>
      </Modal>
      {/* Graceful Delete Confirmation Modal */}
      <Modal
        open={pendingDelete !== null}
        onClose={() => !busy && setPendingDelete(null)}
        title={pendingDelete?.kind === "supervisor" ? "Delete supervisor?" : "Delete shift timing?"}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPendingDelete(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={confirmDelete} loading={busy}>
              Yes, delete
            </Button>
          </div>
        }
      >
        <p className="text-sm text-charcoal-700">
          {pendingDelete?.kind === "supervisor" ? (
            <>
              Are you sure you want to delete supervisor <strong>{pendingDelete.item.name}</strong>? Existing shifts will keep their saved name and phone number.
            </>
          ) : (
            <>
              Are you sure you want to delete shift timing <strong>{pendingDelete?.item.name}</strong>? Existing shifts will keep their scheduled times.
            </>
          )}
        </p>
      </Modal>
    </div>
  );
}
