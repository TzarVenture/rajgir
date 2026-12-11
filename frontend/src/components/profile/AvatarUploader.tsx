"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { buttonClasses } from "@/components/ui/Button";
import { Avatar } from "./Avatar";

const OUTPUT_SIZE = 512;
const MAX_PICK_BYTES = 12 * 1024 * 1024; // what the person may pick; it is shrunk to a small square before upload

/** Centre-crops the picture to a square, scales it to 512px and returns a JPEG (a few tens of KB). */
async function toSquareJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("no canvas");
    g.fillStyle = "#fff"; // transparent PNGs get a white background in the JPEG
    g.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    g.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) throw new Error("no blob");
    return blob;
  } finally {
    bitmap.close();
  }
}

/** Change or remove my profile photo. Works with or without a current photo. */
type Props = { open: boolean; onClose: () => void; name: string; currentUrl?: string | null };

/** Mounted only while open, so every opening starts with a clean state. */
export function AvatarUploader(props: Props) {
  return props.open ? <UploaderBody {...props} /> : null;
}

function UploaderBody({ open, onClose, name, currentUrl }: Props) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Free the preview picture when it is replaced or the dialog closes.
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  async function pick(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return setError("Use a JPEG, PNG or WebP photo.");
    if (file.size > MAX_PICK_BYTES) return setError("That photo is too large. Pick one under 12 MB.");
    try {
      const square = await toSquareJpeg(file);
      setBlob(square);
      setPreview(URL.createObjectURL(square));
    } catch {
      setError("We could not read that photo. Try another one.");
    }
  }

  async function call(method: "POST" | "DELETE") {
    setBusy(true);
    setError(null);
    try {
      let body: FormData | undefined;
      if (method === "POST") {
        if (!blob) return;
        body = new FormData();
        body.set("file", blob, "photo.jpg");
      }
      const res = await fetch("/api/profile/avatar", { method, body });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(res.status === 503 ? "Photo upload is not available right now. Please try again later." : (data?.error ?? "Could not save your photo. Try again."));
        return;
      }
      router.refresh();
      onClose();
    } catch {
      setError("We could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const shownUrl = preview ?? currentUrl ?? null;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Profile photo"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          {currentUrl && !blob ? (
            <button type="button" disabled={busy} onClick={() => void call("DELETE")} className={buttonClasses({ variant: "tertiary", size: "sm" })}>
              Remove photo
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className={buttonClasses({ variant: "secondary", size: "md" })}>
              Cancel
            </button>
            <button type="button" disabled={!blob || busy} onClick={() => void call("POST")} className={buttonClasses({ variant: "primary", size: "md" })}>
              {busy ? "Saving..." : "Save photo"}
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col items-center gap-4 py-2">
        <Avatar name={name} src={shownUrl} className="flex h-32 w-32 items-center justify-center rounded-full bg-gradient-to-b from-[#F0343C] to-[#CF1018] text-4xl font-bold text-white" />
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Choose a photo" onChange={(e) => void pick(e.target.files?.[0])} />
        <button type="button" onClick={() => input.current?.click()} className={buttonClasses({ variant: "secondary", size: "md" })}>
          {currentUrl || blob ? "Choose a different photo" : "Choose a photo"}
        </button>
        <p className="text-center text-xs text-charcoal-500">JPEG, PNG or WebP. It is cropped to a square. You can remove it any time.</p>
        {error ? (
          <p role="alert" className="w-full rounded-btn bg-[#FDECEC] px-3 py-2 text-center text-sm text-[#B4141A]">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
