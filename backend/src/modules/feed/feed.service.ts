import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { parseVideoUrl } from '../content/content.util';
import { NotificationsService } from '../notifications/notifications.service';
import type { CreateCommentDto, CreatePostDto, FeedQueryDto, ReportPostDto, UpdatePostDto } from './dto/feed.dto';
import { FeedMediaService } from './feed-media.service';
import { AUTHOR_SELECT, VISIBLE_COMMENT, type Viewer, authorView, postInclude, postView } from './feed-view';
import { COMMENT_PAGE_SIZE, FEED_PAGE_SIZE, type Cursor, cleanText, decodeCursor, encodeCursor, postContentProblem } from './feed.rules';

/** Influencers staff stopped: their posts are hidden and cannot be edited until they are back. */
const STOPPED = ['suspended', 'removed'];

const NOT_FOUND = 'This post is no longer available.';

function cursorOf(raw: string | undefined): Cursor | null {
  if (!raw) return null;
  const cursor = decodeCursor(raw);
  if (!cursor) throw new BadRequestException('That page link is not valid. Reload the feed.');
  return cursor;
}

/** Splits `take + 1` rows into the page and the cursor of the next one. */
function page<T extends Cursor>(rows: T[], size: number) {
  const items = rows.slice(0, size);
  return { items, nextCursor: rows.length > size ? encodeCursor(items[items.length - 1]) : null };
}

/**
 * The member feed: influencers publish, every signed-in member reads and interacts. Who may publish is
 * decided by the role and approval checks on the controller; everything about ownership is decided here.
 */
