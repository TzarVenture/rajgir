"use server";

import { revalidatePath } from "next/cache";
import {
  api,
  type ApiAdminVolunteerList,
  type ApiAttendance,
  type ApiAttendanceExport,
  type ApiAttendanceQuery,
  type ApiAttendanceRequest,
  type ApiBadgeCheck,
  type ApiVolunteer,
  type ApiVolunteerMessage,
  type ApiVolunteerSelfEdit,
  type ApiVolunteerShift,
  type ApiVolunteerShiftInput,
  type ApiVolunteerStation,
  type ApiVolunteerStationInput,
  type ApiVolunteerSupervisor,
  type ApiVolunteerSupervisorInput,
  type ApiVolunteerShiftTemplate,
  type ApiVolunteerShiftTemplateInput,
  type ApiVolunteerTask,
  type ApiVolunteerTaskInput,
  type CallContext,
} from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import type { ActionResult } from "@/app/actions/dashboard";

/**
 * Volunteer operations for both portals. Each action only forwards the request as the signed-in user: the API decides
 * who may do what, validates everything and keeps the history. Every change refreshes both the volunteer's pages and
 * the admin console, so the two sides always show the same state.
 */
const SIGNED_OUT = "Your session has ended. Please sign in again.";

type Outcome<T> = { success: boolean; data?: T; error?: string };

async function call<T>(fn: (ctx: CallContext) => Promise<Outcome<T>>, fallback: string): Promise<ActionResult<T>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await fn(ctx);
  if (!res.success) return { success: false, error: res.error ?? fallback };
  revalidatePath("/dashboard/volunteer", "layout");
  revalidatePath("/admin", "layout");
  return { success: true, data: res.data };
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const id = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : "");
const bad = <T>(error: string): ActionResult<T> => ({ success: false, error });

// ---------------------------------------------------------------------------------------------
// Volunteer
// ---------------------------------------------------------------------------------------------

export async function confirmVolunteerShiftAction(shiftId: string): Promise<ActionResult<ApiVolunteerShift>> {
  if (!id(shiftId)) return bad("Unknown shift.");
  return call((ctx) => api.volunteers.confirmShift(shiftId, ctx), "Could not confirm the shift.");
}

export async function declineVolunteerShiftAction(shiftId: string, reason: string): Promise<ActionResult<{ declined: boolean }>> {
  const r = text(reason, 300);
  if (!id(shiftId)) return bad("Unknown shift.");
  if (r.length < 3) return bad("Tell the volunteer desk why (at least 3 characters).");
  return call((ctx) => api.volunteers.declineShift(shiftId, r, ctx), "Could not decline the shift.");
}

export async function sendVolunteerMessageAction(body: string, topic?: string, refId?: string): Promise<ActionResult<ApiVolunteerMessage>> {
  const b = text(body, 2000);
  if (!b) return bad("Write a message first.");
  return call((ctx) => api.volunteers.postMessage({ body: b, topic, refId: refId && id(refId) ? refId : undefined }, ctx), "Could not send the message.");
}

export async function updateMyVolunteerDetailsAction(payload: ApiVolunteerSelfEdit): Promise<ActionResult<ApiVolunteer>> {
  return call((ctx) => api.volunteers.updateMe(payload, ctx), "Could not save your details.");
}

export async function withdrawVolunteeringAction(reason: string): Promise<ActionResult<ApiVolunteer>> {
  const r = text(reason, 300);
  if (r.length < 3) return bad("Tell the volunteer desk why you are leaving (at least 3 characters).");
  return call((ctx) => api.volunteers.withdraw(r, ctx), "Could not withdraw.");
}

export async function rejoinVolunteeringAction(): Promise<ActionResult<ApiVolunteer>> {
  return call((ctx) => api.volunteers.rejoin(ctx), "Could not send your request.");
}

// ---------------------------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------------------------

