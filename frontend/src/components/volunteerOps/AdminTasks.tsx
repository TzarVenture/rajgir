"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LuCheck, LuPencil, LuPlus, LuRotateCcw, LuTrash2 } from "react-icons/lu";
import {
  createVolunteerTaskAction,
  deleteVolunteerTaskAction,
  setVolunteerTaskDoneByStaffAction,
  updateVolunteerTaskAction,
} from "@/app/actions/volunteerOps";
import { Badge, Button, Field, Modal, Notice, Select, TextInput, Textarea } from "@/components/ui";
import type { ApiAdminVolunteerRow, ApiVolunteerStation, ApiVolunteerTask } from "@/lib/api";

/** ISO instant -> "YYYY-MM-DDTHH:mm" in the browser's own time, which is what a datetime-local box shows and sends back. */
function toDateTimeInput(iso: string): string {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const EMPTY = { title: "", description: "", priority: "MEDIUM", dueAt: "", stationId: "", volunteerId: "" };

/** Done when staff closed it, or when everyone it is for has ticked it themselves. */
const isDone = (t: ApiVolunteerTask) => t.status === "DONE" || (Boolean(t.assigneeCount) && t.doneCount === t.assigneeCount);

const PRIORITY_TONE = {
  HIGH: "error",
  MEDIUM: "warning",
  LOW: "neutral",
} as const;

/**
 * Admin Tasks management: assign tasks to a specific volunteer or an entire station,
 * edit/delete them, and mark them done or reopen them on behalf of the volunteer.
 */
export function AdminTasks({
  tasks,
  stations,
  volunteers,
}: {
  tasks: ApiVolunteerTask[];
  stations: ApiVolunteerStation[];
  volunteers: ApiAdminVolunteerRow[];
}) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PENDING" | "DONE">("ALL");
  const [modal, setModal] = useState<ApiVolunteerTask | "new" | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ApiVolunteerTask | null>(null);
  const [flash, setFlash] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const visible = statusFilter === "ALL" ? tasks : tasks.filter((t) => (statusFilter === "DONE") === isDone(t));
  const doneCount = tasks.filter(isDone).length;
  const pendingCount = tasks.length - doneCount;

  const openNew = () => {
    setForm(EMPTY);
    setModal("new");
  };

  const openEdit = (t: ApiVolunteerTask) => {
    setForm({
      title: t.title,
      description: t.description ?? "",
      priority: t.priority,
      dueAt: t.dueAt ? toDateTimeInput(t.dueAt) : "",
      stationId: t.stationId ?? "",
      volunteerId: t.volunteerId ?? "",
    });
    setModal(t);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.stationId && !form.volunteerId) {
      setFlash({ tone: "error", text: "Assign the task to a volunteer, a station, or both." });
      return;
    }
    setBusy("save");
    setFlash(null);
    const payload = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      priority: form.priority,
      dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : null,
      stationId: form.stationId || null,
      volunteerId: form.volunteerId || null,
    };
    const res =
      modal === "new" ? await createVolunteerTaskAction(payload) : await updateVolunteerTaskAction(modal!.id, payload);
    setBusy(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not save task." });
    setModal(null);
    setFlash({ tone: "success", text: modal === "new" ? "Task assigned." : "Task updated." });
    router.refresh();
  };

  const toggleDone = async (t: ApiVolunteerTask) => {
    const nextDone = t.status !== "DONE";
    setBusy(t.id);
    setFlash(null);
    const res = await setVolunteerTaskDoneByStaffAction(t.id, nextDone);
    setBusy(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not update task." });
    setFlash({ tone: "success", text: nextDone ? `Closed "${t.title}" for everyone.` : `Reopened "${t.title}".` });
    router.refresh();
  };

  /** Ticks or unticks the task for one person only. */
  const togglePerson = async (t: ApiVolunteerTask, volunteerId: string, fullName: string, done: boolean) => {
    setBusy(`${t.id}:${volunteerId}`);
    setFlash(null);
    const res = await setVolunteerTaskDoneByStaffAction(t.id, done, undefined, volunteerId);
    setBusy(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not update task." });
    setFlash({ tone: "success", text: `${done ? "Marked done" : "Marked not done"} for ${fullName}.` });
    router.refresh();
  };

  const confirmRemove = async () => {
    if (!pendingDelete) return;
    setBusy(pendingDelete.id);
    const res = await deleteVolunteerTaskAction(pendingDelete.id);
    setBusy(null);
    setPendingDelete(null);
    if (!res.success) return setFlash({ tone: "error", text: res.error ?? "Could not delete task." });
    setFlash({ tone: "success", text: "Task deleted." });
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: "ALL", label: `All (${tasks.length})` },
              { key: "PENDING", label: `Pending (${pendingCount})` },
              { key: "DONE", label: `Done (${doneCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
                statusFilter === tab.key
                  ? "border-charcoal-900 bg-charcoal-900 text-white"
                  : "border-charcoal-200 bg-white text-charcoal-700 hover:border-charcoal-400"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <Button size="sm" icon={LuPlus} onClick={openNew}>
          Assign task
        </Button>
      </div>

      {flash ? <Notice tone={flash.tone}>{flash.text}</Notice> : null}

      {visible.length === 0 ? (
        <div className="rounded-card border border-dashed border-charcoal-300 bg-white p-8 text-center text-sm text-charcoal-500">
          No tasks here yet. Assign a task to a volunteer or an entire station.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-card border border-charcoal-200 bg-white">
          <table className="w-full min-w-[760px] table-fixed text-left text-sm">
            <colgroup>
              <col className="w-[34%]" />
              <col className="w-[20%]" />
              <col className="w-[10%]" />
              <col className="w-[18%]" />
              <col className="w-[18%]" />
            </colgroup>
            <thead className="bg-charcoal-50 text-xs font-bold uppercase text-charcoal-500">
              <tr>
                <th className="px-4 py-3">Task</th>
                <th className="px-4 py-3">Assigned to</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100">
              {visible.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3 align-top">
                    <p className={`font-semibold ${isDone(t) ? "text-charcoal-500 line-through" : "text-charcoal-900"}`}>{t.title}</p>
                    {t.description ? <p className="mt-0.5 text-xs text-charcoal-500">{t.description}</p> : null}
                    {t.dueAt ? (
                      <p className="mt-1 text-xs text-charcoal-500">Due {new Date(t.dueAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 align-top text-xs text-charcoal-700">
                    {t.volunteer ? <p className="font-semibold text-charcoal-900">{t.volunteer.fullName}</p> : null}
                    {t.station ? <p>{t.station.name}{t.station.sector ? ` (Sector ${t.station.sector})` : ""}</p> : null}
                    {!t.volunteer && !t.station ? <span className="text-charcoal-400">Unassigned</span> : null}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <Badge tone={(PRIORITY_TONE as Record<string, "error" | "warning" | "neutral">)[t.priority] ?? "neutral"}>
                      {t.priority}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 align-top text-xs">
                    {t.status === "DONE" ? (
                      <>
                        <Badge tone="success">Closed</Badge>
                        <p className="mt-1 text-charcoal-500">
                          By {t.completedByRole === "ADMIN" ? `Admin${t.completedByEmail ? ` (${t.completedByEmail})` : ""}` : "Volunteer"}
                        </p>
                      </>
                    ) : t.assigneeCount ? (
                      <Badge tone={isDone(t) ? "success" : t.doneCount ? "info" : "warning"}>
                        {t.doneCount} of {t.assigneeCount} done
                      </Badge>
                    ) : (
                      <Badge tone="warning">Nobody on duty yet</Badge>
                    )}
                    {t.assignees?.length ? (
                      <details className="mt-2">
                        <summary className="cursor-pointer font-semibold text-brand-red">Who has done it</summary>
                        <ul className="mt-1 space-y-1">
                          {t.assignees.map((a) => (
                            <li key={a.volunteerId} className="flex items-center justify-between gap-2">
                              <span className={a.done ? "text-charcoal-900" : "text-charcoal-500"}>
                                {a.done ? "✓ " : ""}
                                {a.fullName}
                              </span>
                              {t.status !== "DONE" ? (
                                <button
                                  type="button"
                                  disabled={busy === `${t.id}:${a.volunteerId}`}
                                  onClick={() => togglePerson(t, a.volunteerId, a.fullName, !a.done)}
                                  className="shrink-0 font-semibold text-brand-red hover:underline disabled:opacity-50"
                                >
                                  {a.done ? "Undo" : "Mark done"}
                                </button>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <Button
                        size="sm"
                        variant={t.status === "DONE" ? "secondary" : "primary"}
                        icon={t.status === "DONE" ? LuRotateCcw : LuCheck}
                        loading={busy === t.id}
                        onClick={() => toggleDone(t)}
                        className="whitespace-nowrap"
                      >
                        {t.status === "DONE" ? "Reopen" : "Close for all"}
                      </Button>
                      <Button size="sm" variant="tertiary" icon={LuPencil} disabled={busy === t.id} onClick={() => openEdit(t)} aria-label="Edit task" />
                      <Button size="sm" variant="tertiary" icon={LuTrash2} disabled={busy === t.id} onClick={() => setPendingDelete(t)} aria-label="Delete task" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modal !== null} onClose={() => setModal(null)} title={modal === "new" ? "Assign task to volunteer or station" : "Edit task"}>
        <form onSubmit={save} className="space-y-3">
          <Field htmlFor="task-title" label="Task title" required>
            <TextInput id="task-title" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} required maxLength={120} placeholder="e.g. Set up 200 water cups before 5:00 AM" />
          </Field>
          <Field htmlFor="task-desc" label="Instructions (optional)">
            <Textarea id="task-desc" rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} maxLength={500} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field htmlFor="task-station" label="Station (optional)" hint="Assigns to everyone on duty at this station.">
              <Select id="task-station" value={form.stationId} onChange={(e) => setForm((f) => ({ ...f, stationId: e.target.value }))}>
                <option value="">No specific station</option>
                {stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field htmlFor="task-vol" label="Specific volunteer (optional)" hint="Leave empty for a station-wide task.">
              <Select id="task-vol" value={form.volunteerId} onChange={(e) => setForm((f) => ({ ...f, volunteerId: e.target.value }))}>
                <option value="">All volunteers at station</option>
                {volunteers.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.fullName} {v.phone ? `(${v.phone})` : ""}
                  </option>
                ))}
              </Select>
            </Field>
            <Field htmlFor="task-priority" label="Priority">
              <Select id="task-priority" value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
              </Select>
            </Field>
            <Field htmlFor="task-due" label="Due time (optional)">
              <TextInput id="task-due" type="datetime-local" value={form.dueAt} onChange={(e) => setForm((f) => ({ ...f, dueAt: e.target.value }))} />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModal(null)} disabled={busy === "save"}>
              Cancel
            </Button>
            <Button type="submit" loading={busy === "save"}>
              {modal === "new" ? "Assign task" : "Save changes"}
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={pendingDelete !== null}
        onClose={() => !busy && setPendingDelete(null)}
        title="Delete task?"
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPendingDelete(null)} disabled={Boolean(busy)}>
              Cancel
            </Button>
            <Button onClick={confirmRemove} loading={Boolean(pendingDelete && busy === pendingDelete.id)}>
              Yes, delete
            </Button>
          </div>
        }
      >
        <p className="text-sm text-charcoal-700">
          Are you sure you want to delete <strong>{pendingDelete?.title}</strong>?
        </p>
      </Modal>
    </div>
  );
}
