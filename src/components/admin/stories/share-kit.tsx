"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Download, Film, Loader2, Share2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { shareKitAction, type ShareKitResult } from "@/lib/actions/admin-stories";
import { makeVideo, videoSupported } from "@/lib/stories/video";
import type { Platform } from "@/lib/stories/caption";

type Kit = Extract<ShareKitResult, { ok: true }>;
type Asset = { file: File; url: string };

const PLATFORMS: { id: Platform; label: string }[] = [
  { id: "instagram", label: "Instagram" },
  { id: "tiktok", label: "TikTok" },
];

async function fetchFile(src: string, name: string): Promise<Asset | null> {
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    const file = new File([blob], name, { type: blob.type || "image/png" });
    return { file, url: URL.createObjectURL(file) };
  } catch {
    return null;
  }
}

function canShareFile(file: File): boolean {
  return typeof navigator !== "undefined" && !!navigator.canShare && navigator.canShare({ files: [file] });
}

function save(asset: Asset) {
  const a = document.createElement("a");
  a.href = asset.url;
  a.download = asset.file.name;
  a.click();
}

/**
 * Ready-to-post kit for one post: story image (9:16), feed image (4:5), a
 * short video for Reels/TikTok, and the caption. On a phone, Share opens the
 * system share sheet straight into Instagram or TikTok; the caption (or the
 * link, for a story's link sticker) is copied at the same time.
 *
 * Why not post automatically? Instagram's and TikTok's posting APIs need an
 * approved developer app and account review (TikTok keeps posts private
 * until its audit passes). The share sheet works today with no setup.
 */
