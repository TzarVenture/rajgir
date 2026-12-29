"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LuLoaderCircle, LuPenLine } from "react-icons/lu";
import { loadFeedAction } from "@/app/actions/feed";
import { Alert, secondary } from "@/components/community/ui";
import { Avatar } from "@/components/profile/Avatar";
import type { ApiFeedFilter, ApiFeedPost } from "@/lib/api";
import PostCard, { type FeedMe } from "./PostCard";
import PostComposer from "./PostComposer";

interface Props {
  me: FeedMe;
  canPost: boolean;
  filter?: ApiFeedFilter;
  initialPosts: ApiFeedPost[];
  initialCursor: string | null;
  error: string | null;
}

const EMPTY: Record<"all" | ApiFeedFilter, { title: string; text: string }> = {
  all: { title: "No posts yet", text: "Posts from our influencers will appear here." },
  saved: { title: "Nothing saved", text: "Press Save on a post to keep it here." },
  mine: { title: "You have not posted yet", text: "Share a training run, a tip or a race day story." },
};

/** The list of posts: a composer for influencers, then posts that load as you scroll. */
export default function FeedView({ me, canPost, filter, initialPosts, initialCursor, error }: Props) {
  const router = useRouter();
  const [posts, setPosts] = useState(initialPosts);
  const [cursor, setCursor] = useState(initialCursor);
  const [loading, setLoading] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);

  const loadMore = useCallback(async () => {
    if (!cursor || inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setMoreError(null);
    const res = await loadFeedAction({ cursor, filter });
    inFlight.current = false;
    setLoading(false);
    if (!res.success || !res.data) return setMoreError(res.error ?? "More posts could not be loaded.");
    const page = res.data;
    setPosts((list) => [...list, ...page.posts.filter((p) => !list.some((x) => x.id === p.id))]);
    setCursor(page.nextCursor);
  }, [cursor, filter]);

  // Load the next page shortly before the end is reached. After a failure only the button retries.
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !cursor || moreError) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && void loadMore(), { rootMargin: "600px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [cursor, moreError, loadMore]);

  const onChange = useCallback((post: ApiFeedPost) => setPosts((list) => list.map((p) => (p.id === post.id ? post : p))), []);
  const onRemoved = useCallback((id: string, message: string) => {
    setPosts((list) => list.filter((p) => p.id !== id));
    setNotice(message);
  }, []);
  const closeComposer = useCallback(() => setWriting(false), []);
  const empty = EMPTY[filter ?? "all"];

  return (
    <div className="space-y-4">
      {canPost && filter !== "saved" ? (
        <div className="flex items-center gap-3 rounded-xl border border-[var(--rd-line)] bg-white p-3 sm:p-4">
          <Avatar name={me.name} src={me.avatarUrl} size="md" />
          <button type="button" onClick={() => setWriting(true)} className="flex h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-full border border-[var(--rd-line)] px-4 text-left text-[14px] text-[var(--rd-mute)] hover:bg-[var(--rd-soft)]">
            <LuPenLine className="h-4 w-4 shrink-0" aria-hidden />
            <span className="truncate">Start a post</span>
          </button>
        </div>
      ) : null}

      {notice ? <Alert tone="good">{notice}</Alert> : null}

      {error ? (
        <div className="space-y-3 rounded-xl border border-[var(--rd-line)] bg-white p-6 text-center">
          <Alert tone="bad">{error}</Alert>
          <button type="button" className={secondary} onClick={() => router.refresh()}>
            Try again
          </button>
        </div>
      ) : posts.length === 0 && !cursor ? (
        <div className="rounded-xl border border-[var(--rd-line)] bg-white px-4 py-12 text-center">
          <p className="text-[16px] font-semibold text-[var(--rd-ink)]">{empty.title}</p>
          <p className="mt-1 text-[14px] text-[var(--rd-mute)]">{empty.text}</p>
        </div>
      ) : (
        posts.map((post) => <PostCard key={post.id} post={post} me={me} onChange={onChange} onRemoved={onRemoved} />)
      )}

      {cursor ? (
        <div ref={sentinel} className="flex flex-col items-center gap-2 py-2">
          {moreError ? <Alert tone="bad">{moreError}</Alert> : null}
          {loading ? (
            <LuLoaderCircle className="h-6 w-6 animate-spin text-[var(--rd-mute)]" aria-label="Loading more posts" />
          ) : (
            <button type="button" className={secondary} onClick={() => void loadMore()}>
              Load more
            </button>
          )}
        </div>
      ) : null}

      {writing ? (
        <PostComposer
          onClose={closeComposer}
          onSaved={(post) => {
            setWriting(false);
            setNotice("Your post is published.");
            setPosts((list) => [post, ...list]);
          }}
        />
      ) : null}
    </div>
  );
}
