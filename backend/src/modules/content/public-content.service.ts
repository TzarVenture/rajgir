import { Injectable, NotFoundException } from '@nestjs/common';
import { MediaKind, MediaSection, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EVENT_SETTING_KEYS, toPublicEventInfo } from '../../common/constants/event-settings';
import { formatRaceTime, normalizeBibs } from './content.util';
import type { PublicLeaderboardQueryDto } from './dto/content.dto';
import { MediaService, itemView } from './media.service';
import { genderKey } from './results.service';

const ALBUM_PAGE = 24;
const VIDEO_PAGE = 24;
const PRESS_PAGE = 12;
const BOARD_PAGE = 50;

/** Published = PUBLISHED and its publish time has passed (a future time is a scheduled release). */
const live = (): { status: 'PUBLISHED'; publishedAt: { lte: Date } } => ({ status: 'PUBLISHED', publishedAt: { lte: new Date() } });

/** What the public sees of a media item: no storage keys, no staff emails. */
function publicItem(i: {
  id: string;
  kind: string;
  source: string;
  url: string;
  title: string | null;
  caption: string | null;
  creatorHandle: string | null;
  embedProvider: string | null;
  embedId: string | null;
  mime: string | null;
  bytes: number | null;
  originalName: string | null;
  publishedAt: Date | null;
}) {
  const v = itemView(i);
  return {
    id: v.id,
    kind: v.kind,
    source: v.source,
    url: v.url,
    title: v.title,
    caption: v.caption,
    creatorHandle: i.creatorHandle,
    embedUrl: v.embedUrl,
    thumbnailUrl: v.thumbnailUrl,
    mime: v.mime,
    bytes: v.bytes,
    fileName: v.originalName,
    publishedAt: v.publishedAt,
  };
}

const PUBLIC_ITEM_SELECT = {
  id: true,
  kind: true,
  source: true,
  url: true,
  title: true,
  caption: true,
  creatorHandle: true,
  embedProvider: true,
  embedId: true,
  mime: true,
  bytes: true,
  originalName: true,
  publishedAt: true,
} satisfies Prisma.MediaItemSelect;

/**
 * Read-only public content for /media and /results. Only published items are ever returned, and responses carry
 * nothing internal (no storage keys or staff emails). Results show what race results normally show publicly:
 * name, bib, gender, age group, times and ranks.
 */