export async function staffVolunteerDecisionAction(
  volunteerId: string,
  decision: "approve" | "reject",
  note?: string,
  version?: string,
): Promise<ActionResult<ApiVolunteer>> {
  if (!id(volunteerId)) return bad("Unknown volunteer.");
  const n = text(note, 300) || undefined;
  return call(
    (ctx) => (decision === "approve" ? api.admin.approveVolunteer(volunteerId, ctx, version) : api.admin.rejectVolunteer(volunteerId, ctx, n, version)),
    decision === "approve" ? "Could not approve the volunteer." : "Could not reject the volunteer.",
  );
}

export async function staffUpdateVolunteerAction(volunteerId: string, payload: ApiVolunteerSelfEdit & { version?: string }): Promise<ActionResult<ApiVolunteer>> {
  if (!id(volunteerId)) return bad("Unknown volunteer.");
  return call((ctx) => api.admin.updateVolunteer(volunteerId, payload, ctx), "Could not save the details.");
}

export async function staffVolunteerMessageAction(volunteerId: string, body: string, internal = false): Promise<ActionResult<ApiVolunteerMessage>> {
  const b = text(body, 2000);
  if (!id(volunteerId)) return bad("Unknown volunteer.");
  if (!b) return bad("Write a message first.");
  return call((ctx) => api.admin.volunteerMessage(volunteerId, { body: b, internal: Boolean(internal) }, ctx), "Could not send the message.");
}

export async function createVolunteerShiftAction(volunteerId: string, payload: ApiVolunteerShiftInput): Promise<ActionResult<ApiVolunteerShift>> {
  if (!id(volunteerId)) return bad("Unknown volunteer.");
  return call((ctx) => api.admin.createVolunteerShift(volunteerId, payload, ctx), "Could not create the shift.");
}

export async function searchVolunteersForStationAction(query: {
  q?: string;
  unassignedOnly?: boolean;
  offset?: number;
  limit?: number;
}): Promise<ActionResult<ApiAdminVolunteerList>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.admin.volunteerList(
    {
      status: "approved",
      q: query.q?.trim().slice(0, 80) || undefined,
      view: query.unassignedOnly ? "unassigned" : undefined,
      limit: Math.min(Math.max(query.limit ?? 50, 10), 100),
      offset: Math.max(0, query.offset ?? 0),
    },
    ctx,
  );
  if (!res.success || !res.data) return { success: false, error: res.error ?? "Could not search volunteers." };
  return { success: true, data: res.data };
}

export async function bulkVolunteerShiftsAction(
  volunteerIds: string[],
  payload: ApiVolunteerShiftInput,
): Promise<ActionResult<{ placed: number; failed: number; results: { volunteerId: string; ok: boolean; error?: string }[] }>> {
  const ids = (Array.isArray(volunteerIds) ? volunteerIds : []).filter((v) => id(v)).slice(0, 50);
  if (!ids.length) return bad("Choose at least one volunteer.");
  return call((ctx) => api.admin.bulkVolunteerShifts({ ...payload, volunteerIds: ids }, ctx), "Could not create the shifts.");
}

export async function updateVolunteerShiftAction(shiftId: string, payload: Partial<ApiVolunteerShiftInput> & { version?: string }): Promise<ActionResult<ApiVolunteerShift>> {
  if (!id(shiftId)) return bad("Unknown shift.");
  return call((ctx) => api.admin.updateVolunteerShift(shiftId, payload, ctx), "Could not update the shift.");
}

export async function cancelVolunteerShiftAction(shiftId: string, reason: string, version?: string): Promise<ActionResult<{ cancelled: boolean }>> {
  const r = text(reason, 300);
  if (!id(shiftId)) return bad("Unknown shift.");
  if (r.length < 3) return bad("Give the volunteer a reason (at least 3 characters).");
  return call((ctx) => api.admin.cancelVolunteerShift(shiftId, { reason: r, version }, ctx), "Could not cancel the shift.");
}

