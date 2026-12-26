"use server";

import { revalidatePath } from "next/cache";
import {
  api,
  type ApiAdminVolunteerList,
  type ApiAttendance,
  type ApiVolunteer,
  type ApiVolunteerMessage,
  type ApiVolunteerSelfEdit,
  type ApiVolunteerShift,
  type ApiVolunteerShiftInput,
  type ApiVolunteerStation,
  type ApiVolunteerStationInput,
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

export async function deleteVolunteerStationAction(stationId: string): Promise<ActionResult<{ deleted: boolean }>> {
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
