"use client";

import { useState, useTransition } from "react";
import { Megaphone } from "lucide-react";
import { toast } from "sonner";
import { createStoryPostAction } from "@/lib/actions/admin-stories";
import { ShareKit } from "@/components/admin/stories/share-kit";

/**
 * "Post it" on a product page: one tap makes the tracked link plus a story,
 * feed post, video and caption for Instagram and TikTok.
 */
export function PostItCard({ productId, highlight = false }: { productId: string; highlight?: boolean }) {
  const [postId, setPostId] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const make = () =>
    start(async () => {
      const res = await createStoryPostAction({ template: "single", productIds: [productId] });
      if (!res.ok) toast.error(res.message);
      else setPostId(res.id);
    });

  return (
    <section
      className={
        highlight && !postId
          ? "space-y-3 rounded-2xl border-2 border-primary bg-card p-4"
          : "space-y-3 rounded-2xl border border-border bg-card p-4"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg uppercase tracking-wide text-foreground">
            <Megaphone className="size-4" /> Post it
          </h2>
          <p className="text-sm text-muted-foreground">
            {highlight ? "It's live. " : ""}A short link plus a story, feed post, video and caption for Instagram and TikTok.
          </p>
        </div>
        {!postId && (
          <button
            type="button"
            onClick={make}
            disabled={pending}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
          >
            {pending ? "Making…" : "Get link"}
          </button>
        )}
      </div>
      {postId && <ShareKit postId={postId} />}
    </section>
  );
}