@Injectable()
export class PublicContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
  ) {}

  /** The event settings runners may see. Every other platform setting stays with staff. */
  async eventInfo() {
    const rows = await this.prisma.platformSetting.findMany({
      where: { key: { in: [...EVENT_SETTING_KEYS] } },
      select: { key: true, value: true },
    });
    return toPublicEventInfo(rows);
  }

  // ------------------------------------------------------------------ hubs

  /** Everything the /media page shows, in one call. */
  async mediaHighlights() {
    const [press, communityRows, albums, eventPhotos, videos, pressKitRows] = await Promise.all([
      this.pressList(1, 6),
      this.prisma.mediaItem.findMany({
        where: { section: MediaSection.COMMUNITY, albumId: null, ...live() },
        orderBy: [{ sortOrder: 'asc' }, { publishedAt: 'desc' }],
        take: 24,
        select: PUBLIC_ITEM_SELECT,
      }),
      this.albums('EVENT', 1, 6),
      this.prisma.mediaItem.findMany({
        where: { section: MediaSection.EVENT, kind: MediaKind.IMAGE, ...live(), album: { ...live() } },
        orderBy: [{ publishedAt: 'desc' }, { sortOrder: 'asc' }],
        take: 16,
        select: PUBLIC_ITEM_SELECT,
      }),
      this.videos('EVENT', 1, 6),
      this.prisma.mediaItem.findMany({
        where: { section: MediaSection.PRESS_KIT, albumId: null, ...live() },
        orderBy: [{ sortOrder: 'asc' }, { publishedAt: 'desc' }],
        take: 24,
        select: PUBLIC_ITEM_SELECT,
      }),
    ]);
    return {
      press: press.items,
      community: communityRows.map(publicItem),
      albums: albums.items,
      photos: eventPhotos.map(publicItem),
      videos: videos.items,
      pressKitFiles: pressKitRows.length,
      pressKit: pressKitRows.map(publicItem),
    };
  }

  /** Everything the /results page shows, in one call (including top leaderboard rows & recent race photos). */
  async resultsHighlights() {
    const [races, albums, racePhotos, videos] = await Promise.all([
      this.publishedRaces(),
      this.albums('RACE_DAY', 1, 6),
      this.prisma.mediaItem.findMany({
        where: { section: MediaSection.RACE_DAY, kind: MediaKind.IMAGE, ...live(), album: { ...live() } },
        orderBy: [{ publishedAt: 'desc' }, { sortOrder: 'asc' }],
        take: 16,
        select: PUBLIC_ITEM_SELECT,
      }),
      this.videos('RACE_DAY', 1, 6),
    ]);
    const leaderboards = await Promise.all(
      races.map(async (r) => {
        const board = await this.leaderboard(r.distance, { page: 1 } as PublicLeaderboardQueryDto);
        return { distance: r.distance, title: r.title, total: board.total, items: board.results.slice(0, 20) };
      }),
    );
    return { races, leaderboards, albums: albums.items, photos: racePhotos.map(publicItem), videos: videos.items };
  }

  // ------------------------------------------------------------------ media

  async albums(section: 'EVENT' | 'RACE_DAY', page = 1, size = ALBUM_PAGE) {
    const where: Prisma.MediaAlbumWhereInput = { section, ...live() };
    const [total, rows] = await Promise.all([
      this.prisma.mediaAlbum.count({ where }),
      this.prisma.mediaAlbum.findMany({
        where,
        orderBy: [{ eventDate: { sort: 'desc', nulls: 'last' } }, { publishedAt: 'desc' }],
        skip: (page - 1) * size,
        take: size,
        select: {
          id: true,
          slug: true,
          title: true,
          description: true,
          eventDate: true,
          publishedAt: true,
          coverItemId: true,
          raceCategory: { select: { distance: true, title: true } },
          _count: { select: { items: { where: { status: 'PUBLISHED' } } } },
        },
      }),
    ]);
    const covers = await this.media.coversFor(rows, true);
    return {
      total,
      page,
      pageSize: size,
      items: rows.map(({ _count, coverItemId: _cover, id, ...a }) => ({ ...a, photoCount: _count.items, coverUrl: covers.get(id) ?? null })),
    };
  }

  async album(slug: string) {
    const album = await this.prisma.mediaAlbum.findFirst({
      where: { slug, ...live() },
      select: {
        slug: true,
        title: true,
        description: true,
        section: true,
        eventDate: true,
        publishedAt: true,
        raceCategory: { select: { distance: true, title: true } },
        items: { where: { status: 'PUBLISHED' }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], take: 2000, select: PUBLIC_ITEM_SELECT },
      },
    });
    if (!album) throw new NotFoundException('Album not found.');
    return { ...album, items: album.items.map(publicItem) };
  }

  async videos(section: 'EVENT' | 'RACE_DAY', page = 1, size = VIDEO_PAGE) {
    const where: Prisma.MediaItemWhereInput = { section, kind: MediaKind.VIDEO, albumId: null, status: 'PUBLISHED' };
    const [total, rows] = await Promise.all([
      this.prisma.mediaItem.count({ where }),
      this.prisma.mediaItem.findMany({ where, orderBy: [{ sortOrder: 'asc' }, { publishedAt: 'desc' }], skip: (page - 1) * size, take: size, select: PUBLIC_ITEM_SELECT }),
    ]);
    return { total, page, pageSize: size, items: rows.map(publicItem) };
  }

  /** Race-day photos tagged with this bib, from published albums only. */
  async photosByBib(bib: string) {
    const [clean] = normalizeBibs(bib);
    if (!clean) return { bib: bib.trim(), items: [] };
    const rows = await this.prisma.mediaItem.findMany({
      where: { kind: MediaKind.IMAGE, status: 'PUBLISHED', bibNumbers: { has: clean }, album: { section: MediaSection.RACE_DAY, ...live() } },
      orderBy: [{ createdAt: 'asc' }],
      take: 300,
      select: { ...PUBLIC_ITEM_SELECT, album: { select: { slug: true, title: true } } },
    });
    return { bib: clean, items: rows.map((r) => ({ ...publicItem(r), album: r.album })) };
  }

  async pressKit() {
    const rows = await this.prisma.mediaItem.findMany({
      where: { section: MediaSection.PRESS_KIT, albumId: null, status: 'PUBLISHED' },
      orderBy: [{ sortOrder: 'asc' }, { publishedAt: 'desc' }],
      take: 500,
      select: PUBLIC_ITEM_SELECT,
    });
    return { items: rows.map(publicItem) };
  }

  // ------------------------------------------------------------------ press

  async pressList(page = 1, size = PRESS_PAGE) {
    const where = live();
    const [total, rows] = await Promise.all([
      this.prisma.pressRelease.count({ where }),
      this.prisma.pressRelease.findMany({
        where,
        orderBy: { publishedAt: 'desc' },
        skip: (page - 1) * size,
        take: size,
        select: { slug: true, title: true, summary: true, coverUrl: true, publishedAt: true, attachmentUrl: true },
      }),
    ]);
    return { total, page, pageSize: size, items: rows };
  }

  async press(slug: string) {
    const release = await this.prisma.pressRelease.findFirst({
      where: { slug, ...live() },
      select: { slug: true, title: true, summary: true, body: true, coverUrl: true, attachmentUrl: true, attachmentName: true, publishedAt: true, updatedAt: true },
    });
    if (!release) throw new NotFoundException('Press release not found.');
    const more = await this.prisma.pressRelease.findMany({
      where: { ...live(), slug: { not: slug } },
      orderBy: { publishedAt: 'desc' },
      take: 3,
      select: { slug: true, title: true, publishedAt: true },
    });
    return { ...release, more };
  }

  // ------------------------------------------------------------------ results

  async publishedRaces() {
    const races = await this.prisma.eventCategoryConfig.findMany({
      where: { resultRelease: { status: 'PUBLISHED' } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, distance: true, title: true, resultRelease: { select: { publishedAt: true } } },
    });
    const counts = await Promise.all(
      races.map((r) =>
        Promise.all([
          this.prisma.raceResult.count({ where: { registration: { raceCategoryId: r.id }, status: 'FINISHED' } }),
          this.prisma.raceResult.count({ where: { registration: { raceCategoryId: r.id } } }),
        ]),
      ),
    );
    return races.map((r, i) => ({ distance: r.distance, title: r.title, publishedAt: r.resultRelease?.publishedAt ?? null, finishers: counts[i][0], starters: counts[i][1] }));
  }

  async leaderboard(distance: string, query: PublicLeaderboardQueryDto) {
    const race = await this.prisma.eventCategoryConfig.findFirst({
      where: { distance: { equals: distance, mode: 'insensitive' }, resultRelease: { status: 'PUBLISHED' } },
      select: { id: true, distance: true, title: true, resultRelease: { select: { publishedAt: true, note: true } } },
    });
    if (!race) throw new NotFoundException('Results for this race are not published.');
    const page = query.page ?? 1;
    const q = query.q?.trim();
    const where: Prisma.RaceResultWhereInput = {
      registration: {
        raceCategoryId: race.id,
        ...(query.gender ? { gender: { startsWith: query.gender, mode: 'insensitive' } } : {}),
        ...(q
          ? {
              OR: [
                { bibNumber: { equals: q, mode: 'insensitive' } },
                { user: { firstName: { contains: q, mode: 'insensitive' } } },
                { user: { lastName: { contains: q, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      ...(query.ageCategory ? { ageCategory: query.ageCategory } : {}),
    };
    // With a gender or age-group filter, that group's rank is the one that matters.
    const rankField = query.ageCategory ? 'categoryRank' : query.gender ? 'genderRank' : 'overallRank';
    const [total, rows, groups] = await Promise.all([
      this.prisma.raceResult.count({ where }),
      this.prisma.raceResult.findMany({
        where,
        orderBy: [{ [rankField]: { sort: 'asc', nulls: 'last' } }, { netTimeSeconds: { sort: 'asc', nulls: 'last' } }, { status: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * BOARD_PAGE,
        take: BOARD_PAGE,
        select: RESULT_SELECT,
      }),
      this.prisma.raceResult.findMany({
        where: { registration: { raceCategoryId: race.id }, ageCategory: { not: null } },
        distinct: ['ageCategory'],
        select: { ageCategory: true },
        orderBy: { ageCategory: 'asc' },
      }),
    ]);
    return {
      race: { distance: race.distance, title: race.title, publishedAt: race.resultRelease?.publishedAt ?? null, note: race.resultRelease?.note ?? null },
      total,
      page,
      pageSize: BOARD_PAGE,
      ageCategories: groups.map((g) => g.ageCategory!).filter(Boolean),
      results: rows.map(resultRow),
    };
  }

  /** Name or bib search across every published race (for the results and certificates pages). */
  async search(q: string) {
    const term = q.trim();
    const rows = await this.prisma.raceResult.findMany({
      where: {
        registration: {
          raceCategory: { resultRelease: { status: 'PUBLISHED' } },
          OR: [
            { bibNumber: { equals: term, mode: 'insensitive' } },
            { user: { firstName: { contains: term, mode: 'insensitive' } } },
            { user: { lastName: { contains: term, mode: 'insensitive' } } },
          ],
        },
      },
      orderBy: [{ overallRank: { sort: 'asc', nulls: 'last' } }],
      take: 25,
      select: RESULT_SELECT,
    });
    return { q: term, results: rows.map(resultRow) };
  }

  /** One runner's public result page (and certificate). */
  async result(id: string) {
    const row = await this.prisma.raceResult.findFirst({
      where: { id, registration: { raceCategory: { resultRelease: { status: 'PUBLISHED' } } } },
      select: { ...RESULT_SELECT, splits: true },
    });
    if (!row) throw new NotFoundException('Result not found.');
    const totals = await this.prisma.raceResult.count({ where: { registration: { raceCategory: { distance: row.registration.raceCategory.distance } }, status: 'FINISHED' } });
    const splits = Array.isArray(row.splits) ? (row.splits as Array<{ label?: string; distanceKm?: number; elapsedSeconds?: number }>) : [];
    return {
      ...resultRow(row),
      finishers: totals,
      splits: splits.map((s) => ({ label: s.label ?? '', distanceKm: s.distanceKm ?? null, elapsed: formatRaceTime(s.elapsedSeconds ?? null) })),
    };
  }
}

const RESULT_SELECT = {
  id: true,
  status: true,
  gunTimeSeconds: true,
  netTimeSeconds: true,
  overallRank: true,
  genderRank: true,
  categoryRank: true,
  ageCategory: true,
  registration: {
    select: {
      bibNumber: true,
      gender: true,
      user: { select: { firstName: true, lastName: true } },
      raceCategory: { select: { distance: true, title: true } },
    },
  },
} satisfies Prisma.RaceResultSelect;

type ResultRow = Prisma.RaceResultGetPayload<{ select: typeof RESULT_SELECT }>;

function resultRow(r: ResultRow) {
  const reg = r.registration;
  return {
    id: r.id,
    name: `${reg.user.firstName ?? ''} ${reg.user.lastName ?? ''}`.trim() || 'Runner',
    bib: reg.bibNumber,
    gender: genderKey(reg.gender),
    distance: reg.raceCategory.distance,
    raceTitle: reg.raceCategory.title,
    status: r.status,
    gunTime: formatRaceTime(r.gunTimeSeconds),
    netTime: formatRaceTime(r.netTimeSeconds),
    overallRank: r.overallRank,
    genderRank: r.genderRank,
    categoryRank: r.categoryRank,
    ageCategory: r.ageCategory,
  };
}