export async function noShowVolunteerShiftAction(shiftId: string, version?: string): Promise<ActionResult<{ noShow: boolean }>> {
  if (!id(shiftId)) return bad("Unknown shift.");
  return call((ctx) => api.admin.noShowVolunteerShift(shiftId, version, ctx), "Could not mark the no-show.");
}

export async function staffVolunteerCheckInAction(volunteerId: string, shiftId?: string, note?: string): Promise<ActionResult<ApiAttendance>> {
  if (!id(volunteerId)) return bad("Unknown volunteer.");
  return call(
    (ctx) => api.admin.volunteerCheckIn(volunteerId, { shiftId: shiftId && id(shiftId) ? shiftId : undefined, note: text(note, 200) || undefined }, ctx),
    "Could not check the volunteer in.",
  );
}

export async function staffVolunteerCheckOutAction(attendanceId: string): Promise<ActionResult<{ checkedOut: boolean }>> {
  if (!id(attendanceId)) return bad("Unknown check-in.");
  return call((ctx) => api.admin.volunteerCheckOut(attendanceId, ctx), "Could not check the volunteer out.");
}

export async function correctVolunteerAttendanceAction(
  attendanceId: string,
  payload: { checkInAt?: string; checkOutAt?: string; note?: string; version?: string },
): Promise<ActionResult<ApiAttendance>> {
  if (!id(attendanceId)) return bad("Unknown check-in.");
  return call((ctx) => api.admin.correctVolunteerAttendance(attendanceId, payload, ctx), "Could not correct the times.");
}

export async function createVolunteerStationAction(payload: ApiVolunteerStationInput): Promise<ActionResult<ApiVolunteerStation>> {
  return call((ctx) => api.admin.createVolunteerStation(payload, ctx), "Could not create the station.");
}

export async function updateVolunteerStationAction(stationId: string, payload: Partial<ApiVolunteerStationInput> & { version?: string }): Promise<ActionResult<ApiVolunteerStation>> {
  if (!id(stationId)) return bad("Unknown station.");
  return call((ctx) => api.admin.updateVolunteerStation(stationId, payload, ctx), "Could not update the station.");
}

export async function deleteVolunteerStationAction(stationId: string): Promise<ActionResult<{ deleted: boolean; cancelledShifts?: number }>> {
  if (!id(stationId)) return bad("Unknown station.");
  return call((ctx) => api.admin.deleteVolunteerStation(stationId, ctx), "Could not delete the station.");
}

export async function announceToVolunteersAction(payload: {
  title: string;
  body: string;
  stationId?: string;
  raceCategoryId?: string;
  role?: string;
}): Promise<ActionResult<{ sent: number; audience: string }>> {
  const title = text(payload.title, 120);
  const body = text(payload.body, 2000);
  if (title.length < 3 || body.length < 3) return bad("Write a title and a message.");
  return call(
    (ctx) =>
      api.admin.announceVolunteers(
        { title, body, stationId: id(payload.stationId) || undefined, raceCategoryId: id(payload.raceCategoryId) || undefined, role: payload.role || undefined },
        ctx,
      ),
    "Could not send the announcement.",
  );
}

// ---------------------------------------------------------------------------------------------
// Reusable Supervisors
// ---------------------------------------------------------------------------------------------

export async function createVolunteerSupervisorAction(payload: ApiVolunteerSupervisorInput): Promise<ActionResult<ApiVolunteerSupervisor>> {
  return call((ctx) => api.admin.createVolunteerSupervisor(payload, ctx), "Could not add supervisor.");
}

export async function updateVolunteerSupervisorAction(supervisorId: string, payload: Partial<ApiVolunteerSupervisorInput>): Promise<ActionResult<ApiVolunteerSupervisor>> {
  if (!id(supervisorId)) return bad("Unknown supervisor.");
  return call((ctx) => api.admin.updateVolunteerSupervisor(supervisorId, payload, ctx), "Could not update supervisor.");
}

