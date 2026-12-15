"use client";

import { keepSessionAction } from "@/app/actions/adminContent";

export type UploadTarget = "album-photo" | "video" | "community-photo" | "press-kit" | "press-cover" | "press-attachment";

export interface UploadOutcome<T = Record<string, unknown>> {
  ok: boolean;
  data?: T;
  error?: string;
}

const MB = 1024 * 1024;
/** Same limits as the API, checked first so nobody waits for a doomed upload. */
export const UPLOAD_LIMITS = { image: 15 * MB, video: 60 * MB, document: 25 * MB } as const;

export function tooLarge(file: File): string | null {
  const limit = file.type.startsWith("video/") ? UPLOAD_LIMITS.video : file.type.startsWith("image/") ? UPLOAD_LIMITS.image : UPLOAD_LIMITS.document;
  return file.size > limit ? `${file.name} is ${(file.size / MB).toFixed(1)} MB; the limit is ${limit / MB} MB.` : null;
}

function send<T>(url: string, form: FormData, onProgress?: (fraction: number) => void): Promise<{ status: number; body: (T & { error?: string }) | null }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.responseType = "json";
    if (onProgress) xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.response as (T & { error?: string }) | null });
    xhr.onerror = () => resolve({ status: 0, body: null });
    xhr.ontimeout = () => resolve({ status: 0, body: null });
    xhr.timeout = 300_000;
    xhr.send(form);
  });
}

/** Uploads one file through /api/admin/content/upload. A lapsed session is renewed once and the upload retried. */
export async function uploadContentFile<T = Record<string, unknown>>(
  target: UploadTarget,
  file: File,
  options: { id?: string; fields?: Record<string, string | undefined>; onProgress?: (fraction: number) => void } = {},
): Promise<UploadOutcome<T>> {
  const params = new URLSearchParams({ target });
  if (options.id) params.set("id", options.id);
  const url = `/api/admin/content/upload?${params.toString()}`;
  const form = () => {
    const f = new FormData();
    f.set("file", file, file.name);
    for (const [k, v] of Object.entries(options.fields ?? {})) if (v) f.set(k, v);
    return f;
  };

  let res = await send<T>(url, form(), options.onProgress);
  if (res.status === 401) {
    const renewed = await keepSessionAction().catch(() => null);
    if (renewed?.success) res = await send<T>(url, form(), options.onProgress);
  }
  if (res.status === 0) return { ok: false, error: `${file.name}: the upload did not finish. Check your connection and try again.` };
  if (res.status >= 400 || !res.body) return { ok: false, error: `${file.name}: ${res.body?.error ?? "upload failed."}` };
  return { ok: true, data: res.body };
}
