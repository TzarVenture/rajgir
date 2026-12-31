import { RUNNER_AWAITING_RACE, api, type ApiInfluencerMe, type ApiRunnerRegistration, type ApiVolunteer, type ApiVolunteerDashboard, type CallContext } from "@/lib/api";

/**
 * Loads the data behind the runner and volunteer dashboards.
 *
 * The dedicated endpoints (GET runners/me, GET volunteers/me) carry the live race-ops data.
 * When they are unavailable (e.g. an API server that has not been updated yet, where
 * "runners/me" is read as a registration number and answers 404), we fall back to
 * GET registrations/me, which every API version has. The dashboard then renders from
 * the registration itself in a read-only "limited" mode instead of bouncing the user
 * back to the registration page.
 *
 * Whether someone is registered is decided ONLY by registrations/me, never by a 404
 * from a dashboard endpoint.
 */
export type DashboardLoad<T> =
  | { kind: "ok"; data: T; limited: boolean }
  | { kind: "not-registered" }
  | { kind: "other-role"; role: string }
  | { kind: "error"; message: string };

/**
 * The runner dashboards can also be in "awaiting-race": the runner registered with "choose my race
 * later", so their details are saved but there is no race, registration number or payment yet.
 * `data` carries the saved details in the registration shape (race fields empty).
 */
export type RunnerDashboardLoad = DashboardLoad<ApiRunnerRegistration> | { kind: "awaiting-race"; data: ApiRunnerRegistration };

const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const strOrNull = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number => (typeof v === "number" ? v : Number(v) || 0);

async function registrationFallback(ctx: CallContext, role: "RUNNER" | "VOLUNTEER") {
  const mine = await api.registrations.me(ctx);
  if (!mine.success || !mine.data) {
    return { kind: "error" as const, message: mine.error ?? "We could not reach the registration service." };
  }
  if (!mine.data.registered) return { kind: "not-registered" as const };
  if (mine.data.role !== role) return { kind: "other-role" as const, role: mine.data.role };
  return { kind: "profile" as const, profile: mine.data.profile, status: mine.data.status };
}

function runnerFromProfile(p: Record<string, unknown>): ApiRunnerRegistration {
  return {
    id: str(p.id),
    registrationNumber: str(p.registrationNumber),
    distance: str(p.distance),
    raceTitle: str(p.raceTitle),
    raceCategory:
      p.raceCategory && typeof p.raceCategory === "object" ? (p.raceCategory as ApiRunnerRegistration["raceCategory"]) : undefined,
    baseFee: num(p.baseFee),
    firstName: str(p.firstName),
    lastName: str(p.lastName),
    email: str(p.email),
    phone: str(p.phone),
    dateOfBirth: str(p.dateOfBirth),
    ageOnRaceDay: num(p.ageOnRaceDay),
    gender: str(p.gender),
    bibName: str(p.bibName),
    bloodGroup: str(p.bloodGroup),
    tshirtSize: str(p.tshirtSize),
    emergencyName: str(p.emergencyName),
    emergencyRelation: str(p.emergencyRelation),
    emergencyPhone: str(p.emergencyPhone),
    medicalNotes: strOrNull(p.medicalNotes),
    city: str(p.city),
    state: str(p.state),
    pincode: str(p.pincode),
    country: strOrNull(p.country),
    runningClub: strOrNull(p.runningClub),
    selectedAddons: Array.isArray(p.selectedAddons) ? (p.selectedAddons as ApiRunnerRegistration["selectedAddons"]) : null,
    grossAmount: num(p.grossAmount),
    discountAmount: p.discountAmount == null ? null : num(p.discountAmount),
    netAmount: num(p.netAmount),
    couponCode: strOrNull(p.couponCode),
    paymentStatus: strOrNull(p.paymentStatus),
    managedByOrg: Boolean(p.managedByOrg),
    qrCodeToken: strOrNull(p.qrCodeToken),
    waiverAgreed: Boolean(p.waiverAgreed),
    createdAt: str(p.createdAt),
    updatedAt: str(p.updatedAt),
    estimatedFinishTime: strOrNull(p.estimatedFinishTime),
    bibNumber: strOrNull(p.bibNumber),
    kitCollectedAt: strOrNull(p.kitCollectedAt),
    kitCollectedBy: strOrNull(p.kitCollectedBy),
    medicalUpdatedAt: strOrNull(p.medicalUpdatedAt),
    result: null,
  };
}

function volunteerFromProfile(p: Record<string, unknown>): ApiVolunteer {
  const duty = str(p.dutyStatus);
  return {
    id: str(p.id),
    fullName: str(p.fullName),
    email: str(p.email),
    phone: str(p.phone),
    tShirtSize: str(p.tShirtSize),
    emergencyContactName: str(p.emergencyContactName),
    emergencyContactPhone: str(p.emergencyContactPhone),
    availability: Array.isArray(p.availability) ? (p.availability as string[]) : null,
    rolePreference: str(p.rolePreference),
    languagesSpoken: strOrNull(p.languagesSpoken),
    dietaryRestrictions: strOrNull(p.dietaryRestrictions),
    medicalCertification: typeof p.medicalCertification === "boolean" ? p.medicalCertification : null,
    status: strOrNull(p.status),
    submittedAt: str(p.submittedAt),
    assignedRole: strOrNull(p.assignedRole),
    assignedStation: strOrNull(p.assignedStation),
    assignedSector: strOrNull(p.assignedSector),
    supervisorName: strOrNull(p.supervisorName),
    supervisorPhone: strOrNull(p.supervisorPhone),
    shiftStart: strOrNull(p.shiftStart),
    shiftEnd: strOrNull(p.shiftEnd),
    dutyStatus: duty === "ON_DUTY" || duty === "ON_BREAK" ? duty : "OFF_DUTY",
    dutyStatusAt: strOrNull(p.dutyStatusAt),
    checklist: p.checklist && typeof p.checklist === "object" ? (p.checklist as Record<string, string>) : null,
  };
}

export async function loadRunnerDashboard(ctx: CallContext, reg?: string): Promise<RunnerDashboardLoad> {
  const res = await api.runners.me(ctx, reg);
  if (res.success && res.data) return { kind: "ok", data: res.data, limited: false };

  const fb = await registrationFallback(ctx, "RUNNER");
  if (fb.kind !== "profile") return fb;
  if (fb.status === RUNNER_AWAITING_RACE) return { kind: "awaiting-race", data: runnerFromProfile(fb.profile) };
  return { kind: "ok", data: runnerFromProfile(fb.profile), limited: true };
}

export async function loadVolunteerDashboard(ctx: CallContext): Promise<DashboardLoad<ApiVolunteerDashboard>> {
  const res = await api.volunteers.me(ctx);
  if (res.success && res.data) return { kind: "ok", data: res.data, limited: false };

  const fb = await registrationFallback(ctx, "VOLUNTEER");
  if (fb.kind !== "profile") return fb;
  return {
    kind: "ok",
    data: { volunteer: volunteerFromProfile(fb.profile), attendance: [], incidents: [], checkInOpen: false },
    limited: true,
  };
}

export async function loadInfluencerDashboard(ctx: CallContext): Promise<DashboardLoad<ApiInfluencerMe>> {
  const res = await api.influencers.me(ctx);
  if (res.success && res.data) return { kind: "ok", data: res.data, limited: false };
  if (res.statusCode === 404) {
    const mine = await api.registrations.me(ctx);
    if (mine.success && mine.data && !mine.data.registered) return { kind: "not-registered" };
  }
  return { kind: "error", message: res.error ?? "We could not reach the registration service." };
}
