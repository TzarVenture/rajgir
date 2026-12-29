"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LuFileUp } from "react-icons/lu";
import { uploadRequestedVendorDocumentAction } from "@/app/actions/vendorOps";
import type { ApiVendorDocumentRequest } from "@/lib/api";
import { DOC_REQUEST_STATUS_LABEL, DOC_REQUEST_STATUS_TONE } from "@/lib/vendors";
import { Badge, Button, Notice } from "@/components/ui";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "");

export function VendorDocumentRequests({ requests }: { requests: ApiVendorDocumentRequest[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (requests.length === 0) return null;

  const upload = async (requestId: string, file: File | undefined) => {
    if (!file || busyId) return;
    setBusyId(requestId);
    setError(null);
    setNotice(null);
    const fd = new FormData();
    fd.set("file", file);
    const res = await uploadRequestedVendorDocumentAction(requestId, fd);
    setBusyId(null);
    if (!res.success) {
      setError(res.error ?? "Could not upload the document.");
      return;
    }
    setNotice("Document uploaded. The expo team has been notified.");
    router.refresh();
  };

  return (
    <div className="space-y-3">
      {notice ? (
        <Notice tone="success" title="Uploaded">
          {notice}
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="error" title="Upload failed">
          {error}
        </Notice>
      ) : null}

      <ul className="space-y-3">
        {requests.map((req) => {
          const canUpload = req.status === "REQUESTED" || req.status === "REJECTED" || req.status === "UPLOADED";
          return (
            <li key={req.id} className="rounded-xl border border-charcoal-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-charcoal-900">{req.title}</p>
                    <Badge tone={DOC_REQUEST_STATUS_TONE[req.status] ?? "neutral"}>{DOC_REQUEST_STATUS_LABEL[req.status] ?? req.status}</Badge>
                  </div>
                  {req.description ? <p className="mt-1 text-sm text-charcoal-600">{req.description}</p> : null}
                  {req.uploadedAt ? (
                    <p className="mt-1 text-xs text-charcoal-500">
                      Last upload: {req.docFilename ?? "file"} ({when(req.uploadedAt)})
                    </p>
                  ) : null}
                  {req.adminNote ? <p className="mt-1 text-xs font-medium text-amber-800">Organisers: {req.adminNote}</p> : null}
                </div>
                {canUpload ? (
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="file"
                      accept="application/pdf,image/jpeg,image/png"
                      className="sr-only"
                      disabled={busyId !== null}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        void upload(req.id, file);
                      }}
                    />
                    <Button type="button" size="sm" variant="secondary" icon={LuFileUp} disabled={busyId !== null} loading={busyId === req.id} onClick={(e) => (e.currentTarget.previousElementSibling as HTMLInputElement | null)?.click()}>
                      {req.status === "UPLOADED" ? "Replace file" : "Upload file"}
                    </Button>
                  </label>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
