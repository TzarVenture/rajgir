"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import type { ApiFeedPost } from "@/lib/api";
import PostCard, { type FeedMe } from "./PostCard";

/** The post's own page: where shared links and notifications lead. */
export default function SinglePost({ initial, me }: { initial: ApiFeedPost; me: FeedMe }) {
  const [post, setPost] = useState(initial);
  const [notice, setNotice] = useState<string | null>(null);
  const onRemoved = useCallback((_id: string, message: string) => setNotice(message), []);

  if (notice) {
    return (
      <div className="rounded-xl border border-[var(--rd-line)] bg-white px-4 py-10 text-center">
        <p role="status" className="text-[15px] text-[var(--rd-ink)]">
          {notice}
        </p>
        <Link href="/feed" className="mt-2 inline-block text-[14px] font-medium text-[var(--rd-accent)] hover:underline">
          Back to the feed
        </Link>
      </div>
    );
  }
  return <PostCard post={post} me={me} single onChange={setPost} onRemoved={onRemoved} />;
}
