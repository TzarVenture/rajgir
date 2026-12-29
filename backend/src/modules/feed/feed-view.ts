import type { Prisma } from '@prisma/client';
import { embedUrl, videoThumbnail } from '../content/content.util';
import { publicFileUrl } from '../storage/public-url';
import { displayName } from '../users/users.service';

/* How posts, comments and their authors are read and shaped for the API. */

export const AUTHOR_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  avatarKey: true,
  role: true,
  influencer: { select: { stageName: true } },
} satisfies Prisma.UserSelect;

type AuthorRow = Prisma.UserGetPayload<{ select: typeof AUTHOR_SELECT }>;

/** Never includes email or phone: the feed is read by every member. */
export function authorView(user: AuthorRow) {
  return {
    id: user.id,
    name: displayName(user) || 'Member',
    stageName: user.influencer?.stageName ?? null,
    role: user.role,
    avatarUrl: publicFileUrl(user.avatarKey),
  };
}

/** Comments that count and show: written by a member who is not suspended, under a parent that also shows. */
export const VISIBLE_COMMENT: Prisma.FeedCommentWhereInput = {
  author: { status: { not: 'SUSPENDED' } },
  OR: [{ parentId: null }, { parent: { author: { status: { not: 'SUSPENDED' } } } }],
};

export function postInclude(viewerId: string) {
  return {
    author: { select: AUTHOR_SELECT },
    media: { orderBy: { sortOrder: 'asc' } },
    likes: { where: { userId: viewerId }, select: { userId: true } },
    saves: { where: { userId: viewerId }, select: { userId: true } },
    _count: { select: { likes: true, shares: true, comments: { where: VISIBLE_COMMENT } } },
  } satisfies Prisma.FeedPostInclude;
}

type PostRow = Prisma.FeedPostGetPayload<{ include: ReturnType<typeof postInclude> }>;

export interface Viewer {
  id: string;
  role: string | null;
}

export function postView(post: PostRow, viewer: Viewer) {
  const mine = post.authorId === viewer.id;
  return {
    id: post.id,
    body: post.body,
    author: authorView(post.author),
    media: post.media.map((m) => ({ id: m.id, kind: m.kind, url: publicFileUrl(m.key), width: m.width, height: m.height })),
    video: post.videoProvider && post.videoEmbedId
      ? { embedUrl: embedUrl(post.videoProvider, post.videoEmbedId), thumbnailUrl: videoThumbnail(post.videoProvider, post.videoEmbedId) }
      : null,
    likeCount: post._count.likes,
    commentCount: post._count.comments,
    shareCount: post._count.shares,
    liked: post.likes.length > 0,
    saved: post.saves.length > 0,
    canEdit: mine,
    canDelete: mine || viewer.role === 'SUPER_ADMIN',
    createdAt: post.createdAt.toISOString(),
    editedAt: post.editedAt?.toISOString() ?? null,
  };
}
