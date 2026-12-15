// In-memory stand-in for the NestJS content API (admin/content/* and the public content/* routes), used by
// content.e2e.mjs. Follows the same rules as the real API where the pages depend on them: only published items are
// public, results stay hidden until their race is published, and admin routes are Super Admin only.

export const IDS = {
  race21: "11111111-1111-4111-8111-111111111111",
  race5: "22222222-2222-4222-8222-222222222222",
  album: "33333333-3333-4333-8333-333333333333",
  draftAlbum: "44444444-4444-4444-8444-444444444444",
  press: "55555555-5555-4555-8555-555555555555",
  result1: "66666666-6666-4666-8666-666666666666",
  result2: "77777777-7777-4777-8777-777777777777",
};

const now = () => new Date().toISOString();
const past = new Date(Date.now() - 86_400_000).toISOString();

export function contentState() {
  return {
    release: { status: "DRAFT", publishedAt: null, note: null },
    notified: [],
    imports: [],
    uploads: [],
    results: [
      { id: IDS.result1, registrationNumber: "RM27-21K-000001", bib: "1001", name: "Asha Runner", gender: "F", age: 29, status: "FINISHED", gun: 6130, net: 6115, overall: 1, genderRank: 1, categoryRank: 1, ageCategory: "F 18-34" },
      { id: IDS.result2, registrationNumber: "RM27-21K-000002", bib: "1002", name: "Vikram Pace", gender: "M", age: 41, status: "DNF", gun: null, net: null, overall: null, genderRank: null, categoryRank: null, ageCategory: "M 35-44" },
    ],
    albums: [
      { id: IDS.album, slug: "start-line", title: "Start line", description: "Sunrise at the start.", section: "RACE_DAY", status: "PUBLISHED", publishedAt: past, eventDate: "2027-11-21", coverItemId: null },
      { id: IDS.draftAlbum, slug: "secret-draft", title: "Secret draft album", description: null, section: "EVENT", status: "DRAFT", publishedAt: null, eventDate: null, coverItemId: null },
    ],
    items: [
      { id: "aaaaaaa1-0000-4000-8000-000000000001", albumId: IDS.album, section: "RACE_DAY", kind: "IMAGE", source: "UPLOAD", url: "https://files.example.com/a1.jpg", originalName: "IMG_1.jpg", bibNumbers: ["1001"], caption: "Asha at 5 km", status: "PUBLISHED" },
      { id: "aaaaaaa1-0000-4000-8000-000000000002", albumId: IDS.draftAlbum, section: "EVENT", kind: "IMAGE", source: "UPLOAD", url: "https://files.example.com/d1.jpg", originalName: "D1.jpg", bibNumbers: [], caption: null, status: "PUBLISHED" },
      { id: "aaaaaaa1-0000-4000-8000-000000000003", albumId: null, section: "EVENT", kind: "VIDEO", source: "EMBED", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", embedProvider: "YOUTUBE", embedId: "dQw4w9WgXcQ", title: "Course preview", bibNumbers: [], caption: null, status: "PUBLISHED" },
      { id: "aaaaaaa1-0000-4000-8000-000000000004", albumId: null, section: "PRESS_KIT", kind: "DOCUMENT", source: "UPLOAD", url: "https://files.example.com/factsheet.pdf", originalName: "factsheet.pdf", mime: "application/pdf", bytes: 120_000, title: "Fact sheet", bibNumbers: [], caption: null, status: "PUBLISHED" },
    ],
    press: [
      { id: IDS.press, slug: "route-announced", title: "Rajgir Marathon route announced", summary: "The 2027 course runs past the Vishwa Shanti Stupa.", body: "First paragraph.\n\nSecond paragraph.", status: "PUBLISHED", publishedAt: past, coverUrl: null, attachmentUrl: null, attachmentName: null, updatedAt: past, createdAt: past, updatedByEmail: "admin@example.com" },
      { id: "88888888-8888-4888-8888-888888888888", slug: "future-news", title: "Embargoed future announcement", summary: "Scheduled for next week, not public yet.", body: "Hidden.", status: "PUBLISHED", publishedAt: new Date(Date.now() + 7 * 86_400_000).toISOString(), coverUrl: null, attachmentUrl: null, attachmentName: null, updatedAt: past, createdAt: past, updatedByEmail: "admin@example.com" },
    ],
  };
}

const fmt = (s) => (s == null ? null : `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`);
const live = (x) => x.status === "PUBLISHED" && x.publishedAt && new Date(x.publishedAt) <= new Date();
const RACES = (state) => [
  { id: IDS.race21, distance: "21K", title: "Half Marathon", isTimed: true, isActive: true, paidRunners: 3, results: { total: state.results.length, finished: 1, dnf: 1, dns: 0, dsq: 0 }, release: { ...state.release, publishedByEmail: null } },
  { id: IDS.race5, distance: "5K", title: "Fun Run", isTimed: false, isActive: true, paidRunners: 10, results: { total: 0, finished: 0, dnf: 0, dns: 0, dsq: 0 }, release: { status: "DRAFT", publishedAt: null, publishedByEmail: null, note: null } },
];
const publicItem = (i) => ({
  id: i.id,
  kind: i.kind,
  source: i.source,
  url: i.url,
  title: i.title ?? null,
  caption: i.caption ?? null,
  embedUrl: i.embedProvider === "YOUTUBE" ? `https://www.youtube-nocookie.com/embed/${i.embedId}?rel=0` : null,
  thumbnailUrl: i.kind === "IMAGE" ? i.url : i.embedProvider === "YOUTUBE" ? `https://i.ytimg.com/vi/${i.embedId}/hqdefault.jpg` : null,
  mime: i.mime ?? null,
  bytes: i.bytes ?? null,
  fileName: i.originalName ?? null,
  publishedAt: past,
});
const publicAlbum = (state, a) => ({
  slug: a.slug,
  title: a.title,
  description: a.description,
  eventDate: a.eventDate,
  publishedAt: a.publishedAt,
  raceCategory: null,
  photoCount: state.items.filter((i) => i.albumId === a.id && i.status === "PUBLISHED").length,
  coverUrl: state.items.find((i) => i.albumId === a.id)?.url ?? null,
});
const publicResult = (r) => ({ id: r.id, name: r.name, bib: r.bib, gender: r.gender, distance: "21K", raceTitle: "Half Marathon", status: r.status, gunTime: fmt(r.gun), netTime: fmt(r.net), overallRank: r.overall, genderRank: r.genderRank, categoryRank: r.categoryRank, ageCategory: r.ageCategory });
const paged = (items) => ({ total: items.length, page: 1, pageSize: 24, items });

/** Public routes (no sign-in). Return true when handled. */
export function contentPublicRoutes(state) {
  return ({ req, path, url, send }) => {
    if (req.method !== "GET" || !path.startsWith("/content/")) return false;
    const albums = (section) => state.albums.filter((a) => a.section === section && live(a)).map((a) => publicAlbum(state, a));
    const videos = (section) => state.items.filter((i) => i.kind === "VIDEO" && i.section === section && i.status === "PUBLISHED").map(publicItem);
    const races = () => (state.release.status === "PUBLISHED" ? [{ distance: "21K", title: "Half Marathon", publishedAt: state.release.publishedAt, finishers: 1, starters: 2 }] : []);
    const press = () => state.press.filter(live);
    let m;

    if (path === "/content/media") return send(200, { press: press().slice(0, 3), albums: albums("EVENT"), videos: videos("EVENT"), pressKitFiles: 1 }), true;
    if (path === "/content/results") return send(200, { races: races(), albums: albums("RACE_DAY"), videos: videos("RACE_DAY") }), true;
    if (path === "/content/albums") return send(200, paged(albums(url.searchParams.get("section") ?? "EVENT"))), true;
    if ((m = path.match(/^\/content\/albums\/([a-z0-9-]+)$/))) {
      const a = state.albums.find((x) => x.slug === m[1] && live(x));
      if (!a) return send(404, { statusCode: 404, message: "Album not found." }), true;
      return send(200, { ...publicAlbum(state, a), section: a.section, items: state.items.filter((i) => i.albumId === a.id && i.status === "PUBLISHED").map(publicItem) }), true;
    }
    if (path === "/content/videos") return send(200, paged(videos(url.searchParams.get("section") ?? "EVENT"))), true;
    if ((m = path.match(/^\/content\/photos\/by-bib\/(.+)$/))) {
      const bib = decodeURIComponent(m[1]);
      const items = state.items.filter((i) => i.bibNumbers.includes(bib) && i.status === "PUBLISHED" && state.albums.some((a) => a.id === i.albumId && a.section === "RACE_DAY" && live(a)));
      return send(200, { bib, items: items.map((i) => ({ ...publicItem(i), album: { slug: "start-line", title: "Start line" } })) }), true;
    }
    if (path === "/content/press-kit") return send(200, { items: state.items.filter((i) => i.section === "PRESS_KIT" && i.status === "PUBLISHED").map(publicItem) }), true;
    if (path === "/content/press") return send(200, { total: press().length, page: 1, pageSize: 12, items: press() }), true;
    if ((m = path.match(/^\/content\/press\/([a-z0-9-]+)$/))) {
      const p = press().find((x) => x.slug === m[1]);
      if (!p) return send(404, { statusCode: 404, message: "Press release not found." }), true;
      return send(200, { ...p, more: [] }), true;
    }
    const published = state.release.status === "PUBLISHED";
    if (path === "/content/results/search") {
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      return send(200, { q, results: published ? state.results.filter((r) => r.bib === q || r.name.toLowerCase().includes(q)).map(publicResult) : [] }), true;
    }
    if ((m = path.match(/^\/content\/results\/entry\/(.+)$/))) {
      const r = published && state.results.find((x) => x.id === m[1]);
      if (!r) return send(404, { statusCode: 404, message: "Result not found." }), true;
      return send(200, { ...publicResult(r), finishers: 1, splits: [{ label: "10 km", distanceKm: 10, elapsed: "0:45:00" }] }), true;
    }
    if ((m = path.match(/^\/content\/results\/([^/]+)$/))) {
      if (!published || decodeURIComponent(m[1]).toLowerCase() !== "21k") return send(404, { statusCode: 404, message: "Results for this race are not published." }), true;
      const gender = url.searchParams.get("gender");
      const rows = state.results.filter((r) => !gender || r.gender === gender);
      return send(200, { race: { distance: "21K", title: "Half Marathon", publishedAt: state.release.publishedAt, note: state.release.note }, total: rows.length, page: 1, pageSize: 50, ageCategories: ["F 18-34", "M 35-44"], results: rows.map(publicResult) }), true;
    }
    return send(404, { statusCode: 404, message: `mock: GET ${path} not implemented` }), true;
  };
}

/** Signed-in admin routes. Return true when handled. */
export function contentAdminRoutes(state) {
  return ({ req, path, body, user, send }) => {
    if (!path.startsWith("/admin/content/")) return false;
    if (user?.role !== "SUPER_ADMIN") return send(403, { statusCode: 403, message: "You do not have access to this resource." }), true;
    const GET = req.method === "GET";
    let m;

    if (GET && path === "/admin/content/results/races") return send(200, RACES(state)), true;
    if (GET && path === `/admin/content/results/races/${IDS.race21}`) {
      return send(200, {
        total: state.results.length,
        page: 1,
        pageSize: 50,
        results: state.results.map((r) => ({ id: r.id, status: r.status, gunTimeSeconds: r.gun, netTimeSeconds: r.net, overallRank: r.overall, genderRank: r.genderRank, categoryRank: r.categoryRank, ageCategory: r.ageCategory, registrationNumber: r.registrationNumber, bibNumber: r.bib, gender: r.gender, age: r.age, name: r.name })),
      }), true;
    }
    if (req.method === "POST" && path === `/admin/content/results/races/${IDS.race21}/import`) {
      state.imports.push(body);
      const problems = body.rows.flatMap((r, i) => (r.bib === "9999" ? [{ row: i + 2, message: "Bib 9999 is not registered for the 21K race." }] : []));
      const summary = { rows: body.rows.length, valid: body.rows.length - problems.length, create: body.rows.length - problems.length, update: 0, problems: problems.length };
      return send(200, { saved: !body.dryRun && problems.length === 0, summary, problems }), true;
    }
    if (req.method === "POST" && path === `/admin/content/results/races/${IDS.race21}/release`) {
      const first = body.action === "publish" && !state.release.publishedAt;
      state.release = body.action === "publish" ? { status: "PUBLISHED", publishedAt: state.release.publishedAt ?? now(), note: body.note ?? null } : { ...state.release, status: "HIDDEN" };
      if (first && body.notifyRunners) state.notified.push(IDS.race21);
      return send(200, { status: state.release.status }), true;
    }
    if (GET && path === "/admin/content/albums") return send(200, state.albums.map((a) => ({ ...a, raceCategoryId: null, raceCategory: null, updatedAt: past, itemCount: state.items.filter((i) => i.albumId === a.id).length, coverUrl: state.items.find((i) => i.albumId === a.id)?.url ?? null }))), true;
    if (GET && (m = path.match(/^\/admin\/content\/albums\/([0-9a-f-]{36})$/))) {
      const a = state.albums.find((x) => x.id === m[1]);
      if (!a) return send(404, { statusCode: 404, message: "Album not found." }), true;
      return send(200, { ...a, raceCategoryId: null, raceCategory: null, updatedAt: past, items: state.items.filter((i) => i.albumId === a.id).map((i) => ({ ...i, sortOrder: 0, createdAt: past, publishedAt: past, mime: "image/jpeg", bytes: 2048, title: null, embedProvider: null, embedId: null, embedUrl: null, thumbnailUrl: i.url })) }), true;
    }
    if (req.method === "POST" && (m = path.match(/^\/admin\/content\/albums\/([0-9a-f-]{36})\/photos$/))) {
      state.uploads.push({ albumId: m[1], contentType: req.headers["content-type"] });
      return send(201, { id: "bbbbbbb1-0000-4000-8000-000000000001", url: "https://files.example.com/new.jpg" }), true;
    }
    if (GET && path.startsWith("/admin/content/videos")) return send(200, state.items.filter((i) => i.kind === "VIDEO").map((i) => ({ ...i, embedUrl: null, thumbnailUrl: null, createdAt: past }))), true;
    if (GET && path === "/admin/content/press-kit") return send(200, state.items.filter((i) => i.section === "PRESS_KIT").map((i) => ({ ...i, createdAt: past }))), true;
    if (GET && path === "/admin/content/press") return send(200, state.press), true;
    if (GET && (m = path.match(/^\/admin\/content\/press\/([0-9a-f-]{36})$/))) {
      const p = state.press.find((x) => x.id === m[1]);
      return p ? (send(200, p), true) : (send(404, { statusCode: 404, message: "Press release not found." }), true);
    }
    return send(404, { statusCode: 404, message: `mock: ${req.method} ${path} not implemented` }), true;
  };
}
