"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LuFileCheck, LuTrash2, LuUpload } from "react-icons/lu";
import { Button, Notice } from "@/components/ui";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = "application/pdf,image/jpeg,image/png";

/** Upload / replace / remove the vendor's FSSAI certificate (stored privately; only staff can open it). */
export function FssaiDocumentCard({ hasDocument }: { hasDocument: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [pending, startTransition] = useTransition();

  const send = (method: "POST" | "DELETE", file?: File) => {
    setError("");
    setDone("");
    startTransition(async () => {
      try {
        let body: FormData | undefined;
        if (file) {
          body = new FormData();
          body.set("file", file);
        }
        const res = await fetch("/api/vendor/fssai-document", { method, body });
        const json = (await res.json().catch(() => null)) as { error?: string } | null;
        if (!res.ok) {
          setError(json?.error ?? "Something went wrong. Please try again.");
          return;
        }
        setDone(method === "POST" ? "Certificate uploaded. The expo team has been asked to verify it." : "Certificate removed.");
        router.refresh();
      } catch {
        setError("We could not reach the server. Check your connection and try again.");
      }
    });
  };

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_BYTES) return setError("The certificate must be 5 MB or smaller.");
    if (!ACCEPT.split(",").includes(file.type)) return setError("Upload a PDF, JPEG or PNG file.");
    send("POST", file);
  };

  return (
    <div className="space-y-3">
      {error ? <Notice tone="error">{error}</Notice> : null}
      {done ? <Notice tone="success">{done}</Notice> : null}
      <div className="flex flex-wrap items-center gap-3 rounded-card border border-charcoal-200 bg-surface-soft p-4">
        <LuFileCheck className={`h-6 w-6 ${hasDocument ? "text-emerald-600" : "text-charcoal-400"}`} aria-hidden />
        <p className="flex-1 text-sm text-charcoal-700">{hasDocument ? "Your certificate is on file." : "No certificate uploaded yet."}</p>
        <input ref={input} type="file" accept={ACCEPT} className="sr-only" onChange={onPick} aria-label="Choose FSSAI certificate" />
        <Button type="button" size="sm" variant="primary" icon={LuUpload} disabled={pending} onClick={() => input.current?.click()}>
          {pending ? "Working..." : hasDocument ? "Replace" : "Upload certificate"}
        </Button>
        {hasDocument ? (
          <Button type="button" size="sm" variant="secondary" icon={LuTrash2} disabled={pending} onClick={() => send("DELETE")}>
            Remove
          </Button>
        ) : null}
      </div>
    </div>
  );
}
