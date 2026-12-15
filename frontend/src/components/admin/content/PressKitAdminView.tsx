"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LuUpload } from "react-icons/lu";
import { contentChangedAction, deleteItemAction, updateItemAction } from "@/app/actions/adminContent";
import { Badge, Button, Field, Modal, Notice, TextInput } from "@/components/ui";
import type { ApiAdminMediaItem } from "@/lib/api";
import { formatBytes } from "@/lib/content/format";
import { tooLarge, uploadContentFile } from "@/lib/content/upload";
import { AdminActionProvider, AdminTable, FormActions, formatDateTime, td, useAdminAction } from "@/components/admin/shared";
import { ContentHeader, ContentStatusBadge, UploadProgress, fileInputClass } from "./common";

const PATH = "/admin/press-kit";

export function PressKitAdminView({ files, error }: { files: ApiAdminMediaItem[]; error: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-6">
      <ContentHeader
        current="/admin/press-kit"
        title="Press kit"
        description="Logos, fact sheets and high-resolution photos that journalists download from the Media page."
        action={
          <Button type="button" size="sm" variant="primary" icon={LuUpload} onClick={() => setOpen(true)}>
            Upload file
          </Button>
        }
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <AdminActionProvider>
        <Files files={files} />
        {open ? <UploadDialog onClose={() => setOpen(false)} /> : null}
      </AdminActionProvider>
    </div>
  );
}

function Files({ files }: { files: ApiAdminMediaItem[] }) {
  const { run, confirmRun, pending } = useAdminAction();
  return (
    <AdminTable caption="Press kit files" columns={["File", "Type", "Status", "Added", "Actions"]} isEmpty={files.length === 0} empty="No files yet.">
      {files.map((f) => (
        <tr key={f.id}>
          <td className={td}>
            <a href={f.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-charcoal-900 hover:text-brand-red">
              {f.title ?? f.originalName ?? "File"}
            </a>
            {f.caption ? <p className="text-xs text-charcoal-500">{f.caption}</p> : null}
            {f.source === "LINK" ? <p className="text-xs text-charcoal-500">Moved from the old media list (link only).</p> : null}
          </td>
          <td className={`${td} whitespace-nowrap`}>
            <Badge tone="neutral">{f.kind === "IMAGE" ? "Image" : (f.mime ?? "").includes("zip") ? "ZIP" : "PDF"}</Badge>{" "}
            <span className="text-xs text-charcoal-500">{formatBytes(f.bytes)}</span>
          </td>
          <td className={td}>
            <ContentStatusBadge status={f.status} />
          </td>
          <td className={`${td} whitespace-nowrap text-xs text-charcoal-600`}>{formatDateTime(f.createdAt)}</td>
          <td className={td}>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={pending}
                onClick={() => run(() => updateItemAction(f.id, { status: f.status === "PUBLISHED" ? "HIDDEN" : "PUBLISHED" }, PATH), f.status === "PUBLISHED" ? "File hidden." : "File is live.")}
              >
                {f.status === "PUBLISHED" ? "Hide" : "Show"}
              </Button>
              <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => confirmRun(`Delete "${f.title ?? "this file"}"?`, () => deleteItemAction(f.id, PATH), "File deleted.")}>
                Delete
              </Button>
            </div>
          </td>
        </tr>
      ))}
    </AdminTable>
  );
}

function UploadDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState({ title: "", caption: "" });
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!file) return setError("Choose a file.");
    const big = tooLarge(file);
    if (big) return setError(big);
    setError(null);
    setProgress(0);
    const res = await uploadContentFile("press-kit", file, { fields: { title: form.title.trim(), caption: form.caption.trim() }, onProgress: setProgress });
    setProgress(null);
    if (!res.ok) return setError(res.error ?? "Upload failed.");
    await contentChangedAction(PATH);
    router.refresh();
    onClose();
  }

  return (
    <Modal open onClose={progress === null ? onClose : () => undefined} title="Upload a press-kit file">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Field htmlFor="pk-file" label="File (PDF, ZIP up to 25 MB; JPEG, PNG, WebP up to 15 MB)" required>
          <input id="pk-file" type="file" accept="application/pdf,application/zip,image/jpeg,image/png,image/webp" className={fileInputClass} onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />
        </Field>
        <Field htmlFor="pk-title" label="Title" required hint='For example "Official logo (PNG, transparent)".'>
          <TextInput id="pk-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={2} maxLength={160} />
        </Field>
        <Field htmlFor="pk-caption" label="Description (optional)">
          <TextInput id="pk-caption" value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} maxLength={500} />
        </Field>
        {progress !== null ? <UploadProgress label="Uploading" fraction={progress} /> : null}
        <FormActions onCancel={onClose} pending={progress !== null} submitLabel="Upload" />
      </form>
    </Modal>
  );
}
