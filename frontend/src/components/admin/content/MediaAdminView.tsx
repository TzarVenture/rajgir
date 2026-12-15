"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LuImage, LuLink, LuPlus, LuUpload } from "react-icons/lu";
import { addVideoLinkAction, contentChangedAction, createAlbumAction, deleteItemAction, updateItemAction } from "@/app/actions/adminContent";
import { Button, Field, Modal, Notice, Select, TextInput, Textarea } from "@/components/ui";
import type { ApiAdminAlbum, ApiAdminMediaItem, ApiGallerySection } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/content/format";
import { tooLarge, uploadContentFile } from "@/lib/content/upload";
import { AdminActionProvider, FormActions, useAdminAction } from "@/components/admin/shared";
import { ContentHeader, ContentStatusBadge, SECTION_LABEL, UploadProgress, fileInputClass } from "./common";

type Race = { id: string; label: string };

export function MediaAdminView({ tab, albums, videos, races, error }: { tab: "albums" | "videos"; albums: ApiAdminAlbum[]; videos: ApiAdminMediaItem[]; races: Race[]; error: string | null }) {
  return (
    <div className="space-y-6">
      <ContentHeader
        current="/admin/media"
        title="Photos & videos"
        description="Albums and videos for the Media page (event photography) and the Results page (race-day photos runners find by bib). Nothing is public until you publish it."
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <nav aria-label="Media type" className="flex gap-1 border-b border-charcoal-200">
        {(["albums", "videos"] as const).map((t) => (
          <Link
            key={t}
            href={t === "albums" ? "/admin/media" : "/admin/media?tab=videos"}
            aria-current={t === tab ? "page" : undefined}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-bold ${t === tab ? "border-brand-red text-charcoal-900" : "border-transparent text-charcoal-500 hover:text-charcoal-800"}`}
          >
            {t === "albums" ? "Photo albums" : "Videos"}
          </Link>
        ))}
      </nav>
      <AdminActionProvider>{tab === "albums" ? <Albums albums={albums} races={races} /> : <Videos videos={videos} />}</AdminActionProvider>
    </div>
  );
}

// ------------------------------------------------------------------ albums

function Albums({ albums, races }: { albums: ApiAdminAlbum[]; races: Race[] }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<"" | ApiGallerySection>("");
  const shown = albums.filter((a) => !filter || a.section === filter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-charcoal-600">
          Show
          <Select value={filter} onChange={(e) => setFilter(e.target.value as "" | ApiGallerySection)} className="w-48">
            <option value="">All albums</option>
            <option value="EVENT">Media page</option>
            <option value="RACE_DAY">Results page</option>
          </Select>
        </label>
        <Button type="button" size="sm" variant="primary" icon={LuPlus} onClick={() => setOpen(true)}>
          New album
        </Button>
      </div>

      {shown.length === 0 ? (
        <div className="rounded-card border border-dashed border-charcoal-300 bg-white p-10 text-center text-sm text-charcoal-500">No albums yet. Create one, then upload photos to it.</div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {shown.map((a) => (
            <li key={a.id}>
              <Link href={`/admin/media/${a.id}`} className="group block overflow-hidden rounded-card border border-charcoal-200 bg-white hover:border-charcoal-400">
                <div className="relative aspect-[4/3] bg-charcoal-100">
                  {a.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.coverUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full items-center justify-center text-charcoal-400">
                      <LuImage className="h-10 w-10" aria-hidden />
                    </span>
                  )}
                  <span className="absolute left-2 top-2">
                    <ContentStatusBadge status={a.status} />
                  </span>
                </div>
                <div className="space-y-1 p-4">
                  <p className="font-bold text-charcoal-900 group-hover:text-brand-red">{a.title}</p>
                  <p className="text-xs text-charcoal-500">
                    {SECTION_LABEL[a.section]} · {a.itemCount} photos{a.eventDate ? ` · ${formatDate(a.eventDate)}` : ""}
                    {a.raceCategory ? ` · ${a.raceCategory.distance}` : ""}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {open ? <NewAlbumDialog races={races} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

function NewAlbumDialog({ races, onClose }: { races: Race[]; onClose: () => void }) {
  const router = useRouter();
  const { run, pending } = useAdminAction();
  const [form, setForm] = useState({ title: "", description: "", section: "EVENT" as ApiGallerySection, raceCategoryId: "", eventDate: "" });
  return (
    <Modal open onClose={onClose} title="New album">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            async () => {
              const res = await createAlbumAction({
                title: form.title.trim(),
                description: form.description.trim() || null,
                section: form.section,
                raceCategoryId: form.raceCategoryId || null,
                eventDate: form.eventDate || null,
              });
              if (res.success && res.data) router.push(`/admin/media/${res.data.id}`);
              return res;
            },
            "Album created. Upload photos next.",
            onClose,
          );
        }}
      >
        <Field htmlFor="al-title" label="Title" required>
          <TextInput id="al-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={3} maxLength={160} placeholder="Start line, 21K" />
        </Field>
        <Field htmlFor="al-section" label="Shown on" required>
          <Select id="al-section" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value as ApiGallerySection })}>
            <option value="EVENT">Media page (event photography)</option>
            <option value="RACE_DAY">Results page (race-day photos, searchable by bib)</option>
          </Select>
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field htmlFor="al-race" label="Race (optional)">
            <Select id="al-race" value={form.raceCategoryId} onChange={(e) => setForm({ ...form, raceCategoryId: e.target.value })}>
              <option value="">Not tied to one race</option>
              {races.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field htmlFor="al-date" label="Date (optional)">
            <TextInput id="al-date" type="date" value={form.eventDate} onChange={(e) => setForm({ ...form, eventDate: e.target.value })} />
          </Field>
        </div>
        <Field htmlFor="al-desc" label="Description (optional)">
          <Textarea id="al-desc" rows={3} maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <FormActions onCancel={onClose} pending={pending} submitLabel="Create album" />
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ videos

function Videos({ videos }: { videos: ApiAdminMediaItem[] }) {
  const { run, confirmRun, pending } = useAdminAction();
  const [dialog, setDialog] = useState<"link" | "upload" | null>(null);
  const [editing, setEditing] = useState<ApiAdminMediaItem | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-charcoal-600">Long films work best on YouTube or Vimeo (paste the link). Short clips up to 60 MB can be uploaded.</p>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="secondary" icon={LuUpload} onClick={() => setDialog("upload")}>
            Upload clip
          </Button>
          <Button type="button" size="sm" variant="primary" icon={LuLink} onClick={() => setDialog("link")}>
            Add video link
          </Button>
        </div>
      </div>

      {videos.length === 0 ? (
        <div className="rounded-card border border-dashed border-charcoal-300 bg-white p-10 text-center text-sm text-charcoal-500">No videos yet.</div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {videos.map((v) => (
            <li key={v.id} className="overflow-hidden rounded-card border border-charcoal-200 bg-white">
              <div className="relative aspect-video bg-charcoal-900">
                {v.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={v.thumbnailUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                ) : v.source === "UPLOAD" ? (
                  <video src={v.url} preload="metadata" muted className="h-full w-full object-cover" />
                ) : null}
                <span className="absolute left-2 top-2">
                  <ContentStatusBadge status={v.status} />
                </span>
              </div>
              <div className="space-y-2 p-4">
                <p className="font-bold text-charcoal-900">{v.title}</p>
                <p className="text-xs text-charcoal-500">
                  {SECTION_LABEL[v.section]} · {v.source === "EMBED" ? (v.embedProvider ?? "link") : `uploaded ${formatBytes(v.bytes)}`}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(v)}>
                    Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={pending}
                    onClick={() =>
                      run(() => updateItemAction(v.id, { status: v.status === "PUBLISHED" ? "HIDDEN" : "PUBLISHED" }), v.status === "PUBLISHED" ? "Video hidden." : "Video is live.")
                    }
                  >
                    {v.status === "PUBLISHED" ? "Hide" : "Show"}
                  </Button>
                  <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => confirmRun(`Delete "${v.title}"?`, () => deleteItemAction(v.id), "Video deleted.")}>
                    Delete
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {dialog === "link" ? <VideoLinkDialog onClose={() => setDialog(null)} /> : null}
      {dialog === "upload" ? <VideoUploadDialog onClose={() => setDialog(null)} /> : null}
      {editing ? <VideoEditDialog video={editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function SectionSelect({ id, value, onChange }: { id: string; value: ApiGallerySection; onChange: (v: ApiGallerySection) => void }) {
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value as ApiGallerySection)}>
      <option value="EVENT">Media page</option>
      <option value="RACE_DAY">Results page</option>
    </Select>
  );
}

function VideoLinkDialog({ onClose }: { onClose: () => void }) {
  const { run, pending } = useAdminAction();
  const [form, setForm] = useState({ url: "", title: "", caption: "", section: "EVENT" as ApiGallerySection });
  return (
    <Modal open onClose={onClose} title="Add a video link">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => addVideoLinkAction({ url: form.url.trim(), title: form.title.trim(), caption: form.caption.trim() || null, section: form.section }), "Video added.", onClose);
        }}
      >
        <Field htmlFor="vl-url" label="YouTube, Vimeo or Cloudflare Stream link" required>
          <TextInput id="vl-url" type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} required placeholder="https://www.youtube.com/watch?v=..." />
        </Field>
        <Field htmlFor="vl-title" label="Title" required>
          <TextInput id="vl-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={2} maxLength={160} />
        </Field>
        <Field htmlFor="vl-section" label="Shown on" required>
          <SectionSelect id="vl-section" value={form.section} onChange={(section) => setForm({ ...form, section })} />
        </Field>
        <Field htmlFor="vl-caption" label="Caption (optional)">
          <TextInput id="vl-caption" value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} maxLength={500} />
        </Field>
        <FormActions onCancel={onClose} pending={pending} submitLabel="Add video" />
      </form>
    </Modal>
  );
}

function VideoUploadDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState({ title: "", caption: "", section: "EVENT" as ApiGallerySection });
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!file) return setError("Choose an MP4 or WebM file.");
    const big = tooLarge(file);
    if (big) return setError(big);
    setError(null);
    setProgress(0);
    const res = await uploadContentFile("video", file, { fields: { title: form.title.trim(), caption: form.caption.trim(), section: form.section }, onProgress: setProgress });
    setProgress(null);
    if (!res.ok) return setError(res.error ?? "Upload failed.");
    await contentChangedAction("/admin/media");
    router.refresh();
    onClose();
  }

  return (
    <Modal open onClose={progress === null ? onClose : () => undefined} title="Upload a video clip">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Field htmlFor="vu-file" label="Video (MP4 or WebM, up to 60 MB)" required>
          <input id="vu-file" type="file" accept="video/mp4,video/webm" className={fileInputClass} onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />
        </Field>
        <Field htmlFor="vu-title" label="Title" required>
          <TextInput id="vu-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={2} maxLength={160} />
        </Field>
        <Field htmlFor="vu-section" label="Shown on" required>
          <SectionSelect id="vu-section" value={form.section} onChange={(section) => setForm({ ...form, section })} />
        </Field>
        <Field htmlFor="vu-caption" label="Caption (optional)">
          <TextInput id="vu-caption" value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} maxLength={500} />
        </Field>
        {progress !== null ? <UploadProgress label="Uploading" fraction={progress} /> : null}
        <FormActions onCancel={onClose} pending={progress !== null} submitLabel="Upload" />
      </form>
    </Modal>
  );
}

function VideoEditDialog({ video, onClose }: { video: ApiAdminMediaItem; onClose: () => void }) {
  const { run, pending } = useAdminAction();
  const [form, setForm] = useState({ title: video.title ?? "", caption: video.caption ?? "", section: (video.section === "RACE_DAY" ? "RACE_DAY" : "EVENT") as ApiGallerySection });
  return (
    <Modal open onClose={onClose} title="Edit video">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => updateItemAction(video.id, { title: form.title.trim(), caption: form.caption.trim() || null, section: form.section }), "Video saved.", onClose);
        }}
      >
        <Field htmlFor="ve-title" label="Title" required>
          <TextInput id="ve-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={2} maxLength={160} />
        </Field>
        <Field htmlFor="ve-section" label="Shown on" required>
          <SectionSelect id="ve-section" value={form.section} onChange={(section) => setForm({ ...form, section })} />
        </Field>
        <Field htmlFor="ve-caption" label="Caption">
          <TextInput id="ve-caption" value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} maxLength={500} />
        </Field>
        <FormActions onCancel={onClose} pending={pending} />
      </form>
    </Modal>
  );
}