export async function deleteVolunteerSupervisorAction(supervisorId: string): Promise<ActionResult<{ deleted: boolean }>> {
  if (!id(supervisorId)) return bad("Unknown supervisor.");
  return call((ctx) => api.admin.deleteVolunteerSupervisor(supervisorId, ctx), "Could not delete supervisor.");
}

// ---------------------------------------------------------------------------------------------
// Reusable Shift Templates
// ---------------------------------------------------------------------------------------------

export async function createVolunteerShiftTemplateAction(payload: ApiVolunteerShiftTemplateInput): Promise<ActionResult<ApiVolunteerShiftTemplate>> {
  return call((ctx) => api.admin.createVolunteerShiftTemplate(payload, ctx), "Could not add shift template.");
}

export async function updateVolunteerShiftTemplateAction(templateId: string, payload: Partial<ApiVolunteerShiftTemplateInput>): Promise<ActionResult<ApiVolunteerShiftTemplate>> {
  if (!id(templateId)) return bad("Unknown shift template.");
  return call((ctx) => api.admin.updateVolunteerShiftTemplate(templateId, payload, ctx), "Could not update shift template.");
}

export async function deleteVolunteerShiftTemplateAction(templateId: string): Promise<ActionResult<{ deleted: boolean }>> {
  if (!id(templateId)) return bad("Unknown shift template.");
  return call((ctx) => api.admin.deleteVolunteerShiftTemplate(templateId, ctx), "Could not delete shift template.");
}

// ---------------------------------------------------------------------------------------------
// Assignable Tasks (Admin + Volunteer)
// ---------------------------------------------------------------------------------------------

export async function createVolunteerTaskAction(payload: ApiVolunteerTaskInput): Promise<ActionResult<ApiVolunteerTask>> {
  return call((ctx) => api.admin.createVolunteerTask(payload, ctx), "Could not create task.");
}

export async function updateVolunteerTaskAction(
  taskId: string,
  payload: Partial<ApiVolunteerTaskInput> & { status?: string; completionNote?: string | null },
): Promise<ActionResult<ApiVolunteerTask>> {
  if (!id(taskId)) return bad("Unknown task.");
  return call((ctx) => api.admin.updateVolunteerTask(taskId, payload, ctx), "Could not update task.");
}

/** Staff mark a task done / not done: for one volunteer (volunteerId), or the whole task for everyone. */
export async function setVolunteerTaskDoneByStaffAction(taskId: string, done: boolean, note?: string, volunteerId?: string): Promise<ActionResult<ApiVolunteerTask>> {
  if (!id(taskId)) return bad("Unknown task.");
  if (volunteerId && !id(volunteerId)) return bad("Unknown volunteer.");
  return call((ctx) => api.admin.setVolunteerTaskDone(taskId, done, ctx, note, volunteerId || undefined), "Could not update task status.");
}

export async function deleteVolunteerTaskAction(taskId: string): Promise<ActionResult<{ deleted: boolean }>> {
  if (!id(taskId)) return bad("Unknown task.");
  return call((ctx) => api.admin.deleteVolunteerTask(taskId, ctx), "Could not delete task.");
}

export async function setMyVolunteerTaskDoneAction(taskId: string, done: boolean, note?: string): Promise<ActionResult<ApiVolunteerTask>> {
  if (!id(taskId)) return bad("Unknown task.");
  return call((ctx) => api.volunteers.setMyTaskDone(taskId, done, ctx, note), "Could not update task status.");
}

// ---------------------------------------------------------------------------------------------
// Attendance (shifts, register, corrections, badge)
// ---------------------------------------------------------------------------------------------

const instant = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : "");

/** Staff delete a shift at any time (an open check-in on it is closed; attendance history stays). */
export async function deleteVolunteerShiftAction(shiftId: string): Promise<ActionResult<{ deleted: boolean }>> {
  if (!id(shiftId)) return bad("Unknown shift.");
  return call((ctx) => api.admin.deleteVolunteerShift(shiftId, ctx), "Could not delete the shift.");
}

