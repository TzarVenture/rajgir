import { BadRequestException, Injectable, NotFoundException, PayloadTooLargeException, ServiceUnavailableException } from '@nestjs/common';
import { MediaKind, MediaSection, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { publicFileUrl } from '../storage/public-url';
import { auditContent, type ContentActor } from './content-audit';
import {
  type UploadKind,
  cleanFileName,
  detectFile,
  embedUrl,
  maxBytesFor,
  normalizeBibs,
  objectKey,
  parseInstagramUrl,
  parseVideoUrl,
  slugify,
  stripJpegLocation,
  videoThumbnail,
} from './content.util';
import type {
  BibTagsDto,
  ContentStatusDto,
  CreateAlbumDto,
  CreateCommunityPostDto,
  CreateVideoLinkDto,
  UpdateAlbumDto,
  UpdateItemDto,
  UploadMetaDto,
} from './dto/content.dto';

export interface UploadedFileLike {
  buffer?: Buffer;
  size?: number;
  originalname?: string;
}

export interface StoredFile {
  key: string;
  url: string;
  kind: UploadKind;
  mime: string;
  bytes: number;
  originalName: string | null;
}

const MB = 1024 * 1024;
const KIND_LABEL: Record<UploadKind, string> = { IMAGE: 'photo', VIDEO: 'video', DOCUMENT: 'file' };

/** What staff see for any media item (admin and public views add fields on top). */
export function itemView<T extends { kind: string; source: string; url: string; embedProvider: string | null; embedId: string | null }>(item: T) {
  return {
    ...item,
    embedUrl: item.source === 'EMBED' ? embedUrl(item.embedProvider, item.embedId) : null,
    thumbnailUrl: item.kind === 'IMAGE' ? item.url : item.source === 'EMBED' ? videoThumbnail(item.embedProvider, item.embedId) : null,
  };
}

/**
 * Albums, photos, videos and press-kit files. Uploads go to the public R2 bucket under random keys; deleting an
 * item (or its album) deletes the file too. Everything here is staff-only (the controller checks the role).
 */
@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  // ------------------------------------------------------------------ uploads

  /**
   * Checks and stores one uploaded file. The type comes from the bytes; JPEG location data is removed before the
   * file is stored. Throws a clear error for a missing, empty, too large or unsupported file.
   */
  async store(file: UploadedFileLike | undefined, allowed: UploadKind[], folder: string): Promise<StoredFile> {
    if (!this.storage.configured) throw new ServiceUnavailableException('File upload is not set up yet (Cloudflare R2). Please try again later.');
    const buffer = file?.buffer;
    if (!buffer || buffer.length === 0) throw new BadRequestException('Choose a file to upload.');
    const detected = detectFile(buffer);
    if (!detected || !allowed.includes(detected.kind)) {
      const names = allowed.map((k) => (k === 'IMAGE' ? 'JPEG, PNG or WebP photos' : k === 'VIDEO' ? 'MP4 or WebM videos' : 'PDF or ZIP files')).join(', ');
      throw new BadRequestException(`This file type is not allowed here. Upload ${names}.`);
    }
    const limit = maxBytesFor(detected.kind);
    if (buffer.length > limit) throw new PayloadTooLargeException(`The ${KIND_LABEL[detected.kind]} must be ${Math.round(limit / MB)} MB or smaller.`);
    const body = detected.ext === 'jpg' ? stripJpegLocation(buffer) : buffer;
    const key = objectKey(folder, detected.ext);
    await this.storage.put('public', key, body, detected.contentType);
    const url = publicFileUrl(key);
    if (!url) throw new ServiceUnavailableException('File upload is not set up yet (Cloudflare R2). Please try again later.');
    return { key, url, kind: detected.kind, mime: detected.contentType, bytes: body.length, originalName: cleanFileName(file?.originalname) };
  }

  /** Best effort: removes files from R2 (a leftover file must never block a delete). */
  async removeFiles(keys: Array<string | null | undefined>) {
    for (const key of keys) if (key) await this.storage.delete('public', key);
  }

  // ------------------------------------------------------------------ albums

  async listAlbums(section?: 'EVENT' | 'RACE_DAY') {
    const albums = await this.prisma.mediaAlbum.findMany({
      where: section ? { section } : {},
      orderBy: [{ status: 'asc' }, { eventDate: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      include: { raceCategory: { select: { id: true, distance: true, title: true } }, _count: { select: { items: true } } },
      take: 500,
    });
    const covers = await this.coversFor(albums);
    return albums.map(({ _count, ...a }) => ({ ...a, itemCount: _count.items, coverUrl: covers.get(a.id) ?? null }));
  }

  /** Cover photo per album: the chosen cover, else the first photo. */
  async coversFor(albums: Array<{ id: string; coverItemId: string | null }>, publishedOnly = false): Promise<Map<string, string>> {
    if (albums.length === 0) return new Map();
    const items = await this.prisma.mediaItem.findMany({
      where: { albumId: { in: albums.map((a) => a.id) }, kind: MediaKind.IMAGE, ...(publishedOnly ? { status: 'PUBLISHED' } : {}) },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, albumId: true, url: true },
    });
    const out = new Map<string, string>();
    for (const a of albums) {
      const mine = items.filter((i) => i.albumId === a.id);
      const cover = mine.find((i) => i.id === a.coverItemId) ?? mine[0];
      if (cover) out.set(a.id, cover.url);
    }
    return out;
  }

  async getAlbum(id: string) {
    const album = await this.prisma.mediaAlbum.findUnique({
      where: { id },
      include: { raceCategory: { select: { id: true, distance: true, title: true } }, items: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } },
    });
    if (!album) throw new NotFoundException('Album not found.');
    return { ...album, items: album.items.map(itemView) };
  }

  async createAlbum(dto: CreateAlbumDto, actor: ContentActor) {
    await this.checkRace(dto.raceCategoryId);
    const album = await this.prisma.mediaAlbum.create({
      data: {
        slug: await this.freeAlbumSlug(slugify(dto.title)),
        title: dto.title,
        description: dto.description ?? null,
        section: dto.section,
        raceCategoryId: dto.raceCategoryId ?? null,
        eventDate: dto.eventDate ? new Date(dto.eventDate) : null,
        createdByEmail: actor.email,
        updatedByEmail: actor.email,
      },
    });
    await auditContent(this.prisma, actor, 'CREATE_ALBUM', 'MEDIA_ALBUM', `Created album "${album.title}"`, album.id);
    return album;
  }

  async updateAlbum(id: string, dto: UpdateAlbumDto, actor: ContentActor) {
    const album = await this.findAlbum(id);
    await this.checkRace(dto.raceCategoryId);
    if (dto.slug && dto.slug !== album.slug && (await this.prisma.mediaAlbum.findUnique({ where: { slug: dto.slug } }))) {
      throw new BadRequestException('Another album already uses this web address.');
    }
    if (dto.coverItemId) {
      const cover = await this.prisma.mediaItem.findFirst({ where: { id: dto.coverItemId, albumId: id, kind: MediaKind.IMAGE } });
      if (!cover) throw new BadRequestException('The cover must be one of this album\'s photos.');
    }
    const updated = await this.prisma.mediaAlbum.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.slug !== undefined ? { slug: dto.slug } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.section !== undefined ? { section: dto.section } : {}),
        ...(dto.raceCategoryId !== undefined ? { raceCategoryId: dto.raceCategoryId } : {}),
        ...(dto.eventDate !== undefined ? { eventDate: dto.eventDate ? new Date(dto.eventDate) : null } : {}),
        ...(dto.coverItemId !== undefined ? { coverItemId: dto.coverItemId } : {}),
        updatedByEmail: actor.email,
      },
    });
    // Photos follow their album to the other page.
    if (dto.section !== undefined && dto.section !== album.section) {
      await this.prisma.mediaItem.updateMany({ where: { albumId: id }, data: { section: dto.section } });
    }
    await auditContent(this.prisma, actor, 'UPDATE_ALBUM', 'MEDIA_ALBUM', `Edited album "${updated.title}"`, id);
    return updated;
  }

  async setAlbumStatus(id: string, dto: ContentStatusDto, actor: ContentActor) {
    const album = await this.findAlbum(id);
    if (dto.status === 'PUBLISHED') {
      const photos = await this.prisma.mediaItem.count({ where: { albumId: id, status: 'PUBLISHED' } });
      if (photos === 0) throw new BadRequestException('Add at least one visible photo before publishing the album.');
    }
    const updated = await this.prisma.mediaAlbum.update({
      where: { id },
      data: { status: dto.status, publishedAt: dto.status === 'PUBLISHED' ? (album.publishedAt ?? new Date()) : album.publishedAt, updatedByEmail: actor.email },
    });
    await auditContent(this.prisma, actor, `ALBUM_${dto.status}`, 'MEDIA_ALBUM', `Album "${album.title}" set to ${dto.status.toLowerCase()}`, id);
    return updated;
  }

  async deleteAlbum(id: string, actor: ContentActor) {
    const album = await this.findAlbum(id);
    const items = await this.prisma.mediaItem.findMany({ where: { albumId: id }, select: { storageKey: true } });
    await this.prisma.mediaAlbum.delete({ where: { id } }); // items go with it (cascade)
    await this.removeFiles(items.map((i) => i.storageKey));
    await auditContent(this.prisma, actor, 'DELETE_ALBUM', 'MEDIA_ALBUM', `Deleted album "${album.title}" and its ${items.length} photos`, id);
    return { success: true };
  }

  async addPhoto(albumId: string, file: UploadedFileLike | undefined, meta: UploadMetaDto, actor: ContentActor) {
    const album = await this.findAlbum(albumId);
    const stored = await this.store(file, ['IMAGE'], `albums/${album.id}`);
    try {
      const last = await this.prisma.mediaItem.aggregate({ where: { albumId }, _max: { sortOrder: true } });
      const item = await this.prisma.mediaItem.create({
        data: {
          albumId,
          section: album.section,
          kind: MediaKind.IMAGE,
          source: 'UPLOAD',
          storageKey: stored.key,
          url: stored.url,
          originalName: stored.originalName,
          mime: stored.mime,
          bytes: stored.bytes,
          title: meta.title ?? null,
          caption: meta.caption ?? null,
          sortOrder: (last._max.sortOrder ?? -1) + 1,
          status: meta.status ?? 'PUBLISHED',
          publishedAt: new Date(),
          createdByEmail: actor.email,
        },
      });
      return itemView(item);
    } catch (e) {
      await this.removeFiles([stored.key]);
      throw e;
    }
  }

  async reorder(albumId: string, itemIds: string[]) {
    await this.findAlbum(albumId);
    const owned = await this.prisma.mediaItem.findMany({ where: { albumId, id: { in: itemIds } }, select: { id: true } });
    if (owned.length !== new Set(itemIds).size) throw new BadRequestException('Some photos are not in this album.');
    await this.prisma.$transaction(itemIds.map((id, i) => this.prisma.mediaItem.update({ where: { id }, data: { sortOrder: i } })));
    return { success: true };
  }

  /** Vendor / photographer sheet: file name -> bib numbers. Matches photos in this album by their original file name. */
  async tagBibs(albumId: string, dto: BibTagsDto, actor: ContentActor) {
    await this.findAlbum(albumId);
    const items = await this.prisma.mediaItem.findMany({ where: { albumId, kind: MediaKind.IMAGE }, select: { id: true, originalName: true } });
    const byName = new Map<string, string>();
    for (const i of items) if (i.originalName) byName.set(i.originalName.toLowerCase(), i.id);
    const updates: Array<{ id: string; bibs: string[] }> = [];
    const missing: string[] = [];
    for (const row of dto.rows) {
      const id = byName.get(row.file.trim().toLowerCase());
      if (!id) missing.push(row.file);
      else updates.push({ id, bibs: normalizeBibs(row.bibs) });
    }
    await this.prisma.$transaction(updates.map((u) => this.prisma.mediaItem.update({ where: { id: u.id }, data: { bibNumbers: u.bibs } })));
    await auditContent(this.prisma, actor, 'TAG_BIBS', 'MEDIA_ALBUM', `Tagged bib numbers on ${updates.length} photos`, albumId);
    return { tagged: updates.length, notFound: missing.slice(0, 50), notFoundCount: missing.length };
  }

  // ------------------------------------------------------------------ items

  async updateItem(id: string, dto: UpdateItemDto, actor: ContentActor) {
    const item = await this.prisma.mediaItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Item not found.');
    if (dto.section !== undefined && item.albumId) throw new BadRequestException('Photos follow their album. Move the album instead.');
    const updated = await this.prisma.mediaItem.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.caption !== undefined ? { caption: dto.caption } : {}),
        ...(dto.creatorHandle !== undefined ? { creatorHandle: dto.creatorHandle } : {}),
        ...(dto.bibNumbers !== undefined ? { bibNumbers: normalizeBibs(dto.bibNumbers) } : {}),
        ...(dto.section !== undefined ? { section: dto.section } : {}),
        ...(dto.status !== undefined ? { status: dto.status, publishedAt: dto.status === 'PUBLISHED' ? (item.publishedAt ?? new Date()) : item.publishedAt } : {}),
      },
    });
    if (dto.status !== undefined && dto.status !== item.status) {
      await auditContent(this.prisma, actor, `ITEM_${dto.status}`, 'MEDIA_ITEM', `${item.kind.toLowerCase()} "${item.title ?? item.originalName ?? item.id}" set to ${dto.status.toLowerCase()}`, id);
    }
    return itemView(updated);
  }

  async deleteItem(id: string, actor: ContentActor) {
    const item = await this.prisma.mediaItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Item not found.');
    await this.prisma.mediaItem.delete({ where: { id } });
    if (item.albumId) {
      await this.prisma.mediaAlbum.updateMany({ where: { id: item.albumId, coverItemId: id }, data: { coverItemId: null } });
    }
    await this.removeFiles([item.storageKey]);
    await auditContent(this.prisma, actor, 'DELETE_MEDIA_ITEM', 'MEDIA_ITEM', `Deleted ${item.kind.toLowerCase()} "${item.title ?? item.originalName ?? item.id}"`, id);
    return { success: true };
  }

  /** Stand-alone videos (EVENT -> /media/videos, RACE_DAY -> /results/videos) or press-kit files. */
  async listItems(kind: 'VIDEO' | 'PRESS_KIT', section?: 'EVENT' | 'RACE_DAY') {
    const where: Prisma.MediaItemWhereInput =
      kind === 'VIDEO' ? { albumId: null, kind: MediaKind.VIDEO, ...(section ? { section } : {}) } : { albumId: null, section: MediaSection.PRESS_KIT };
    const rows = await this.prisma.mediaItem.findMany({ where, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }], take: 1000 });
    return rows.map(itemView);
  }

  async addVideoLink(dto: CreateVideoLinkDto, actor: ContentActor) {
    const parsed = parseVideoUrl(dto.url);
    if (!parsed) throw new BadRequestException('Paste a YouTube, Vimeo or Cloudflare Stream link (for example https://www.youtube.com/watch?v=...).');
    const item = await this.prisma.mediaItem.create({
      data: {
        section: dto.section,
        kind: MediaKind.VIDEO,
        source: 'EMBED',
        url: parsed.url,
        embedProvider: parsed.provider,
        embedId: parsed.id,
        title: dto.title,
        caption: dto.caption ?? null,
        status: dto.status ?? 'PUBLISHED',
        publishedAt: new Date(),
        createdByEmail: actor.email,
      },
    });
    await auditContent(this.prisma, actor, 'ADD_VIDEO', 'MEDIA_ITEM', `Added video "${item.title}"`, item.id);
    return itemView(item);
  }

  async listCommunity() {
    const rows = await this.prisma.mediaItem.findMany({
      where: { albumId: null, section: MediaSection.COMMUNITY },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      take: 500,
    });
    return rows.map(itemView);
  }

  async addCommunityLink(dto: CreateCommunityPostDto, actor: ContentActor) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(dto.url.trim());
    } catch {
      throw new BadRequestException('Enter a valid https:// link.');
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      throw new BadRequestException('Only http(s) links are allowed.');
    }

    const embed = dto.kind === 'VIDEO' ? (parseVideoUrl(dto.url) ?? parseInstagramUrl(dto.url)) : parseInstagramUrl(dto.url);
    const item = await this.prisma.mediaItem.create({
      data: {
        section: MediaSection.COMMUNITY,
        kind: dto.kind === 'VIDEO' ? MediaKind.VIDEO : MediaKind.IMAGE,
        source: embed ? 'EMBED' : 'LINK',
        url: embed ? embed.url : parsedUrl.toString(),
        embedProvider: embed?.provider ?? null,
        embedId: embed?.id ?? null,
        title: dto.title,
        caption: dto.caption ?? null,
        creatorHandle: dto.creatorHandle ?? null,
        status: dto.status ?? 'PUBLISHED',
        publishedAt: new Date(),
        createdByEmail: actor.email,
      },
    });
    await auditContent(this.prisma, actor, 'ADD_COMMUNITY_MEDIA', 'MEDIA_ITEM', `Added community ${dto.kind.toLowerCase()} "${item.title}"`, item.id);
    return itemView(item);
  }

  async uploadCommunityPhoto(file: UploadedFileLike | undefined, meta: UploadMetaDto & { creatorHandle?: string | null }, actor: ContentActor) {
    const stored = await this.store(file, ['IMAGE'], 'community');
    const item = await this.prisma.mediaItem.create({
      data: {
        section: MediaSection.COMMUNITY,
        kind: MediaKind.IMAGE,
        source: 'UPLOAD',
        storageKey: stored.key,
        url: stored.url,
        originalName: stored.originalName,
        mime: stored.mime,
        bytes: stored.bytes,
        title: meta.title ?? stored.originalName ?? 'Community photo',
        caption: meta.caption ?? null,
        creatorHandle: meta.creatorHandle ?? null,
        status: meta.status ?? 'PUBLISHED',
        publishedAt: new Date(),
        createdByEmail: actor.email,
      },
    });
    await auditContent(this.prisma, actor, 'UPLOAD_COMMUNITY_PHOTO', 'MEDIA_ITEM', `Uploaded community photo "${item.title}"`, item.id);
    return itemView(item);
  }

  async uploadVideo(file: UploadedFileLike | undefined, meta: UploadMetaDto, actor: ContentActor) {
    if (!meta.title) throw new BadRequestException('Give the video a title.');
    const stored = await this.store(file, ['VIDEO'], 'videos');
    return this.createUploaded(stored, { section: meta.section ?? 'EVENT', kind: MediaKind.VIDEO, title: meta.title, caption: meta.caption ?? null, status: meta.status ?? 'PUBLISHED' }, actor, 'UPLOAD_VIDEO');
  }

  async uploadPressKit(file: UploadedFileLike | undefined, meta: UploadMetaDto, actor: ContentActor) {
    if (!meta.title) throw new BadRequestException('Give the file a title (for example "Official logo, PNG").');
    const stored = await this.store(file, ['IMAGE', 'DOCUMENT'], 'press-kit');
    const kind = stored.kind === 'IMAGE' ? MediaKind.IMAGE : MediaKind.DOCUMENT;
    return this.createUploaded(stored, { section: MediaSection.PRESS_KIT, kind, title: meta.title, caption: meta.caption ?? null, status: meta.status ?? 'PUBLISHED' }, actor, 'UPLOAD_PRESS_KIT');
  }

  private async createUploaded(
    stored: StoredFile,
    data: { section: MediaSection | 'EVENT' | 'RACE_DAY'; kind: MediaKind; title: string; caption: string | null; status: 'PUBLISHED' | 'HIDDEN' },
    actor: ContentActor,
    action: string,
  ) {
    try {
      const item = await this.prisma.mediaItem.create({
        data: {
          section: data.section,
          kind: data.kind,
          source: 'UPLOAD',
          storageKey: stored.key,
          url: stored.url,
          originalName: stored.originalName,
          mime: stored.mime,
          bytes: stored.bytes,
          title: data.title,
          caption: data.caption,
          status: data.status,
          publishedAt: new Date(),
          createdByEmail: actor.email,
        },
      });
      await auditContent(this.prisma, actor, action, 'MEDIA_ITEM', `Uploaded "${item.title}"`, item.id);
      return itemView(item);
    } catch (e) {
      await this.removeFiles([stored.key]);
      throw e;
    }
  }

  // ------------------------------------------------------------------ helpers

  private async findAlbum(id: string) {
    const album = await this.prisma.mediaAlbum.findUnique({ where: { id } });
    if (!album) throw new NotFoundException('Album not found.');
    return album;
  }

  private async checkRace(raceCategoryId: string | null | undefined) {
    if (!raceCategoryId) return;
    const race = await this.prisma.eventCategoryConfig.findUnique({ where: { id: raceCategoryId }, select: { id: true } });
    if (!race) throw new BadRequestException('That race does not exist.');
  }

  private async freeAlbumSlug(base: string): Promise<string> {
    for (let i = 0; i < 50; i++) {
      const slug = i === 0 ? base : `${base}-${i + 1}`;
      if (!(await this.prisma.mediaAlbum.findUnique({ where: { slug }, select: { id: true } }))) return slug;
    }
    return `${base}-${Date.now().toString(36)}`;
  }
}
