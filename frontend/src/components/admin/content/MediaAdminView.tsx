"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LuImage, LuLink, LuPlus, LuUpload } from "react-icons/lu";
import { addCommunityLinkAction, addVideoLinkAction, contentChangedAction, createAlbumAction, deleteItemAction, updateItemAction } from "@/app/actions/adminContent";
import { Button, Field, Modal, Notice, Select, TextInput, Textarea } from "@/components/ui";
import type { ApiAdminAlbum, ApiAdminMediaItem, ApiGallerySection } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/content/format";
import { tooLarge, uploadContentFile } from "@/lib/content/upload";
import { AdminActionProvider, FormActions, useAdminAction } from "@/components/admin/shared";
import { ContentHeader, ContentStatusBadge, SECTION_LABEL, UploadProgress, fileInputClass } from "./common";

type Race = { id: string; label: string };

export function MediaAdminView({
  tab,
  albums,
  videos,
  community = [],
  races,
  error,
}: {
  tab: "albums" | "videos" | "community";
  albums: ApiAdminAlbum[];
  videos: ApiAdminMediaItem[];
  community?: ApiAdminMediaItem[];
  races: Race[];
  error: string | null;
}) {
  return (
    <div className="space-y-6">
      <ContentHeader
        current="/admin/media"
        title="Media Hub — Photos, Videos & Community"
        description="Manage event photography, videos, and community highlights (YouTube, Instagram, and creator photos). For Press Releases & Press Kit, use the tabs above."
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <nav aria-label="Media type" className="flex flex-wrap gap-1 border-b border-charcoal-200">
        {(
          [
            ["albums", "Photos"],
            ["videos", "Videos"],
            ["community", "Community (YouTube & Instagram)"],
          ] as const
        ).map(([t, label]) => (
          <Link
            key={t}
            href={t === "albums" ? "/admin/media" : `/admin/media?tab=${t}`}
            aria-current={t === tab ? "page" : undefined}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-bold ${t === tab ? "border-brand-red text-charcoal-900" : "border-transparent text-charcoal-500 hover:text-charcoal-800"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <AdminActionProvider>
        {tab === "albums" ? (
          <AlbumsPanel albums={albums} races={races} defaultSection="EVENT" />
        ) : tab === "videos" ? (
          <VideosPanel videos={videos} defaultSection="EVENT" />
        ) : (
          <CommunityPanel items={community} />
        )}
      </AdminActionProvider>
    </div>
  );
}

// ------------------------------------------------------------------ albums

export function AlbumsPanel({
  albums,
  races,
  defaultSection,
}: {
  albums: ApiAdminAlbum[];
  races: Race[];
  defaultSection?: ApiGallerySection;
}) {
  const [open, setOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [filter, setFilter] = useState<"" | ApiGallerySection>(defaultSection ?? "");
  const shown = albums.filter((a) => !filter || a.section === filter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-charcoal-600">
          {defaultSection === "RACE_DAY"
            ? "Upload race-day photos into an album (tag bib numbers inside the album)."
            : "Upload event photos into an album for the Media page."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="primary" icon={LuUpload} onClick={() => setUploadOpen(true)}>
            Upload photos
          </Button>
          <Button type="button" size="sm" variant="secondary" icon={LuPlus} onClick={() => setOpen(true)}>
            New album
          </Button>
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="rounded-card border border-dashed border-charcoal-300 bg-white p-10 text-center text-sm text-charcoal-500">
          No albums yet. Click <strong>Upload photos</strong> to create one and upload images immediately.
        </div>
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
      {open ? <NewAlbumDialog races={races} defaultSection={defaultSection} onClose={() => setOpen(false)} /> : null}
      {uploadOpen ? <QuickPhotoUploadDialog albums={shown} races={races} defaultSection={defaultSection ?? "EVENT"} onClose={() => setUploadOpen(false)} /> : null}
    </div>
  );
}

function QuickPhotoUploadDialog({
  albums,
  races,
  defaultSection,
  onClose,
}: {
  albums: ApiAdminAlbum[];
  races: Race[];
  defaultSection: ApiGallerySection;
  onClose: () => void;
}) {
  const router = useRouter();
  const { showError } = useAdminAction();
  const [targetAlbumId, setTargetAlbumId] = useState(albums[0]?.id ?? "__NEW__");
  const [newTitle, setNewTitle] = useState("");
  const [section, setSection] = useState<ApiGallerySection>(defaultSection);
  const [raceCategoryId, setRaceCategoryId] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<{ index: number; total: number } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (files.length === 0) return showError("Choose one or more photos to upload.");
    for (const f of files) {
      const err = tooLarge(f);
      if (err) return showError(err);
    }

    let albumId = targetAlbumId;
    if (albumId === "__NEW__") {
      if (newTitle.trim().length < 3) return showError("Enter an album title (at least 3 characters).");
      const created = await createAlbumAction({
        title: newTitle.trim(),
        description: null,
        section,
        raceCategoryId: raceCategoryId || null,
        eventDate: null,
      });
      if (!created.success || !created.data) return showError(created.error ?? "Could not create album.");
      albumId = created.data.id;
    }

    for (let i = 0; i < files.length; i++) {
      setProgress({ index: i + 1, total: files.length });
      const res = await uploadContentFile("album-photo", files[i], { id: albumId, fields: { status: "PUBLISHED" } });
      if (!res.ok) {
        setProgress(null);
        return showError(res.error ?? "Upload failed.");
      }
    }
    setProgress(null);
    await contentChangedAction("/admin/media");
    await contentChangedAction("/admin/results");
    router.refresh();
    onClose();
  }

  return (
    <Modal open onClose={() => !progress && onClose()} title="Upload photos">
      <form className="space-y-3" onSubmit={handleSubmit}>
        <Field htmlFor="qpu-album" label="Destination album" required>
          <Select id="qpu-album" value={targetAlbumId} onChange={(e) => setTargetAlbumId(e.target.value)} disabled={!!progress}>
            {albums.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} ({SECTION_LABEL[a.section]} · {a.itemCount} photos)
              </option>
            ))}
            <option value="__NEW__">+ Create new album...</option>
          </Select>
        </Field>

        {targetAlbumId === "__NEW__" && (
          <div className="space-y-3 rounded-card border border-charcoal-200 bg-surface-soft p-3">
            <Field htmlFor="qpu-title" label="New album title" required>
              <TextInput id="qpu-title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="e.g., 21K Finish Line Photos" required disabled={!!progress} />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field htmlFor="qpu-section" label="Shown on" required>
                <Select id="qpu-section" value={section} onChange={(e) => setSection(e.target.value as ApiGallerySection)} disabled={!!progress}>
                  <option value="EVENT">Media page</option>
                  <option value="RACE_DAY">Results page</option>
                </Select>
              </Field>
              <Field htmlFor="qpu-race" label="Race (optional)">
                <Select id="qpu-race" value={raceCategoryId} onChange={(e) => setRaceCategoryId(e.target.value)} disabled={!!progress}>
                  <option value="">Not tied to one race</option>
                  {races.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </div>
        )}

        <Field htmlFor="qpu-files" label="Select photos (JPEG, PNG or WebP, max 15 MB each)" required>
          <input
            id="qpu-files"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            className={fileInputClass}
            disabled={!!progress}
            onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            required
          />
        </Field>

        {progress ? <UploadProgress label={`Uploading ${progress.index} of ${progress.total}`} fraction={progress.index / progress.total} /> : null}
        <FormActions onCancel={onClose} pending={!!progress} submitLabel={`Upload ${files.length > 0 ? `${files.length} ` : ""}photo${files.length === 1 ? "" : "s"}`} />
      </form>
    </Modal>
  );
}

function NewAlbumDialog({ races, defaultSection, onClose }: { races: Race[]; defaultSection?: ApiGallerySection; onClose: () => void }) {
  const router = useRouter();
  const { run, pending } = useAdminAction();
  const [form, setForm] = useState({ title: "", description: "", section: (defaultSection ?? "EVENT") as ApiGallerySection, raceCategoryId: "", eventDate: "" });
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

export function VideosPanel({ videos, defaultSection }: { videos: ApiAdminMediaItem[]; defaultSection?: ApiGallerySection }) {
  const { run, confirmRun, pending } = useAdminAction();
  const [dialog, setDialog] = useState<"link" | "upload" | null>(null);
  const [editing, setEditing] = useState<ApiAdminMediaItem | null>(null);
  const shown = defaultSection ? videos.filter((v) => v.section === defaultSection) : videos;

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

      {shown.length === 0 ? (
        <div className="rounded-card border border-dashed border-charcoal-300 bg-white p-10 text-center text-sm text-charcoal-500">No videos yet.</div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((v) => (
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
      {dialog === "link" ? <VideoLinkDialog defaultSection={defaultSection} onClose={() => setDialog(null)} /> : null}
      {dialog === "upload" ? <VideoUploadDialog defaultSection={defaultSection} onClose={() => setDialog(null)} /> : null}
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

function VideoLinkDialog({ defaultSection, onClose }: { defaultSection?: ApiGallerySection; onClose: () => void }) {
  const { run, pending } = useAdminAction();
  const [form, setForm] = useState({ url: "", title: "", caption: "", section: (defaultSection ?? "EVENT") as ApiGallerySection });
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

function VideoUploadDialog({ defaultSection, onClose }: { defaultSection?: ApiGallerySection; onClose: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState({ title: "", caption: "", section: (defaultSection ?? "EVENT") as ApiGallerySection });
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

// ------------------------------------------------------------------ community (YouTube, Instagram, creator photos)

export function CommunityPanel({ items }: { items: ApiAdminMediaItem[] }) {
  const { run, confirmRun, pending } = useAdminAction();
  const [dialog, setDialog] = useState<"link" | "upload" | null>(null);
  const [editing, setEditing] = useState<ApiAdminMediaItem | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-charcoal-600">
          Paste YouTube, Instagram Post/Reel, or external photo links shared by runners &amp; creators, or upload photos directly.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" icon={LuUpload} onClick={() => setDialog("upload")}>
            Upload photo
          </Button>
          <Button type="button" size="sm" variant="primary" icon={LuLink} onClick={() => setDialog("link")}>
            Paste YouTube / Instagram / Photo Link
          </Button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-card border border-dashed border-charcoal-300 bg-white p-10 text-center text-sm text-charcoal-500">
          No community highlights yet. Paste a YouTube or Instagram link or upload a creator photo.
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <li key={item.id} className="overflow-hidden rounded-card border border-charcoal-200 bg-white">
              <div className="relative aspect-video bg-charcoal-100">
                {item.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.thumbnailUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center bg-charcoal-900 px-4 text-center text-xs font-semibold text-white">
                    {item.embedProvider ?? "SOCIAL"}: {item.url}
                  </div>
                )}
                <span className="absolute left-2 top-2">
                  <ContentStatusBadge status={item.status} />
                </span>
              </div>
              <div className="space-y-2 p-4">
                <p className="font-bold text-charcoal-900">{item.title}</p>
                <p className="text-xs text-charcoal-500">
                  {item.embedProvider ?? item.kind} {item.creatorHandle ? `· by ${item.creatorHandle}` : ""}
                </p>
                {item.caption ? <p className="text-xs text-charcoal-600 line-clamp-2">{item.caption}</p> : null}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(item)}>
                    Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={pending}
                    onClick={() =>
                      run(
                        () => updateItemAction(item.id, { status: item.status === "PUBLISHED" ? "HIDDEN" : "PUBLISHED" }),
                        item.status === "PUBLISHED" ? "Hidden from Media." : "Published on Media.",
                      )
                    }
                  >
                    {item.status === "PUBLISHED" ? "Hide" : "Show"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={pending}
                    onClick={() => confirmRun(`Delete "${item.title}"?`, () => deleteItemAction(item.id), "Deleted.")}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {dialog === "link" ? <CommunityLinkDialog onClose={() => setDialog(null)} /> : null}
      {dialog === "upload" ? <CommunityUploadDialog onClose={() => setDialog(null)} /> : null}
      {editing ? <CommunityEditDialog item={editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function CommunityLinkDialog({ onClose }: { onClose: () => void }) {
  const { run, pending } = useAdminAction();
  const [form, setForm] = useState({ url: "", kind: "VIDEO" as "IMAGE" | "VIDEO", title: "", creatorHandle: "", caption: "" });
  return (
    <Modal open onClose={onClose} title="Add Community YouTube / Instagram / Photo Link">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () =>
              addCommunityLinkAction({
                url: form.url.trim(),
                kind: form.kind,
                title: form.title.trim(),
                creatorHandle: form.creatorHandle.trim() || null,
                caption: form.caption.trim() || null,
              }),
            "Community highlight added.",
            onClose,
          );
        }}
      >
        <Field htmlFor="cl-url" label="YouTube, Instagram Reel/Post, or Image URL" required>
          <TextInput id="cl-url" type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} required placeholder="https://www.instagram.com/reel/... or https://youtu.be/..." />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field htmlFor="cl-kind" label="Type" required>
            <Select id="cl-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as "IMAGE" | "VIDEO" })}>
              <option value="VIDEO">Video / Reel (YouTube / Instagram)</option>
              <option value="IMAGE">Photo / Post</option>
            </Select>
          </Field>
          <Field htmlFor="cl-handle" label="Creator @handle or Name">
            <TextInput id="cl-handle" value={form.creatorHandle} onChange={(e) => setForm({ ...form, creatorHandle: e.target.value })} maxLength={80} placeholder="@rajgir_runner" />
          </Field>
        </div>
        <Field htmlFor="cl-title" label="Title" required>
          <TextInput id="cl-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={2} maxLength={160} placeholder="Morning warm-up reel by @rajgir_runner" />
        </Field>
        <Field htmlFor="cl-caption" label="Caption (optional)">
          <TextInput id="cl-caption" value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} maxLength={500} />
        </Field>
        <FormActions onCancel={onClose} pending={pending} submitLabel="Publish highlight" />
      </form>
    </Modal>
  );
}

function CommunityUploadDialog({ onClose }: { onClose: () => void }) {
  const { showError } = useAdminAction();
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({ title: "", creatorHandle: "", caption: "" });
  const [progress, setProgress] = useState<number | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return showError("Choose a photo to upload.");
    const bad = tooLarge(file);
    if (bad) return showError(bad);
    setProgress(0);
    const res = await uploadContentFile("community-photo", file, {
      fields: {
        title: form.title.trim(),
        creatorHandle: form.creatorHandle.trim(),
        caption: form.caption.trim(),
        status: "PUBLISHED",
      },
      onProgress: setProgress,
    });
    setProgress(null);
    if (!res.ok) return showError(res.error ?? "Upload failed.");
    await contentChangedAction("/admin/media");
    onClose();
  }

  return (
    <Modal open onClose={() => !progress && onClose()} title="Upload Community Photo">
      <form className="space-y-3" onSubmit={submit}>
        <Field htmlFor="cu-file" label="Photo (JPEG, PNG or WebP, max 15 MB)" required>
          <input id="cu-file" type="file" accept="image/jpeg,image/png,image/webp" className={fileInputClass} onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />
        </Field>
        <Field htmlFor="cu-title" label="Title" required>
          <TextInput id="cu-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={2} maxLength={160} />
        </Field>
        <Field htmlFor="cu-handle" label="Creator @handle or Name">
          <TextInput id="cu-handle" value={form.creatorHandle} onChange={(e) => setForm({ ...form, creatorHandle: e.target.value })} maxLength={80} placeholder="@runner_name" />
        </Field>
        <Field htmlFor="cu-caption" label="Caption (optional)">
          <TextInput id="cu-caption" value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} maxLength={500} />
        </Field>
        {progress !== null ? <UploadProgress label="Uploading" fraction={progress} /> : null}
        <FormActions onCancel={onClose} pending={progress !== null} submitLabel="Upload" />
      </form>
    </Modal>
  );
}

function CommunityEditDialog({ item, onClose }: { item: ApiAdminMediaItem; onClose: () => void }) {
  const { run, pending } = useAdminAction();
  const [form, setForm] = useState({ title: item.title ?? "", creatorHandle: item.creatorHandle ?? "", caption: item.caption ?? "" });
  return (
    <Modal open onClose={onClose} title="Edit Community Highlight">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () =>
              updateItemAction(item.id, {
                title: form.title.trim(),
                creatorHandle: form.creatorHandle.trim() || null,
                caption: form.caption.trim() || null,
              }),
            "Highlight saved.",
            onClose,
          );
        }}
      >
        <Field htmlFor="ce-title" label="Title" required>
          <TextInput id="ce-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={2} maxLength={160} />
        </Field>
        <Field htmlFor="ce-handle" label="Creator @handle or Name">
          <TextInput id="ce-handle" value={form.creatorHandle} onChange={(e) => setForm({ ...form, creatorHandle: e.target.value })} maxLength={80} />
        </Field>
        <Field htmlFor="ce-caption" label="Caption">
          <TextInput id="ce-caption" value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} maxLength={500} />
        </Field>
        <FormActions onCancel={onClose} pending={pending} />
      </form>
    </Modal>
  );
}
