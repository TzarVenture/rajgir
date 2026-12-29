"use client";

import { keepSessionAction } from "@/app/actions/adminContent";
import type { ApiFeedMedia } from "@/lib/api";

const MB = 1024 * 1024;
/** Same limits as the API, checked first so nobody waits for a doomed upload. */
export const FEED_LIMITS = { image: 15 * MB, video: 60 * MB, images: 4 } as const;
const MAX_SIDE = 1920;

export interface PreparedFile {
  file: File;
  width?: number;
  height?: number;
}

/**
 * Photos are redrawn at most 1920px wide or high before upload: smaller, and without the camera's metadata
 * (which can carry the place a photo was taken). Videos are sent as they are.
 */
export async function prepareFile(file: File): Promise<PreparedFile> {
  if (!file.type.startsWith("image/")) return { file };
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("no canvas");
    g.fillStyle = "#fff"; // transparent pictures get a white background in the JPEG
    g.fillRect(0, 0, width, height);
    g.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) throw new Error("no blob");
    return { file: new File([blob], "photo.jpg", { type: "image/jpeg" }), width, height };
  } finally {
    bitmap.close();
  }
}

type Outcome = { ok: true; data: ApiFeedMedia } | { ok: false; error: string };

function send(form: FormData, onProgress: (fraction: number) => void): Promise<{ status: number; body: (ApiFeedMedia & { error?: string }) | null }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/feed/upload");
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.response as (ApiFeedMedia & { error?: string }) | null });
    xhr.onerror = () => resolve({ status: 0, body: null });
    xhr.ontimeout = () => resolve({ status: 0, body: null });
    xhr.timeout = 300_000;
    xhr.send(form);
  });
}

/** Uploads one prepared file. A lapsed session is renewed once and the upload retried. */
export async function uploadFeedFile({ file, width, height }: PreparedFile, onProgress: (fraction: number) => void): Promise<Outcome> {
  const form = () => {
    const f = new FormData();
    f.set("file", file, file.name);
    if (width) f.set("width", String(width));
    if (height) f.set("height", String(height));
    return f;
  };
  let res = await send(form(), onProgress);
  if (res.status === 401) {
    const renewed = await keepSessionAction().catch(() => null);
    if (renewed?.success) res = await send(form(), onProgress);
  }
  if (res.status === 0) return { ok: false, error: "The upload did not finish. Check your connection and try again." };
  if (res.status >= 400 || !res.body) return { ok: false, error: res.body?.error ?? "Upload failed." };
  return { ok: true, data: res.body };
}
