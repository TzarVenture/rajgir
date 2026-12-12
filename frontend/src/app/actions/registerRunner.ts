"use server";

import { revalidatePath } from "next/cache";
import { api, type ApiRunnerLateAppeal } from "@/lib/api";
import { authContext, clearPendingRegistration, getPendingRegistration, saveSession } from "@/lib/auth/session";
import { raceChoiceSchema, runnerRegistrationSchema } from "@/lib/schemas/runnerRegistration";

export interface RegisterRunnerResult {
  success: boolean;
  /** True when the runner chose to pick their race later: details saved, nothing to pay yet. */
  raceLater?: boolean;
  registrationNumber?: string;
  /** PENDING until the payment is confirmed. */
  paymentStatus?: string;
  qrToken?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
  /** True when the account now has a session. False means the email must be verified first. */
  signedIn?: boolean;
}

function fieldErrorsOf(issues: { path: (string | number)[]; message: string }[]): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.join(".");
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return fieldErrors;
}

/**
 * Runner registration. Checks the form, then hands it to the NestJS API, which decides the user (from the
 * session), the price, the coupon and the age check. With raceLater the runner's details are saved and the
 * race is chosen later from the runner portal (chooseRunnerRace below).
 */
export async function submitRunnerRegistration(rawData: unknown): Promise<RegisterRunnerResult> {
  const parsed = runnerRegistrationSchema.safeParse(rawData);
  if (!parsed.success) {
    return { success: false, error: "Please correct the highlighted errors in the form.", fieldErrors: fieldErrorsOf(parsed.error.issues) };
  }

  const pending = await getPendingRegistration();
  const ctx = await authContext();

  if (!ctx && !pending) {
    return { success: false, error: "Please sign in to complete your registration." };
  }

  const data = parsed.data;
  const details = {
    dateOfBirth: data.dateOfBirth,
    gender: data.gender,
    bloodGroup: data.bloodGroup,
    tshirtSize: data.tshirtSize,
    bibName: data.bibName,
    emergencyName: data.emergencyName,
    emergencyRelation: data.emergencyRelation,
    emergencyPhone: data.emergencyPhone,
    medicalNotes: data.medicalNotes || undefined,
    city: data.city,
    state: data.state,
    pincode: data.pincode,
    country: data.country || "India",
    runningClub: data.runningClub || undefined,
    waiverAgreed: data.waiverAgreed,
  };
  const runnerPayload = data.raceLater
    ? { ...details, raceLater: true }
    : {
        ...details,
        categoryDistance: data.distance,
        selectedAddons: data.selectedAddons,
        couponCode: data.couponCode?.trim() || undefined,
        estimatedFinishTime: data.estimatedFinishTime || undefined,
      };

  let res;
  let signedIn = true;
  if (pending) {
    res = await api.runners.registerWithAccount({
      account: {
        firstName: pending.firstName,
        lastName: pending.lastName,
        email: pending.email,
        mobile: pending.mobile,
        password: pending.password,
      },
      registration: runnerPayload,
    });
    if (res.success && res.data) {
      await clearPendingRegistration();
      signedIn = Boolean(res.data.session);
      if (res.data.session) {
        await saveSession(res.data.session);
      }
    }
  } else if (ctx) {
    res = await api.runners.register(runnerPayload, ctx);
  } else {
    return { success: false, error: "Please sign in to complete your registration." };
  }

  if (!res.success || !res.data) {
    return { success: false, error: res.error ?? "We could not complete your registration. Please try again." };
  }

  return {
    success: true,
    raceLater: Boolean(res.data.raceLater),
    registrationNumber: res.data.registrationNumber ?? undefined,
    paymentStatus: res.data.paymentStatus ?? undefined,
    qrToken: res.data.qrToken ?? undefined,
    signedIn,
  };
}

/**
 * A runner who registered with "choose my race later" picks their race from the portal. Their saved
 * details become a race entry (priced by the API); the next step is paying for it, as for any registration.
 */
