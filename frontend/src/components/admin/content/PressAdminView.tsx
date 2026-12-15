"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LuArrowLeft, LuExternalLink, LuPaperclip, LuPlus } from "react-icons/lu";
import {
  contentChangedAction,
  createPressAction,
  deletePressAction,
  pressStatusAction,
  removePressFileAction,
  updatePressAction,
} from "@/app/actions/adminContent";
import { Button, Field, Modal, Notice, TextInput, Textarea } from "@/components/ui";
import type { ApiAdminPressRelease, ApiAdminPressSummary } from "@/lib/api";
import { paragraphs } from "@/lib/content/format";
import { tooLarge, uploadContentFile, type UploadTarget } from "@/lib/content/upload";
import { AdminActionProvider, AdminTable, FormActions, formatDateTime, td, useAdminAction } from "@/components/admin/shared";
import { ContentHeader, ContentStatusBadge, fileInputClass, useNow } from "./common";

const MAX_BODY = 50_000;

// ------------------------------------------------------------------ list

export function PressListAdminView({ releases, error }: { releases: ApiAdminPressSummary[]; error: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-6">
      <ContentHeader
        current="/admin/press-releases"
        title="Press releases"
        description="Write, schedule and publish announcements for the Media page. A release goes live at its publish time; until then only staff see it."
        action={
          <Button type="button" size="sm" variant="primary" icon={LuPlus} onClick={() => setOpen(true)}>
            New press release
          </Button>
        }
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <AdminActionProvider>
        <AdminTable caption="Press releases" columns={["Title", "Status", "Publish time", "Last edit", ""]} isEmpty={releases.length === 0} empty="No press releases yet.">
          {releases.map((r) => (
            <tr key={r.id}>
              <td className={td}>
                <Link href={`/admin/press-releases/${r.id}`} className="font-semibold text-charcoal-900 hover:text-brand-red">
                  {r.title}
                </Link>
                <p className="line-clamp-1 text-xs text-charcoal-500">{r.summary}</p>
              </td>
              <td className={td}>
                <ContentStatusBadge status={r.status} publishedAt={r.publishedAt} />
              </td>
              <td className={`${td} whitespace-nowrap text-xs text-charcoal-600`}>{r.publishedAt ? formatDateTime(r.publishedAt) : "—"}</td>
              <td className={`${td} whitespace-nowrap text-xs text-charcoal-600`}>{formatDateTime(r.updatedAt)}</td>
              <td className={td}>
                <Link href={`/admin/press-releases/${r.id}`} className="text-sm font-semibold text-brand-red hover:underline">
                  Open
                </Link>
              </td>
            </tr>
          ))}
        </AdminTable>
        {open ? <NewPressDialog onClose={() => setOpen(false)} /> : null}
      </AdminActionProvider>
    </div>
  );
}

function NewPressDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { run, pending } = useAdminAction();
  const [form, setForm] = useState({ title: "", summary: "", body: "" });
  return (
    <Modal open onClose={onClose} title="New press release" size="lg">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            async () => {
              const res = await createPressAction({ title: form.title.trim(), summary: form.summary.trim(), body: form.body });
              if (res.success && res.data) router.push(`/admin/press-releases/${res.data.id}`);
              return res;
            },
            "Draft saved. Add a cover, then publish or schedule it.",
            onClose,
          );
        }}
      >
        <PressFields form={form} setForm={setForm} />
        <FormActions onCancel={onClose} pending={pending} submitLabel="Save draft" />
      </form>
    </Modal>
  );
}

type PressForm = { title: string; summary: string; body: string };

function PressFields({ form, setForm }: { form: PressForm; setForm: (f: PressForm) => void }) {
  return (
    <>
      <Field htmlFor="pr-title" label="Headline" required>
        <TextInput id="pr-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={5} maxLength={200} />
      </Field>
      <Field htmlFor="pr-summary" label="Summary" required hint="One or two sentences, shown in lists and link previews.">
        <Textarea id="pr-summary" rows={2} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} required minLength={10} maxLength={500} />
      </Field>
      <Field htmlFor="pr-body" label="Text" required hint={`Plain text. Leave a blank line between paragraphs. ${form.body.length.toLocaleString("en-IN")} / ${MAX_BODY.toLocaleString("en-IN")} characters.`}>
        <Textarea id="pr-body" rows={14} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required maxLength={MAX_BODY} />
      </Field>
    </>
  );
}

// ------------------------------------------------------------------ editor

