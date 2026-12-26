"use server";

import { revalidatePath } from "next/cache";
import { api, type ApiExpoStall, type ApiVendorMessage, type ApiVendorProduct, type ApiVendorProductInput, type CallContext } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import type { ActionResult } from "@/app/actions/dashboard";
import { VENDOR_PRODUCT_KIND_OPTIONS } from "@/lib/vendors";

/**
 * Vendor product lists, their review, stall edits and the vendor <-> expo desk thread, for both portals. Each action
 * only forwards the request as the signed-in user: the API decides who may do what, validates everything and keeps
 * the history. Every change refreshes both the vendor's pages and the admin console.
 */
const SIGNED_OUT = "Your session has ended. Please sign in again.";

type Outcome<T> = { success: boolean; data?: T; error?: string };

async function call<T>(fn: (ctx: CallContext) => Promise<Outcome<T>>, fallback: string): Promise<ActionResult<T>> {
  const ctx = await authContext();
  if (!ctx) return { success: false, error: SIGNED_OUT };
  const res = await fn(ctx);
  if (!res.success) return { success: false, error: res.error ?? fallback };
  revalidatePath("/dashboard/vendor", "layout");
  revalidatePath("/admin", "layout");
  return { success: true, data: res.data };
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const id = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : "");
const bad = <T>(error: string): ActionResult<T> => ({ success: false, error });
const KINDS = new Set(VENDOR_PRODUCT_KIND_OPTIONS.map(([v]) => v));

/** A price in whole rupees, or null when left empty. */
function price(v: unknown): number | null | "bad" {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[,₹\s]/g, ""));
  return Number.isInteger(n) && n >= 0 && n <= 1_000_000 ? n : "bad";
}

function productInput(raw: Partial<ApiVendorProductInput>, partial: boolean): ApiVendorProductInput | string {
  const out: Partial<ApiVendorProductInput> = {};
  if (!partial || raw.name !== undefined) {
    const name = text(raw.name, 120);
    if (name.length < 2) return "Give the product a name.";
    out.name = name;
  }
  if (!partial || raw.description !== undefined) {
    const description = text(raw.description, 600);
    if (description.length < 3) return "Describe the product in a few words.";
    out.description = description;
  }
  if (!partial || raw.kind !== undefined) {
    if (!KINDS.has(String(raw.kind))) return "Choose what kind of product it is.";
    out.kind = String(raw.kind);
  }
  for (const key of ["priceMin", "priceMax"] as const) {
    if (!partial || raw[key] !== undefined) {
      const p = price(raw[key]);
      if (p === "bad") return "Prices must be whole rupees.";
      out[key] = p;
    }
  }
  if (out.priceMin != null && out.priceMax != null && out.priceMax < out.priceMin) return "The highest price cannot be lower than the lowest price.";
  return out as ApiVendorProductInput;
}

// ---------------------------------------------------------------------------------------------
// Vendor
// ---------------------------------------------------------------------------------------------

export async function createVendorProductAction(payload: ApiVendorProductInput): Promise<ActionResult<{ product: ApiVendorProduct; status: string }>> {
  const input = productInput(payload, false);
  if (typeof input === "string") return bad(input);
  return call((ctx) => api.partners.createVendorProduct(input, ctx), "Could not add the product.");
}

export async function updateVendorProductAction(productId: string, payload: Partial<ApiVendorProductInput>): Promise<ActionResult<{ product: ApiVendorProduct; status: string }>> {
  if (!id(productId)) return bad("Unknown product.");
  const input = productInput(payload, true);
  if (typeof input === "string") return bad(input);
  return call((ctx) => api.partners.updateVendorProduct(productId, input, ctx), "Could not save the product.");
}

export async function deleteVendorProductAction(productId: string): Promise<ActionResult<{ deleted: boolean; status: string }>> {
  if (!id(productId)) return bad("Unknown product.");
  return call((ctx) => api.partners.deleteVendorProduct(productId, ctx), "Could not remove the product.");
}

export async function submitVendorProductsAction(
  stallId?: string,
): Promise<ActionResult<{ status: string; reserved: { stallNumber: string; expoZone: string; heldUntil: string } | null }>> {
  const stall = stallId ? id(stallId) : undefined;
  if (stallId && !stall) return bad("Unknown stall.");
  return call((ctx) => api.partners.submitVendorProducts(stall, ctx), "Could not send your product list.");
}

export async function sendVendorMessageAction(body: string): Promise<ActionResult<ApiVendorMessage>> {
  const t = text(body, 2000);
  if (!t) return bad("Write a message first.");
  return call((ctx) => api.partners.postVendorMessage(t, ctx), "Could not send the message.");
}

// ---------------------------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------------------------

export async function reviewVendorProductsAction(
  vendorId: string,
  decision: "APPROVE" | "CHANGES" | "REJECT",
  note?: string,
  items?: Array<{ id: string; status: "APPROVED" | "REJECTED"; note?: string }>,
  version?: string,
): Promise<ActionResult<{ status: string; approved: number; rejected: number }>> {
  if (!id(vendorId)) return bad("Unknown vendor.");
  if (!["APPROVE", "CHANGES", "REJECT"].includes(decision)) return bad("Unknown decision.");
  const n = text(note, 500) || undefined;
  if (decision !== "APPROVE" && !n) return bad("Tell the vendor what to change.");
  const list = (items ?? [])
    .filter((i) => id(i.id) && (i.status === "APPROVED" || i.status === "REJECTED"))
    .slice(0, 40)
    .map((i) => ({ id: i.id, status: i.status, note: text(i.note, 300) || undefined }));
  return call((ctx) => api.admin.reviewVendorProducts(vendorId, { decision, note: n, items: list, version }, ctx), "Could not save the review.");
}

export async function staffVendorMessageAction(vendorId: string, body: string, internal = false): Promise<ActionResult<ApiVendorMessage>> {
  if (!id(vendorId)) return bad("Unknown vendor.");
  const t = text(body, 2000);
  if (!t) return bad("Write a message first.");
  return call((ctx) => api.admin.vendorMessage(vendorId, { body: t, internal: Boolean(internal) }, ctx), "Could not send the message.");
}

export async function updateExpoStallAction(
  stallId: string,
  payload: {
    stallNumber?: string;
    expoZone?: string;
    stallSize?: string;
    allowedCategory?: string | null;
    fee?: number;
    powerFee?: number | null;
    moveInSlot?: string | null;
    notes?: string | null;
    version?: string;
  },
): Promise<ActionResult<ApiExpoStall>> {
  if (!id(stallId)) return bad("Unknown stall.");
  if (payload.fee !== undefined && (!Number.isInteger(payload.fee) || payload.fee < 1)) return bad("The stall fee must be at least ₹1.");
  if (payload.powerFee != null && (!Number.isInteger(payload.powerFee) || payload.powerFee < 0)) return bad("The power charge must be ₹0 or more.");
  return call((ctx) => api.admin.updateStall(stallId, payload, ctx), "Could not save the stall.");
}
