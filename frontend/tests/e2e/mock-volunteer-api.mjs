// In-memory volunteer API for the volunteer operations e2e test: the volunteer's dashboard (shifts, check-in,
// messages, application, incidents) and the staff endpoints (list, decisions, shifts, attendance, roster,
// stations, announcements, incidents). It follows the backend's rules closely enough to drive the real pages:
// version checks on staff edits, staff-only notes hidden from the volunteer, a SYSTEM line for every change.
import { randomUUID } from "node:crypto";

export const VOLUNTEER_USER_ID = "u-volunteer";
export const VOLUNTEER_ID = "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
export const APPLICANT_ID = "8d2e3f4a-5b6c-4d7e-9f8a-0b1c2d3e4f5a";
export const RACE_ID = "9e3f4a5b-6c7d-4e8f-8a9b-1c2d3e4f5a6b";

const now = () => new Date().toISOString();
const bump = (row) => {
  // Every write moves the version stamp forward, even within the same millisecond.
  const t = Math.max(Date.now(), new Date(row.updatedAt ?? 0).getTime() + 1);
  row.updatedAt = new Date(t).toISOString();
};
const stale = (row, version) => version && row.updatedAt !== version;

let store;
export function resetVolunteers() {
  const base = { tShirtSize: "M", emergencyContactName: "Ravi Kumar", emergencyContactPhone: "9876500000", availability: ["Race Day Morning"], languagesSpoken: "Hindi", dietaryRestrictions: null, medicalCertification: false, checklist: {}, dutyStatus: "OFF_DUTY", dutyStatusAt: null, reappealCount: 0, assignedRole: null, assignedStation: null, assignedSector: null, supervisorName: null, supervisorPhone: null, shiftStart: null, shiftEnd: null };
  store = {
    volunteers: [
      { ...base, id: VOLUNTEER_ID, userId: VOLUNTEER_USER_ID, firstName: "Asha", lastName: "Kumar", fullName: "Asha Kumar", email: "volunteer@example.com", phone: "9876543218", rolePreference: "Water Stations", status: "approved", submittedAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00.000Z", volunteerLastReadAt: null, staffLastReadAt: null },
      { ...base, id: APPLICANT_ID, userId: "u-applicant", firstName: "Bimal", lastName: "Das", fullName: "Bimal Das", email: "bimal@example.com", phone: "9876500001", rolePreference: "Course Marshals", status: "pending", submittedAt: "2026-12-02T00:00:00Z", updatedAt: "2026-12-02T00:00:00.000Z", volunteerLastReadAt: null, staffLastReadAt: null },
    ],
    races: [{ id: RACE_ID, distance: "21K", title: "Half Marathon", startTime: "05:30", isActive: true }],
    stations: [],
    shifts: [],
    attendance: [],
    messages: [],
    incidents: [],
    adminAlerts: [],
  };
  return store;
}
resetVolunteers();
export const volunteerStore = () => store;

const vol = (id) => store.volunteers.find((v) => v.id === id);
const sys = (volunteerId, body, topic = "GENERAL", internal = false) =>
  store.messages.push({ id: randomUUID(), volunteerId, authorRole: "SYSTEM", authorName: null, body, topic, refId: null, internal, createdAt: now() });
const shiftView = (s) => ({
  ...s,
  station: store.stations.find((st) => st.id === s.stationId),
  raceCategory: store.races.find((r) => r.id === s.raceCategoryId) ?? null,
});
const live = (s) => s.status === "ASSIGNED" || s.status === "CONFIRMED";
function sync(v) {
  const t = Date.now();
  const mine = store.shifts.filter((s) => s.volunteerId === v.id && live(s)).sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map(shiftView);
  const p = mine.find((s) => new Date(s.startsAt) <= t && new Date(s.endsAt) >= t) ?? mine.find((s) => new Date(s.startsAt) > t) ?? mine.at(-1) ?? null;
  Object.assign(v, p
    ? { assignedRole: p.role, assignedStation: p.station.name, assignedSector: p.station.sector, supervisorName: p.supervisorName, supervisorPhone: p.supervisorPhone, shiftStart: p.startsAt, shiftEnd: p.endsAt }
    : { assignedRole: null, assignedStation: null, assignedSector: null, supervisorName: null, supervisorPhone: null, shiftStart: null, shiftEnd: null });
}
function stationRow(st) {
  const mine = store.shifts.filter((s) => s.stationId === st.id && live(s) && new Date(s.endsAt) > Date.now());
  return { ...st, assigned: mine.length, confirmed: mine.filter((s) => s.status === "CONFIRMED").length, byRace: [] };
}
const unreadForVolunteer = (v) => store.messages.filter((m) => m.volunteerId === v.id && !m.internal && m.authorRole !== "VOLUNTEER" && (!v.volunteerLastReadAt || m.createdAt > v.volunteerLastReadAt)).length;

function placeShift(v, body) {
  const st = store.stations.find((x) => x.id === body.stationId);
  if (!st) return [404, { message: "Station not found." }];
  if (v.status !== "approved") return [403, { message: "Approve this volunteer before giving them a shift." }];
  const clash = store.shifts.find((s) => s.volunteerId === v.id && live(s) && s.startsAt < body.endsAt && s.endsAt > body.startsAt);
  if (clash) return [409, { message: "This volunteer already has a shift at that time." }];
  const taken = store.shifts.filter((s) => s.stationId === st.id && live(s) && s.startsAt < body.endsAt && s.endsAt > body.startsAt).length;
  if (taken >= st.capacity && !body.allowOverCapacity) return [409, { message: `${st.name} is full at that time (${taken} of ${st.capacity} places).` }];
  const shift = {
    id: randomUUID(), volunteerId: v.id, stationId: st.id, raceCategoryId: body.raceCategoryId || null, role: body.role || st.role,
    startsAt: new Date(body.startsAt).toISOString(), endsAt: new Date(body.endsAt).toISOString(), status: "ASSIGNED",
    supervisorName: body.supervisorName || null, supervisorPhone: body.supervisorPhone || null, instructions: body.instructions || null,
    statusReason: null, respondedAt: null, createdAt: now(), updatedAt: now(),
  };
  store.shifts.push(shift);
  sync(v);
  sys(v.id, `New shift: ${st.name}. Please confirm or decline it.`, "SHIFT");
  return [201, shiftView(shift)];
}

export function volunteerRoutes({ req, path, body, user, send }) {
  const isVolunteer = user?.id === VOLUNTEER_USER_ID;
  const isAdmin = user?.role === "SUPER_ADMIN";
  const m = req.method;
  const me = vol(VOLUNTEER_ID);
  const reply = ([status, payload]) => (send(status, payload), true);

  // ---------- Volunteer ----------
  if (isVolunteer && path === "/volunteers/me" && m === "GET") {
    return reply([200, {
      volunteer: me,
      attendance: store.attendance.filter((a) => a.volunteerId === me.id).sort((a, b) => b.checkInAt.localeCompare(a.checkInAt)),
      incidents: store.incidents.filter((i) => i.volunteerId === me.id),
      checkInOpen: true,
      shifts: store.shifts.filter((s) => s.volunteerId === me.id).sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map(shiftView),
      unreadMessages: unreadForVolunteer(me),
    }]);
  }
  if (isVolunteer && path === "/volunteers/me" && m === "PATCH") {
    if (body.rolePreference && body.rolePreference !== me.rolePreference && me.status !== "pending") return reply([400, { message: "Your role is set by your shifts now. Message the volunteer desk to change it." }]);
    const changed = Object.keys(body).filter((k) => JSON.stringify(me[k]) !== JSON.stringify(body[k]));
    Object.assign(me, body);
    bump(me);
    if (changed.length) sys(me.id, `${me.fullName} updated their ${changed.join(", ")}.`, "APPLICATION");
    return reply([200, me]);
  }
  if (isVolunteer && path === "/volunteers/me/withdraw" && m === "POST") {
    if (!["pending", "approved"].includes(me.status)) return reply([400, { message: "Only a pending or approved application can be withdrawn." }]);
    Object.assign(me, { status: "withdrawn", withdrawnAt: now(), withdrawReason: body.reason, dutyStatus: "OFF_DUTY" });
    for (const s of store.shifts.filter((x) => x.volunteerId === me.id && live(x))) Object.assign(s, { status: "CANCELLED", statusReason: "Volunteer withdrew" });
    sync(me);
    bump(me);
    sys(me.id, `${me.fullName} withdrew: ${body.reason}`, "APPLICATION");
    return reply([200, me]);
  }
  if (isVolunteer && path === "/volunteers/me/rejoin" && m === "POST") {
    if (me.status !== "withdrawn") return reply([400, { message: "Only a withdrawn application can be reopened." }]);
    Object.assign(me, { status: "pending", withdrawnAt: null, withdrawReason: null });
    bump(me);
    sys(me.id, `${me.fullName} asked to rejoin.`, "APPLICATION");
    return reply([200, me]);
  }
  const ms = path.match(/^\/volunteers\/me\/shifts\/([^/]+)\/(confirm|decline)$/);
  if (isVolunteer && ms && m === "POST") {
    const s = store.shifts.find((x) => x.id === ms[1] && x.volunteerId === me.id);
    if (!s) return reply([404, { message: "Shift not found." }]);
    if (ms[2] === "confirm") {
      if (s.status !== "ASSIGNED" && s.status !== "CONFIRMED") return reply([400, { message: "This shift is no longer open to confirm." }]);
      Object.assign(s, { status: "CONFIRMED", respondedAt: now() });
      bump(s);
      sys(me.id, `${me.fullName} confirmed the shift.`, "SHIFT");
      return reply([200, shiftView(s)]);
    }
    if (new Date(s.startsAt) <= Date.now()) return reply([400, { message: "This shift has started. Message the volunteer desk or call your supervisor instead." }]);
    Object.assign(s, { status: "DECLINED", statusReason: body.reason, respondedAt: now() });
    bump(s);
    sync(me);
    sys(me.id, `${me.fullName} declined the shift. Reason: ${body.reason}`, "SHIFT");
    store.adminAlerts.push(`declined: ${body.reason}`);
    return reply([200, { declined: true }]);
  }
  if (isVolunteer && path === "/volunteers/me/messages" && m === "GET") {
    me.volunteerLastReadAt = now();
    return reply([200, { volunteerId: me.id, status: me.status, messages: store.messages.filter((x) => x.volunteerId === me.id && !x.internal).map(({ internal, ...x }) => x) }]);
  }
  if (isVolunteer && path === "/volunteers/me/messages" && m === "POST") {
    const msg = { id: randomUUID(), volunteerId: me.id, authorRole: "VOLUNTEER", authorName: me.fullName, body: body.body, topic: body.topic ?? "GENERAL", refId: null, internal: false, createdAt: now() };
    store.messages.push(msg);
    store.adminAlerts.push(`message: ${body.body}`);
    return reply([201, msg]);
  }
  if (isVolunteer && path === "/volunteers/me/check-in" && m === "POST") {
    if (store.attendance.some((a) => a.volunteerId === me.id && !a.checkOutAt)) return reply([409, { message: "You are already checked in." }]);
    const t = Date.now();
    const s = store.shifts.find((x) => x.volunteerId === me.id && live(x) && new Date(x.startsAt).getTime() - 2 * 3_600_000 <= t && t <= new Date(x.endsAt).getTime() + 3_600_000);
    if (!s) return reply([400, { message: "You have no shift to check in to. The volunteer desk assigns shifts before race week." }]);
    const a = { id: randomUUID(), volunteerId: me.id, shiftId: s.id, checkInAt: now(), checkOutAt: null, station: shiftView(s).station.name, distanceM: null, recordedBy: null, note: null, updatedAt: now() };
    store.attendance.push(a);
    Object.assign(s, { status: "CONFIRMED" });
    Object.assign(me, { dutyStatus: "ON_DUTY", dutyStatusAt: now() });
    return reply([201, a]);
  }
  if (isVolunteer && path === "/volunteers/me/check-out" && m === "POST") {
    const a = store.attendance.find((x) => x.volunteerId === me.id && !x.checkOutAt);
    if (!a) return reply([409, { message: "You are not checked in." }]);
    a.checkOutAt = now();
    me.dutyStatus = "OFF_DUTY";
    return reply([200, a]);
  }
  if (isVolunteer && path === "/volunteers/me/incidents" && m === "GET") return reply([200, store.incidents.filter((i) => i.volunteerId === me.id)]);
  if (isVolunteer && path === "/volunteers/me/incidents" && m === "POST") {
    const inc = {
      id: randomUUID(), reporterId: VOLUNTEER_USER_ID, volunteerId: me.id, type: body.type, severity: body.isSos ? "CRITICAL" : body.severity, isSos: Boolean(body.isSos),
      location: body.location || me.assignedStation || "Location not given", runnerBib: body.runnerBib ?? null, description: body.description, status: "OPEN",
      acknowledgedAt: null, resolvedAt: null, resolutionNote: null, handledBy: null, createdAt: now(), updatedAt: now(),
    };
    store.incidents.push(inc);
    store.adminAlerts.push(`${inc.isSos ? "SOS" : "incident"} at ${inc.location}`);
    sys(me.id, `You reported ${inc.isSos ? "an SOS" : "an incident"} at ${inc.location}. Race control has been alerted.`, "INCIDENT");
    return reply([201, inc]);
  }

  // ---------- Staff ----------
  if (!isAdmin) return false;
  if (path === "/volunteers" && m === "GET") {
    const url = new URL(req.url, "http://x");
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    const status = url.searchParams.get("status");
    const view = url.searchParams.get("view");
    const upcoming = (v) => store.shifts.filter((s) => s.volunteerId === v.id && live(s) && new Date(s.endsAt) > Date.now());
    let rows = store.volunteers.filter((v) => (!status || v.status === status) && (!q || `${v.fullName} ${v.email} ${v.phone}`.toLowerCase().includes(q)));
    if (view === "unassigned") rows = rows.filter((v) => v.status === "approved" && !upcoming(v).length);
    if (view === "on_duty") rows = rows.filter((v) => v.dutyStatus !== "OFF_DUTY");
    const counts = { unassigned: store.volunteers.filter((v) => v.status === "approved" && !upcoming(v).length).length, unconfirmed: 0, onDuty: store.volunteers.filter((v) => v.dutyStatus !== "OFF_DUTY").length };
    for (const v of store.volunteers) counts[v.status] = (counts[v.status] ?? 0) + 1;
    const volunteers = rows.map((v) => {
      const up = upcoming(v).sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map(shiftView);
      return { ...v, upcomingShifts: up.length, unconfirmedShifts: up.filter((s) => s.status === "ASSIGNED").length, nextShift: up[0] ?? null, unreadMessages: store.messages.filter((x) => x.volunteerId === v.id && x.authorRole === "VOLUNTEER" && (!v.staffLastReadAt || x.createdAt > v.staffLastReadAt)).length };
    });
    return reply([200, { total: volunteers.length, count: volunteers.length, limit: 50, offset: 0, counts, volunteers }]);
  }
  const dec = path.match(/^\/volunteers\/([^/]+)\/(approve|reject)$/);
  if (dec && m === "POST") {
    const v = vol(dec[1]);
    if (!v) return reply([404, { message: "Volunteer not found" }]);
    if (stale(v, body.version)) return reply([409, { message: "This volunteer was changed by someone else after you opened it. Reload to see the latest version." }]);
    if (dec[2] === "approve") Object.assign(v, { status: "approved", rejectionNote: null, withdrawnAt: null, withdrawReason: null });
    else {
      Object.assign(v, { status: "rejected", rejectionNote: body.note ?? null, dutyStatus: "OFF_DUTY" });
      for (const s of store.shifts.filter((x) => x.volunteerId === v.id && live(x))) s.status = "CANCELLED";
      sync(v);
    }
    bump(v);
    sys(v.id, dec[2] === "approve" ? "Application approved by the volunteer desk." : `Application rejected by the volunteer desk${body.note ? `: ${body.note}` : "."}`, "APPLICATION");
    return reply([200, v]);
  }
  if (path === "/admin/volunteers/roster" && m === "GET") {
    const rows = store.shifts.filter((s) => live(s) || s.status === "NO_SHOW").map((s) => {
      const v = vol(s.volunteerId);
      const att = store.attendance.filter((a) => a.shiftId === s.id).sort((a, b) => b.checkInAt.localeCompare(a.checkInAt));
      const open = att.find((a) => !a.checkOutAt);
      const state = s.status === "NO_SHOW" ? "NO_SHOW" : open ? (v.dutyStatus === "ON_BREAK" ? "ON_BREAK" : "ON_DUTY") : att[0] ? "DONE" : new Date(s.startsAt).getTime() + 15 * 60_000 < Date.now() ? "LATE" : s.status === "ASSIGNED" ? "UNCONFIRMED" : "NOT_STARTED";
      return { shift: shiftView(s), volunteer: { id: v.id, fullName: v.fullName, email: v.email, phone: v.phone, avatarUrl: null, dutyStatus: v.dutyStatus, dutyStatusAt: v.dutyStatusAt }, attendance: open ?? att[0] ?? null, state };
    });
    const c = (k) => rows.filter((r) => r.state === k).length;
    return reply([200, {
      day: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()),
      summary: { expected: rows.length, onDuty: c("ON_DUTY"), onBreak: c("ON_BREAK"), done: c("DONE"), late: c("LATE"), noShow: c("NO_SHOW"), unconfirmed: c("UNCONFIRMED"), notStarted: c("NOT_STARTED") },
      rows,
      options: { stations: store.stations.map(({ id, name, capacity, isActive }) => ({ id, name, capacity, isActive })), races: store.races },
    }]);
  }
  if (path === "/admin/volunteers/stations" && m === "GET") return reply([200, { stations: store.stations.map(stationRow), races: store.races }]);
  if (path === "/admin/volunteers/stations" && m === "POST") {
    if (store.stations.some((s) => s.name === body.name)) return reply([409, { message: "A station with that name already exists." }]);
    const st = { id: randomUUID(), sector: null, kmMark: null, latitude: null, longitude: null, notes: null, isActive: true, ...body, updatedAt: now() };
    store.stations.push(st);
    return reply([201, st]);
  }
  const stm = path.match(/^\/admin\/volunteers\/stations\/([^/]+)$/);
  if (stm) {
    const st = store.stations.find((s) => s.id === stm[1]);
    if (!st) return reply([404, { message: "Station not found." }]);
    if (m === "DELETE") {
      if (store.shifts.some((s) => s.stationId === st.id)) return reply([409, { message: `${st.name} has shifts on record. Switch it off instead of deleting it.` }]);
      store.stations = store.stations.filter((s) => s !== st);
      return reply([200, { deleted: true }]);
    }
    if (stale(st, body.version)) return reply([409, { message: "This station was changed by someone else after you opened it. Reload to see the latest version." }]);
    const { version, ...rest } = body;
    Object.assign(st, rest);
    bump(st);
    return reply([200, st]);
  }
  if (path === "/admin/volunteers/announce" && m === "POST") {
    const targets = store.volunteers.filter((v) => v.status === "approved" && (!body.stationId || store.shifts.some((s) => s.volunteerId === v.id && live(s) && s.stationId === body.stationId)));
    if (!targets.length) return reply([400, { message: "No approved volunteer matches that group." }]);
    for (const v of targets) store.messages.push({ id: randomUUID(), volunteerId: v.id, authorRole: "STAFF", authorName: "Volunteer desk", body: `${body.title}\n\n${body.body}`, topic: "ANNOUNCEMENT", refId: null, internal: false, createdAt: now() });
    return reply([200, { sent: targets.length, audience: body.stationId ? store.stations.find((s) => s.id === body.stationId).name : "all approved volunteers" }]);
  }
  if (path === "/admin/volunteers/shifts/bulk" && m === "POST") {
    const results = body.volunteerIds.map((id) => {
      const v = vol(id);
      const [status, payload] = v ? placeShift(v, body) : [404, { message: "Volunteer not found." }];
      return status < 300 ? { volunteerId: id, ok: true, shiftId: payload.id } : { volunteerId: id, ok: false, error: payload.message };
    });
    return reply([200, { placed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results }]);
  }
  const shm = path.match(/^\/admin\/volunteers\/shifts\/([^/]+)(?:\/(cancel|no-show))?$/);
  if (shm) {
    const s = store.shifts.find((x) => x.id === shm[1]);
    if (!s) return reply([404, { message: "Shift not found." }]);
    if (stale(s, body.version)) return reply([409, { message: "This shift was changed by someone else after you opened it. Reload to see the latest version." }]);
    const v = vol(s.volunteerId);
    if (shm[2] === "cancel") Object.assign(s, { status: "CANCELLED", statusReason: body.reason });
    else if (shm[2] === "no-show") s.status = "NO_SHOW";
    else {
      const { version, allowOverCapacity, ...rest } = body;
      const material = ["stationId", "startsAt", "endsAt", "raceCategoryId", "role"].some((k) => k in rest && String(rest[k] ?? "") !== String(s[k] ?? "") && !(k.endsWith("At") && new Date(rest[k]).getTime() === new Date(s[k]).getTime()));
      Object.assign(s, rest, { startsAt: new Date(rest.startsAt ?? s.startsAt).toISOString(), endsAt: new Date(rest.endsAt ?? s.endsAt).toISOString() });
      if (material || s.status === "DECLINED") Object.assign(s, { status: "ASSIGNED", statusReason: null });
    }
    bump(s);
    sync(v);
    sys(v.id, shm[2] === "cancel" ? `Shift cancelled by the organisers. Reason: ${body.reason}` : shm[2] === "no-show" ? "Marked as not arrived." : "Your shift changed. Please confirm it again.", "SHIFT");
    return reply([200, shm[2] ? { ok: true } : shiftView(s)]);
  }
  const atm = path.match(/^\/admin\/volunteers\/attendance\/([^/]+)(\/check-out)?$/);
  if (atm) {
    const a = store.attendance.find((x) => x.id === atm[1]);
    if (!a) return reply([404, { message: "Check-in not found." }]);
    const v = vol(a.volunteerId);
    if (atm[2]) {
      if (a.checkOutAt) return reply([409, { message: "Already checked out." }]);
      Object.assign(a, { checkOutAt: now(), recordedBy: "admin@example.com" });
      v.dutyStatus = "OFF_DUTY";
      bump(a);
      sys(v.id, "Checked out by the volunteer desk.", "ATTENDANCE");
      return reply([200, { checkedOut: true }]);
    }
    if (stale(a, body.version)) return reply([409, { message: "This check-in was changed by someone else after you opened it. Reload to see the latest version." }]);
    if (body.checkInAt) a.checkInAt = new Date(body.checkInAt).toISOString();
    if (body.checkOutAt !== undefined) a.checkOutAt = body.checkOutAt ? new Date(body.checkOutAt).toISOString() : null;
    if (body.note !== undefined) a.note = body.note || null;
    a.recordedBy = "admin@example.com";
    bump(a);
    sys(v.id, "The volunteer desk corrected a check-in.", "ATTENDANCE");
    return reply([200, a]);
  }
  const vm = path.match(/^\/admin\/volunteers\/([0-9a-f-]{36})(?:\/(messages|shifts|check-in))?$/);
  if (vm) {
    const v = vol(vm[1]);
    if (!v) return reply([404, { message: "Volunteer not found." }]);
    if (!vm[2] && m === "GET") {
      const unread = store.messages.filter((x) => x.volunteerId === v.id && x.authorRole === "VOLUNTEER" && (!v.staffLastReadAt || x.createdAt > v.staffLastReadAt)).length;
      v.staffLastReadAt = now();
      const att = store.attendance.filter((a) => a.volunteerId === v.id).sort((a, b) => b.checkInAt.localeCompare(a.checkInAt));
      return reply([200, {
        volunteer: {
          ...v, accountStatus: "ACTIVE",
          shifts: store.shifts.filter((s) => s.volunteerId === v.id).sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map(shiftView),
          attendance: att,
          messages: store.messages.filter((x) => x.volunteerId === v.id),
          incidents: store.incidents.filter((i) => i.volunteerId === v.id),
        },
        unreadBeforeOpen: unread,
        hoursServed: 0,
        options: { stations: store.stations.filter((s) => s.isActive).map(({ id, name, role, sector, capacity }) => ({ id, name, role, sector, capacity })), races: store.races },
      }]);
    }
    if (!vm[2] && m === "PATCH") {
      if (stale(v, body.version)) return reply([409, { message: "This volunteer was changed by someone else after you opened it. Reload to see the latest version." }]);
      const { version, ...rest } = body;
      Object.assign(v, rest);
      bump(v);
      sys(v.id, "The volunteer desk updated your details.", "APPLICATION");
      return reply([200, v]);
    }
    if (vm[2] === "messages") {
      const msg = { id: randomUUID(), volunteerId: v.id, authorRole: "STAFF", authorName: "Volunteer desk", body: body.body, topic: "GENERAL", refId: null, internal: Boolean(body.internal), createdAt: now() };
      store.messages.push(msg);
      return reply([201, msg]);
    }
    if (vm[2] === "shifts") return reply(placeShift(v, body));
    if (vm[2] === "check-in") {
      if (store.attendance.some((a) => a.volunteerId === v.id && !a.checkOutAt)) return reply([409, { message: "Already checked in." }]);
      const s = store.shifts.find((x) => x.id === body.shiftId) ?? store.shifts.find((x) => x.volunteerId === v.id && live(x));
      const a = { id: randomUUID(), volunteerId: v.id, shiftId: s?.id ?? null, checkInAt: now(), checkOutAt: null, station: s ? shiftView(s).station.name : null, distanceM: null, recordedBy: "admin@example.com", note: body.note ?? null, updatedAt: now() };
      store.attendance.push(a);
      if (s) s.status = "CONFIRMED";
      Object.assign(v, { dutyStatus: "ON_DUTY", dutyStatusAt: now() });
      sys(v.id, "Checked in by the volunteer desk.", "ATTENDANCE");
      return reply([201, a]);
    }
  }
  if (path === "/incidents" && m === "GET") {
    return reply([200, [...store.incidents].sort((a, b) => Number(b.isSos && b.status !== "RESOLVED") - Number(a.isSos && a.status !== "RESOLVED")).map((i) => ({ ...i, volunteer: { id: i.volunteerId, fullName: vol(i.volunteerId)?.fullName, phone: vol(i.volunteerId)?.phone, assignedStation: null, avatarUrl: null } }))]);
  }
  const im = path.match(/^\/incidents\/([^/]+)$/);
  if (im && m === "PATCH") {
    const i = store.incidents.find((x) => x.id === im[1]);
    if (!i) return reply([404, { message: "Incident not found" }]);
    if (stale(i, body.version)) return reply([409, { message: "Someone in race control already updated this incident. Reload to see it." }]);
    Object.assign(i, { status: body.status, acknowledgedAt: i.acknowledgedAt ?? now(), resolvedAt: body.status === "RESOLVED" ? now() : null, resolutionNote: body.resolutionNote ?? i.resolutionNote, handledBy: "admin@example.com" });
    bump(i);
    sys(i.volunteerId, `Race control ${body.status === "RESOLVED" ? "resolved" : body.status === "ACKNOWLEDGED" ? "acknowledged" : "re-opened"} your report at ${i.location}.`, "INCIDENT");
    return reply([200, i]);
  }
  return false;
}