export function PressEditorView({ release, error }: { release: ApiAdminPressRelease | null; error: string | null }) {
  return (
    <div className="space-y-6">
      <Link href="/admin/press-releases" className="inline-flex items-center gap-1.5 text-sm font-semibold text-charcoal-600 hover:text-brand-red">
        <LuArrowLeft className="h-4 w-4" aria-hidden /> All press releases
      </Link>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {release ? (
        <AdminActionProvider>
          <PressEditor key={release.updatedAt} release={release} />
        </AdminActionProvider>
      ) : null}
    </div>
  );
}

/** "2027-11-21T06:30" in India time, for a datetime-local input. */
function toLocalInput(iso: string | null): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 60 * 60 * 1000);
  const ist = new Date(d.getTime() + 330 * 60 * 1000);
  return ist.toISOString().slice(0, 16);
}

/** The datetime-local value is India time (+05:30). */
const fromLocalInput = (value: string) => new Date(`${value}:00+05:30`).toISOString();

function PressEditor({ release }: { release: ApiAdminPressRelease }) {
  const router = useRouter();
  const { run, confirmRun, pending } = useAdminAction();
  const [form, setForm] = useState<PressForm & { slug: string }>({ title: release.title, summary: release.summary, body: release.body, slug: release.slug });
  const [schedule, setSchedule] = useState(false);
  const [when, setWhen] = useState(() => toLocalInput(release.status === "PUBLISHED" ? release.publishedAt : null));
  const [preview, setPreview] = useState(false);
  const now = useNow();
  const live = release.status === "PUBLISHED" && release.publishedAt && new Date(release.publishedAt).getTime() <= now;
  const dirty = form.title !== release.title || form.summary !== release.summary || form.body !== release.body || form.slug !== release.slug;

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <form
        className="space-y-4 rounded-card border border-charcoal-200 bg-white p-5"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => updatePressAction(release.id, { title: form.title.trim(), summary: form.summary.trim(), body: form.body, slug: form.slug.trim() }), "Saved.");
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-barlow text-2xl font-bold text-charcoal-900">Edit press release</h1>
          <ContentStatusBadge status={release.status} publishedAt={release.publishedAt} />
        </div>
        <PressFields form={form} setForm={(f) => setForm({ ...form, ...f })} />
        <Field htmlFor="pr-slug" label="Web address" hint={`/media/press-releases/${form.slug || "..."} — changing it breaks links already shared.`}>
          <TextInput id="pr-slug" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} required minLength={3} maxLength={140} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" size="md" onClick={() => setPreview(true)}>
            Preview
          </Button>
          <Button type="submit" variant="primary" size="md" loading={pending} disabled={!dirty}>
            Save changes
          </Button>
        </div>
      </form>

      <aside className="space-y-4">
        <section className="space-y-3 rounded-card border border-charcoal-200 bg-white p-5">
          <h2 className="text-base font-extrabold text-charcoal-900">Publishing</h2>
          <p className="text-sm text-charcoal-600">
            {live ? (
              <>Live since {formatDateTime(release.publishedAt)}.</>
            ) : release.status === "PUBLISHED" ? (
              <>Scheduled for {formatDateTime(release.publishedAt)} (India time).</>
            ) : release.status === "HIDDEN" ? (
              "Hidden: not on the website."
            ) : (
              "Draft: not on the website."
            )}
          </p>
          {live ? (
            <Link href={`/media/press-releases/${release.slug}`} target="_blank" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-red hover:underline">
              View on the website <LuExternalLink className="h-3.5 w-3.5" aria-hidden />
            </Link>
          ) : null}
          {dirty ? <Notice tone="warning">Save your changes before publishing.</Notice> : null}
          {release.status !== "PUBLISHED" || !live ? (
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm text-charcoal-700">
                <input type="checkbox" checked={schedule} onChange={(e) => setSchedule(e.target.checked)} className="h-4 w-4 accent-brand-red" />
                Schedule for later
              </label>
              {schedule ? (
                <Field htmlFor="pr-when" label="Publish at (India time)">
                  <TextInput id="pr-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                </Field>
              ) : null}
              <Button
                type="button"
                variant="primary"
                size="md"
                fullWidth
                disabled={pending || dirty || (schedule && !when)}
                onClick={() =>
                  run(
                    () => pressStatusAction(release.id, "PUBLISHED", schedule ? fromLocalInput(when) : new Date().toISOString()),
                    schedule ? "Scheduled." : "Published.",
                  )
                }
              >
                {schedule ? "Schedule" : "Publish now"}
              </Button>
            </div>
          ) : null}
          {release.status === "PUBLISHED" ? (
            <Button type="button" variant="secondary" size="md" fullWidth disabled={pending} onClick={() => run(() => pressStatusAction(release.id, "HIDDEN"), "Taken off the website.")}>
              {live ? "Unpublish" : "Cancel schedule"}
            </Button>
          ) : null}
        </section>

        <FileSlot
          title="Cover image"
          hint="JPEG, PNG or WebP, ideally 1600×900. Shown at the top and in link previews."
          accept="image/jpeg,image/png,image/webp"
          target="press-cover"
          releaseId={release.id}
          current={release.coverUrl ? { url: release.coverUrl, label: "Current cover", image: true } : null}
          onRemove={() => run(() => removePressFileAction(release.id, "cover"), "Cover removed.")}
          onDone={() => router.refresh()}
        />
        <FileSlot
          title="Attachment"
          hint="A PDF (or ZIP / image) visitors can download, up to 25 MB."
          accept="application/pdf,application/zip,image/jpeg,image/png,image/webp"
          target="press-attachment"
          releaseId={release.id}
          current={release.attachmentUrl ? { url: release.attachmentUrl, label: release.attachmentName ?? "Attachment", image: false } : null}
          onRemove={() => run(() => removePressFileAction(release.id, "attachment"), "Attachment removed.")}
          onDone={() => router.refresh()}
        />

        <Button
          type="button"
          variant="tertiary"
          size="md"
          disabled={pending}
          onClick={() =>
            confirmRun(
              `Delete "${release.title}"? Its cover and attachment are removed too.`,
              async () => {
                const res = await deletePressAction(release.id);
                if (res.success) router.push("/admin/press-releases");
                return res;
              },
              "Press release deleted.",
            )
          }
        >
          Delete press release
        </Button>
      </aside>

      <Modal open={preview} onClose={() => setPreview(false)} title="Preview" size="xl">
        <article className="space-y-4">
          {release.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={release.coverUrl} alt="" className="aspect-[16/9] w-full rounded-lg object-cover" />
          ) : null}
          <h2 className="font-barlow text-3xl font-bold text-charcoal-900">{form.title}</h2>
          <p className="text-base font-semibold text-charcoal-700">{form.summary}</p>
          {paragraphs(form.body).map((p, i) => (
            <p key={i} className="whitespace-pre-line text-sm leading-relaxed text-charcoal-800">
              {p}
            </p>
          ))}
        </article>
      </Modal>
    </div>
  );
}