export async function chooseRunnerRace(rawData: unknown): Promise<RegisterRunnerResult> {
  const parsed = raceChoiceSchema.safeParse(rawData);
  if (!parsed.success) {
    return { success: false, error: "Please choose a race.", fieldErrors: fieldErrorsOf(parsed.error.issues) };
  }

  const ctx = await authContext();
  if (!ctx) return { success: false, error: "Your session has ended. Please sign in again." };

  const res = await api.runners.chooseRace(
    {
      categoryDistance: parsed.data.distance,
      selectedAddons: parsed.data.selectedAddons,
      couponCode: parsed.data.couponCode || undefined,
      estimatedFinishTime: parsed.data.estimatedFinishTime || undefined,
    },
    ctx,
  );
  if (!res.success || !res.data) {
    return { success: false, error: res.error ?? "We could not save your race. Please try again." };
  }

  revalidatePath("/dashboard/runner", "layout");
  return {
    success: true,
    raceLater: false,
    registrationNumber: res.data.registrationNumber ?? undefined,
    paymentStatus: res.data.paymentStatus ?? undefined,
    signedIn: true,
  };
}

/** Details for the confirmation page. Only the owner of the registration can read it. */
export async function getRegistrationDetails(regNo: string) {
  const ctx = await authContext();
  if (!ctx) return null;

  const res = await api.runners.get(regNo, ctx);
  if (!res.success || !res.data) return null;

  const r = res.data as Record<string, string | number | null>;
  // The confirmation page reads snake_case names.
  return {
    registration_number: String(r.registrationNumber),
    payment_status: String(r.paymentStatus ?? ""),
    qr_code_token: String(r.qrCodeToken ?? ""),
    first_name: String(r.firstName),
    last_name: String(r.lastName),
    distance: String(r.distance),
    race_title: String(r.raceTitle),
    bib_name: String(r.bibName),
    blood_group: String(r.bloodGroup),
    tshirt_size: String(r.tshirtSize),
    net_amount: Number(r.netAmount),
    email: String(r.email),
    phone: String(r.phone),
    city: String(r.city),
    state: String(r.state),
    created_at: String(r.createdAt),
  };
}

/** Submit a late-entry appeal for a closed race category (works for both signed-in and staged runners). */
export async function submitRunnerLateAppeal(input: {
  categoryId: string;
  reason: string;
}): Promise<{ success: boolean; appeal?: ApiRunnerLateAppeal; error?: string }> {
  const reason = input.reason.trim();
  if (reason.length < 5) {
    return { success: false, error: "Please explain why you need a late entry (at least 5 characters)." };
  }

  const ctx = await authContext();
  if (ctx) {
    const res = await api.runners.submitAppeal({ categoryId: input.categoryId, reason }, ctx);
    if (!res.success || !res.data) {
      return { success: false, error: res.error ?? "Could not submit your appeal. Please try again." };
    }
    revalidatePath("/dashboard/runner/race");
    return { success: true, appeal: res.data };
  }

  const pending = await getPendingRegistration();
  if (!pending) {
    return { success: false, error: "Please enter your account details first before submitting an appeal." };
  }

  const res = await api.runners.submitPublicAppeal({
    categoryId: input.categoryId,
    reason,
    email: pending.email,
    fullName: `${pending.firstName} ${pending.lastName}`.trim(),
    phone: pending.mobile,
  });
  if (!res.success || !res.data) {
    return { success: false, error: res.error ?? "Could not submit your appeal. Please try again." };
  }
  return { success: true, appeal: res.data };
}

/** Loads the current runner's (or staged applicant's) late-entry appeals. */
export async function getMyRunnerLateAppeals(): Promise<ApiRunnerLateAppeal[]> {
  const ctx = await authContext();
  if (ctx) {
    const res = await api.runners.myAppeals(ctx);
    return res.success && Array.isArray(res.data) ? res.data : [];
  }
  const pending = await getPendingRegistration();
  if (pending?.email) {
    const res = await api.runners.appealsByEmail(pending.email);
    return res.success && Array.isArray(res.data) ? res.data : [];
  }
  return [];
}

/**
 * Revokes the runner's chosen race category (even after payment, before kit collection)
 * and moves their saved profile details back to a draft so they can pick or appeal another race.
 */
export async function revokeRunnerRace(registrationNumber: string): Promise<{ success: boolean; error?: string }> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: "Please sign in again." };
  const reg = typeof registrationNumber === "string" ? registrationNumber.trim() : "";
  if (!reg || reg.length > 40) return { success: false, error: "Choose which race entry to revoke." };

  const res = await api.runners.revokeRace(ctx, reg);
  if (!res.success) {
    return { success: false, error: res.error ?? "Could not revoke your race category. Please try again." };
  }

  revalidatePath("/dashboard/runner");
  revalidatePath("/dashboard/runner/race");
  revalidatePath("/dashboard/runner/profile");
  return { success: true };
}