@Injectable()
export class FeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: FeedMediaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** What a member may see. Filtering happens in the query, so a page is never short. */
  private visibleTo(viewerId: string): Prisma.FeedPostWhereInput {
    return {
      status: 'VISIBLE',
      author: { status: { not: 'SUSPENDED' }, OR: [{ influencer: null }, { influencer: { status: null } }, { influencer: { status: { notIn: STOPPED } } }] },
      reports: { none: { reporterId: viewerId } },
    };
  }

  async list(viewer: Viewer, query: FeedQueryDto) {
    const after = cursorOf(query.cursor);
    const and: Prisma.FeedPostWhereInput[] = [this.visibleTo(viewer.id)];
    if (query.filter === 'saved') and.push({ saves: { some: { userId: viewer.id } } });
    if (query.filter === 'mine') and.push({ authorId: viewer.id });
    if (query.authorId) and.push({ authorId: query.authorId });
    if (after) and.push({ OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { lt: after.id } }] });

    const rows = await this.prisma.feedPost.findMany({
      where: { AND: and },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: FEED_PAGE_SIZE + 1,
      include: postInclude(viewer.id),
    });
    const { items, nextCursor } = page(rows, FEED_PAGE_SIZE);
    return { posts: items.map((p) => postView(p, viewer)), nextCursor };
  }

  async get(viewer: Viewer, id: string) {
    const post = await this.prisma.feedPost.findFirst({ where: { AND: [{ id }, this.visibleTo(viewer.id)] }, include: postInclude(viewer.id) });
    if (!post) throw new NotFoundException(NOT_FOUND);
    return postView(post, viewer);
  }

  async create(viewer: Viewer, dto: CreatePostDto) {
    const body = cleanText(dto.body);
    const mediaIds = dto.mediaIds ?? [];
    const link = dto.videoUrl?.trim();
    const video = link ? parseVideoUrl(link) : null;
    if (link && !video) throw new BadRequestException('Use a YouTube, Vimeo or Cloudflare Stream video link.');

    // Only the writer's own uploads that are not already on a post.
    const files = mediaIds.length
      ? await this.prisma.feedMedia.findMany({ where: { id: { in: mediaIds }, ownerId: viewer.id, postId: null }, select: { id: true, kind: true } })
      : [];
    if (files.length !== mediaIds.length) throw new BadRequestException('An attached file is no longer available. Add it again.');
    const problem = postContentProblem(body, files.map((f) => f.kind), !!video);
    if (problem) throw new BadRequestException(problem);

    const id = await this.prisma.$transaction(async (tx) => {
      const post = await tx.feedPost.create({
        data: { authorId: viewer.id, body, videoProvider: video?.provider ?? null, videoEmbedId: video?.id ?? null },
        select: { id: true },
      });
      for (const [sortOrder, mediaId] of mediaIds.entries()) {
        const { count } = await tx.feedMedia.updateMany({ where: { id: mediaId, ownerId: viewer.id, postId: null }, data: { postId: post.id, sortOrder } });
        if (count !== 1) throw new BadRequestException('An attached file is no longer available. Add it again.');
      }
      return post.id;
    });
    return this.get(viewer, id);
  }

  /** The text only: attachments stay as published. */
  async update(viewer: Viewer, id: string, dto: UpdatePostDto) {
    const post = await this.prisma.feedPost.findFirst({ where: { id, status: 'VISIBLE' }, include: { media: { select: { kind: true } }, author: { select: { influencer: { select: { status: true } } } } } });
    if (!post) throw new NotFoundException(NOT_FOUND);
    if (post.authorId !== viewer.id) throw new ForbiddenException('Only the author can edit this post.');
    if (STOPPED.includes(post.author.influencer?.status ?? '')) throw new ForbiddenException('Your influencer profile is not active. Contact the organisers for help.');
    const body = cleanText(dto.body);
    const problem = postContentProblem(body, post.media.map((m) => m.kind), !!post.videoEmbedId);
    if (problem) throw new BadRequestException(problem);
    if (body !== post.body) await this.prisma.feedPost.update({ where: { id }, data: { body, editedAt: new Date() } });
    return this.get(viewer, id);
  }

  /** The author or a super admin. The post, its files, likes, comments and reports all go. */
  async remove(viewer: Viewer, id: string) {
    const admin = viewer.role === 'SUPER_ADMIN';
    // A post staff took down is kept as evidence: its author can no longer delete it.
    const post = await this.prisma.feedPost.findFirst({ where: { id, ...(admin ? {} : { status: 'VISIBLE' }) }, include: { media: { select: { key: true } } } });
    if (!post) throw new NotFoundException(NOT_FOUND);
    if (post.authorId !== viewer.id && !admin) throw new ForbiddenException('You cannot delete this post.');
    await this.prisma.feedPost.delete({ where: { id } });
    await this.media.removeFiles(post.media.map((m) => m.key));
    return { deleted: true };
  }

  private async requirePost(viewerId: string, id: string) {
    const post = await this.prisma.feedPost.findFirst({ where: { AND: [{ id }, this.visibleTo(viewerId)] }, select: { id: true, authorId: true } });
    if (!post) throw new NotFoundException(NOT_FOUND);
    return post;
  }

  async setLike(viewer: Viewer, postId: string, liked: boolean) {
    await this.requirePost(viewer.id, postId);
    const row = { postId, userId: viewer.id };
    if (liked) await this.prisma.feedLike.createMany({ data: [row], skipDuplicates: true });
    else await this.prisma.feedLike.deleteMany({ where: row });
    return { liked, likeCount: await this.prisma.feedLike.count({ where: { postId } }) };
  }

  async setSave(viewer: Viewer, postId: string, saved: boolean) {
    const row = { postId, userId: viewer.id };
    if (saved) {
      await this.requirePost(viewer.id, postId);
      await this.prisma.feedSave.createMany({ data: [row], skipDuplicates: true });
    } else {
      await this.prisma.feedSave.deleteMany({ where: row });
    }
    return { saved };
  }

  async share(viewer: Viewer, postId: string) {
    await this.requirePost(viewer.id, postId);
    await this.prisma.feedShare.createMany({ data: [{ postId, userId: viewer.id }], skipDuplicates: true });
    return { shareCount: await this.prisma.feedShare.count({ where: { postId } }) };
  }

  // ------------------------------------------------------------------ comments

  private commentView(
    c: Prisma.FeedCommentGetPayload<{ include: ReturnType<FeedService['commentInclude']> }>,
    viewer: Viewer,
    postAuthorId: string,
  ) {
    return {
      id: c.id,
      parentId: c.parentId,
      body: c.body,
      author: authorView(c.author),
      replyCount: c._count.replies,
      canDelete: c.authorId === viewer.id || postAuthorId === viewer.id || viewer.role === 'SUPER_ADMIN',
      createdAt: c.createdAt.toISOString(),
    };
  }

  private commentInclude() {
    return {
      author: { select: AUTHOR_SELECT },
      _count: { select: { replies: { where: { author: { status: { not: 'SUSPENDED' as const } } } } } },
    } satisfies Prisma.FeedCommentInclude;
  }

  /** Top-level comments newest first; the replies of one comment oldest first (a conversation reads downwards). */
  async comments(viewer: Viewer, postId: string, parentId: string | null, rawCursor?: string) {
    const post = await this.requirePost(viewer.id, postId);
    const after = cursorOf(rawCursor);
    const newestFirst = parentId === null;
    const and: Prisma.FeedCommentWhereInput[] = [VISIBLE_COMMENT, { postId, parentId }];
    if (after) {
      const op = newestFirst ? 'lt' : 'gt';
      and.push({ OR: [{ createdAt: { [op]: after.createdAt } }, { createdAt: after.createdAt, id: { [op]: after.id } }] });
    }
    const direction = newestFirst ? 'desc' : 'asc';
    const rows = await this.prisma.feedComment.findMany({
      where: { AND: and },
      orderBy: [{ createdAt: direction }, { id: direction }],
      take: COMMENT_PAGE_SIZE + 1,
      include: this.commentInclude(),
    });
    const { items, nextCursor } = page(rows, COMMENT_PAGE_SIZE);
    return { comments: items.map((c) => this.commentView(c, viewer, post.authorId)), nextCursor };
  }

  async addComment(viewer: Viewer & { name: string }, postId: string, dto: CreateCommentDto) {
    const post = await this.requirePost(viewer.id, postId);
    const body = cleanText(dto.body);
    if (!body) throw new BadRequestException('Write a comment first.');

    let parentId: string | null = null;
    let repliedTo: string | null = null;
    if (dto.parentId) {
      const parent = await this.prisma.feedComment.findFirst({ where: { AND: [VISIBLE_COMMENT, { id: dto.parentId, postId }] } });
      if (!parent) throw new NotFoundException('That comment is no longer there.');
      parentId = parent.parentId ?? parent.id;
      repliedTo = parent.authorId;
    }

    const created = await this.prisma.feedComment.create({
      data: { postId, authorId: viewer.id, parentId, body },
      include: this.commentInclude(),
    });

    const preview = body.length > 120 ? `${body.slice(0, 117)}...` : body;
    const recipients = new Map<string, string>();
    if (post.authorId !== viewer.id) recipients.set(post.authorId, `${viewer.name} commented on your post`);
    if (repliedTo && repliedTo !== viewer.id) recipients.set(repliedTo, `${viewer.name} replied to your comment`);
    await Promise.all(
      [...recipients].map(([userId, title]) =>
        this.notifications.notifyUser({ userId, category: 'SYSTEM', title, message: preview, href: `/feed/${postId}` }),
      ),
    );
    return this.commentView(created, viewer, post.authorId);
  }

  /** The writer, the post's author or a super admin. Replies go with their comment. */
  async deleteComment(viewer: Viewer, commentId: string) {
    const comment = await this.prisma.feedComment.findUnique({ where: { id: commentId }, include: { post: { select: { authorId: true } } } });
    if (!comment) throw new NotFoundException('That comment is no longer there.');
    if (comment.authorId !== viewer.id && comment.post.authorId !== viewer.id && viewer.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('You cannot delete this comment.');
    }
    await this.prisma.feedComment.deleteMany({ where: { id: commentId } });
    return { commentCount: await this.prisma.feedComment.count({ where: { AND: [VISIBLE_COMMENT, { postId: comment.postId }] } }) };
  }

  // ------------------------------------------------------------------ reports

  /** Once per member and post. The reporter stops seeing the post; staff decide whether everyone does. */
  async report(viewer: Viewer, postId: string, dto: ReportPostDto) {
    // Reporting twice (two tabs) is fine, so look for the post without the "not reported by me" filter.
    const post = await this.prisma.feedPost.findFirst({ where: { id: postId, status: 'VISIBLE' }, select: { authorId: true } });
    if (!post) throw new NotFoundException(NOT_FOUND);
    if (post.authorId === viewer.id) throw new BadRequestException('You cannot report your own post.');
    const { count } = await this.prisma.feedReport.createMany({
      data: [{ postId, reporterId: viewer.id, reason: dto.reason, details: cleanText(dto.details) || null }],
      skipDuplicates: true,
    });
    if (count && (await this.prisma.feedReport.count({ where: { postId, status: 'PENDING' } })) === 1) {
      await this.notifications.notifyAdmins({
        category: 'SYSTEM',
        title: 'A feed post was reported',
        message: `Reason: ${dto.reason}. Review it in Moderation Reports.`,
        href: '/admin/moderation-reports',
      });
    }
    return { reported: true };
  }
}