function FileSlot({
  title,
  hint,
  accept,
  target,
  releaseId,
  current,
  onRemove,
  onDone,
}: {
  title: string;
  hint: string;
  accept: string;
  target: UploadTarget;
  releaseId: string;
  current: { url: string; label: string; image: boolean } | null;
  onRemove: () => void;
  onDone: () => void;
}) {
  const { pending } = useAdminAction();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File | undefined) {
    if (!file) return;
    const big = tooLarge(file);
    if (big) return setError(big);
    setError(null);
    setBusy(true);
    const res = await uploadContentFile(target, file, { id: releaseId });
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "Upload failed.");
    await contentChangedAction("/admin/press-releases");
    onDone();
  }

  return (
    <section className="space-y-3 rounded-card border border-charcoal-200 bg-white p-5">
      <h2 className="text-base font-extrabold text-charcoal-900">{title}</h2>
      {current ? (
        current.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={current.url} alt={current.label} className="aspect-[16/9] w-full rounded-lg bg-charcoal-100 object-cover" />
        ) : (
          <a href={current.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-red hover:underline">
            <LuPaperclip className="h-4 w-4" aria-hidden /> {current.label}
          </a>
        )
      ) : null}
      <p className="text-xs text-charcoal-500">{hint}</p>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <input
        type="file"
        accept={accept}
        aria-label={`${current ? "Replace" : "Upload"} ${title.toLowerCase()}`}
        className={fileInputClass}
        disabled={busy}
        onChange={(e) => {
          void upload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {busy ? <p className="text-sm text-charcoal-600" role="status">Uploading…</p> : null}
      {current ? (
        <Button type="button" variant="secondary" size="sm" disabled={pending || busy} onClick={onRemove}>
          Remove
        </Button>
      ) : null}
    </section>
  );
}