export function ShareKit({ postId }: { postId: string }) {
  const [kit, setKit] = useState<Kit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [platform, setPlatform] = useState<Platform>("instagram");
  const [story, setStory] = useState<Asset | null>(null);
  const [feed, setFeed] = useState<Asset | null>(null);
  const [video, setVideo] = useState<Asset | null>(null);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [canVideo, setCanVideo] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const res = await shareKitAction({ id: postId });
      if (!alive) return;
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setKit(res);
      const [s, f] = await Promise.all([
        fetchFile(`/api/story/${postId}`, `shoeboxx-story-${res.code}.png`),
        fetchFile(`/api/story/${postId}?format=post`, `shoeboxx-post-${res.code}.png`),
      ]);
      if (!alive) return;
      setStory(s);
      setFeed(f);
      setCanVideo(videoSupported());
    })();
    return () => {
      alive = false;
    };
  }, [postId]);

  const caption = kit?.captions[platform] ?? "";
  const link = kit ? `https://${kit.shortUrl}` : "";

  const copy = (text: string, what: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast.success(`${what} copied. Paste it in the app.`),
      () => undefined,
    );
  };

  /** Share sheet with the file; copy the caption (or link) in the same tap. */
  const share = (asset: Asset, copyText: string, what: string) => {
    copy(copyText, what);
    if (canShareFile(asset.file)) {
      navigator.share({ files: [asset.file] }).catch(() => undefined);
    } else {
      save(asset);
    }
  };

  const buildVideo = async () => {
    if (!kit) return;
    setVideoProgress(0);
    try {
      const { blob, ext } = await makeVideo(
        {
          photos: kit.photos,
          endCard: story?.file ?? null,
          title: kit.title,
          price: kit.price,
        },
        setVideoProgress,
      );
      const file = new File([blob], `shoeboxx-${kit.code}.${ext}`, {
        type: blob.type,
      });
      setVideo({ file, url: URL.createObjectURL(file) });
      if (ext === "webm") toast.message("Saved as WebM. TikTok takes it; for Reels, make it on an iPhone (MP4).");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't make the video.");
    } finally {
      setVideoProgress(null);
    }
  };

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!kit) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Getting your post ready…
      </p>
    );
  }

  const isLink = kit.template === "link";

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-lg border-2 border-primary bg-background p-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Your link</p>
        <p className="break-all text-xl font-semibold text-foreground">{kit.shortUrl}</p>
        <p className="text-xs text-muted-foreground">
          Opens {kit.targetPath === "/" ? "the home page" : kit.targetPath}
        </p>
        <button
          type="button"
          onClick={() => {
            copy(link, "Link");
            setLinkCopied(true);
            setTimeout(() => setLinkCopied(false), 1500);
          }}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
        >
          {linkCopied ? <Check className="size-4" /> : <Copy className="size-4" />}{" "}
          {linkCopied ? "Copied" : "Copy link"}
        </button>
        <ul className="space-y-1 pt-1 text-xs text-muted-foreground">
          <li>
            <span className="font-medium text-foreground">Instagram story:</span> add a Link sticker and paste.
          </li>
          <li>
            <span className="font-medium text-foreground">Instagram post or Reel:</span> links in captions can&rsquo;t
            be tapped, so put it in your bio (Edit profile, Links) and say &ldquo;link in bio&rdquo;.
          </li>
          <li>
            <span className="font-medium text-foreground">TikTok:</span> paste it in your profile&rsquo;s bio link (Edit
            profile, Website). TikTok only shows bio links on business accounts and bigger personal accounts.
          </li>
        </ul>
      </div>

      <p className="text-sm font-medium text-foreground">Want a picture to go with it?</p>
      <div className="flex gap-1 rounded-full bg-secondary p-1 text-sm">
        {PLATFORMS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPlatform(p.id)}
            className={cn(
              "flex-1 rounded-full px-3 py-1.5 font-medium",
              platform === p.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <AssetCard
          title="Story"
          hint={platform === "instagram" ? "Link sticker: link is copied" : "Photo post / story"}
          asset={story}
          aspect="aspect-[9/16]"
          onShare={() =>
            story &&
            share(story, platform === "instagram" ? link : caption, platform === "instagram" ? "Link" : "Caption")
          }
        />
        <AssetCard
          title={platform === "instagram" ? "Feed post" : "Photo"}
          hint="Caption is copied"
          asset={feed}
          aspect="aspect-[4/5]"
          onShare={() => feed && share(feed, caption, "Caption")}
        />
        {!isLink && (
          <div className="space-y-1.5">
            <div className="relative flex aspect-[9/16] items-center justify-center overflow-hidden rounded-lg border border-border bg-secondary">
              {video ? (
                <video src={video.url} className="size-full object-cover" muted loop playsInline autoPlay />
              ) : videoProgress != null ? (
                <span className="px-2 text-center text-xs text-muted-foreground tnum">
                  Recording… {Math.round(videoProgress * 100)}%
                </span>
              ) : (
                <button
                  type="button"
                  disabled={!canVideo || kit.photos.length === 0}
                  onClick={buildVideo}
                  className="flex flex-col items-center gap-1 px-2 text-center text-xs text-foreground disabled:opacity-50"
                >
                  <Film className="size-5" />
                  {kit.photos.length === 0 ? "Add photos first" : canVideo ? "Make video" : "Not in this browser"}
                </button>
              )}
            </div>
            <p className="text-xs font-medium text-foreground">{platform === "instagram" ? "Reel" : "Video"}</p>
            {video && (
              <button
                type="button"
                onClick={() => share(video, caption, "Caption")}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-primary px-2 py-1.5 text-xs font-medium text-primary-foreground"
              >
                <Share2 className="size-3.5" /> Share
              </button>
            )}
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-foreground">Caption</p>
          <button
            type="button"
            onClick={() => {
              copy(caption, "Caption");
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copy
          </button>
        </div>
        <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-background p-3 font-sans text-sm text-foreground">
          {caption}
        </pre>
      </div>

      <p className="text-xs text-muted-foreground">
        Tap Share on a picture and pick {platform === "instagram" ? "Instagram" : "TikTok"}. The{" "}
        {platform === "instagram" ? "link (for a story) or caption" : "caption"} is copied at the same time, so just
        paste.
      </p>
    </div>
  );
}

function AssetCard({
  title,
  hint,
  asset,
  aspect,
  onShare,
}: {
  title: string;
  hint: string;
  asset: Asset | null;
  aspect: string;
  onShare: () => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className={cn("overflow-hidden rounded-lg border border-border bg-secondary", aspect)}>
        {asset ? (
          // eslint-disable-next-line @next/next/no-img-element -- generated PNG blob
          <img src={asset.url} alt={`${title} preview`} className="size-full object-cover" />
        ) : (
          <div className="flex size-full items-center justify-center">
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          </div>
        )}
      </div>
      <p className="text-xs font-medium text-foreground">{title}</p>
      <p className="hidden text-[11px] text-muted-foreground sm:block">{hint}</p>
      {asset && (
        <div className="flex gap-1">
          <button
            type="button"
            onClick={onShare}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-primary px-2 py-1.5 text-xs font-medium text-primary-foreground"
          >
            <Share2 className="size-3.5" /> Share
          </button>
          <button
            type="button"
            onClick={() => save(asset)}
            title="Save"
            className="rounded-md border border-border px-2 py-1.5 text-muted-foreground hover:text-foreground"
          >
            <Download className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