/** The volunteer asks the desk to fix a missed check-in, a forgotten check-out or a wrong time. */
export async function requestAttendanceFixAction(input: {
  shiftId?: string;
  attendanceId?: string;
  checkInAt: string;
  checkOutAt: string;
  reason: string;
}): Promise<ActionResult<ApiAttendanceRequest>> {
  const checkInAt = instant(input.checkInAt);
  const checkOutAt = instant(input.checkOutAt);
  const reason = text(input.reason, 500);
  if (!checkInAt || !checkOutAt) return bad("Enter when you arrived and when you left.");
  if (reason.length < 5) return bad("Tell the volunteer desk briefly what happened.");
  const shiftId = input.shiftId && id(input.shiftId) ? input.shiftId : undefined;
  const attendanceId = input.attendanceId && id(input.attendanceId) ? input.attendanceId : undefined;
  if (!shiftId && !attendanceId) return bad("Choose the shift to fix.");
  return call((ctx) => api.volunteers.requestAttendanceFix({ shiftId, attendanceId, checkInAt, checkOutAt, reason }, ctx), "Could not send the request.");
}

export async function approveAttendanceRequestAction(
  requestId: string,
  input: { checkInAt?: string; checkOutAt?: string; note?: string },
): Promise<ActionResult<{ approved: boolean }>> {
  if (!id(requestId)) return bad("Unknown request.");
  const payload = {
    checkInAt: input.checkInAt ? instant(input.checkInAt) || undefined : undefined,
    checkOutAt: input.checkOutAt ? instant(input.checkOutAt) || undefined : undefined,
    note: text(input.note, 300) || undefined,
  };
  return call((ctx) => api.admin.approveVolunteerAttendanceRequest(requestId, payload, ctx), "Could not approve the request.");
}

export async function rejectAttendanceRequestAction(requestId: string, note: string): Promise<ActionResult<{ rejected: boolean }>> {
  if (!id(requestId)) return bad("Unknown request.");
  const n = text(note, 300);
  if (!n) return bad("Tell the volunteer why (a short note).");
  return call((ctx) => api.admin.rejectVolunteerAttendanceRequest(requestId, n, ctx), "Could not reject the request.");
}

/** Staff record attendance with times (for example a volunteer who was there but has no check-in). */
export async function recordVolunteerAttendanceAction(input: {
  volunteerId: string;
  shiftId?: string;
  checkInAt: string;
  checkOutAt?: string;
  note?: string;
}): Promise<ActionResult<{ id: string }>> {
  if (!id(input.volunteerId)) return bad("Unknown volunteer.");
  const checkInAt = instant(input.checkInAt);
  if (!checkInAt) return bad("Enter the check-in time.");
  const checkOutAt = input.checkOutAt ? instant(input.checkOutAt) : "";
  return call(
    (ctx) =>
      api.admin.recordVolunteerAttendance(
        {
          volunteerId: input.volunteerId,
          shiftId: input.shiftId && id(input.shiftId) ? input.shiftId : undefined,
          checkInAt,
          checkOutAt: checkOutAt || undefined,
          note: text(input.note, 200) || undefined,
        },
        ctx,
      ),
    "Could not record the attendance.",
  );
}

/** Everything matching the register filters, for a CSV download (read only: nothing to refresh). */
export async function exportVolunteerAttendanceAction(query: ApiAttendanceQuery): Promise<ActionResult<ApiAttendanceExport>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.admin.volunteerAttendanceExport(query, ctx);
  return res.success ? { success: true, data: res.data } : { success: false, error: res.error ?? "Could not prepare the export." };
}

/** Checks a scanned badge QR (read only). */
export async function verifyVolunteerBadgeAction(code: string): Promise<ActionResult<ApiBadgeCheck>> {
  const c = text(code, 200);
  if (c.length < 10) return bad("That code is too short to be a badge.");
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await api.admin.verifyVolunteerBadge(c, ctx);
  return res.success ? { success: true, data: res.data } : { success: false, error: res.error ?? "Could not check the badge." };
}
