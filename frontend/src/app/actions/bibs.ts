"use server";

import { revalidatePath } from "next/cache";
import { api, type ApiBibStatus } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import type { ActionResult } from "@/app/actions/dashboard";

const SIGNED_OUT = "Your session has ended. Please sign in again.";

async function call<T>(fn: (ctx: NonNullable<Awaited<ReturnType<typeof authContext>>>) => Promise<{ success: boolean; data?: T; error?: string }>, fallback: string): Promise<ActionResult<T>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await fn(ctx);
  if (!res.success) return { success: false, error: res.error ?? fallback };
  revalidatePath("/admin/bibs");
  revalidatePath("/admin/registrations");
  revalidatePath("/dashboard/runner", "layout");
  return { success: true, data: res.data };
}

export async function createBibAction(payload: {
  bibNumber: string;
  rfidTag?: string | null;
  registrationNumber?: string | null;
  raceCategoryId?: string | null;
  status?: ApiBibStatus;
  notes?: string | null;
}) {
  return call((ctx) => api.adminBibs.create(payload, ctx), "Could not create bib.");
}

export async function updateBibAction(
  id: string,
  payload: { bibNumber?: string; rfidTag?: string | null; status?: ApiBibStatus; registrationNumber?: string | null; notes?: string | null },
) {
  return call((ctx) => api.adminBibs.update(id, payload, ctx), "Could not update bib.");
}

export async function deleteBibAction(id: string) {
  return call((ctx) => api.adminBibs.remove(id, ctx), "Could not delete bib.");
}

export async function removeRunnerBibAction(registrationNumber: string) {
  return call((ctx) => api.adminBibs.removeByRegistration(registrationNumber, ctx), "Could not remove bib.");
}

export async function autoAllocateBibAction(registrationNumber: string) {
  return call((ctx) => api.adminBibs.autoAllocateOne(registrationNumber, ctx), "Could not auto-allocate bib.");
}

export async function autoAllocateAllBibsAction() {
  return call((ctx) => api.adminBibs.autoAllocateAll(ctx), "Could not auto-allocate bibs.");
}

export async function previewAutoAllocateBibsAction() {
  return call((ctx) => api.adminBibs.previewAutoAllocate(ctx), "Could not load allocation preview.");
}

export async function exportBibsCsvAction(format: "printer" | "timing") {
  return call((ctx) => api.adminBibs.exportCsv(format, ctx), "Could not export bibs CSV.");
}

export async function bulkUploadBibsAction(items: Array<{ registrationNumber: string; bibNumber: string; rfidTag?: string | null }>) {
  return call((ctx) => api.adminBibs.bulkUpload(items, ctx), "Bulk upload failed.");
}
