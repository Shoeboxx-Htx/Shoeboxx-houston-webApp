"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type PanInfo,
} from "motion/react";
import { BellRing, Footprints, Heart, Shirt, ShoppingBag, Share2, X } from "lucide-react";
import { toast } from "sonner";
import {
  getDeckAction,
  getTasteAction,
  identifyFromSwipeAction,
  recordSwipeAction,
  type DeckState,
} from "@/lib/actions/swipe";
import type { SwipeCard, SwipeKind } from "@/lib/swipe/deck-rules";
import type { SwipePrefs } from "@/lib/swipe/prefs";
import type { TasteProfile } from "@/lib/customers/affinity";
import { ProductImage } from "@/components/product/product-image";
import { SizeChips } from "@/components/account/profile-form";
import { APPAREL_SIZE_RUN, MAX_SAVED_SIZES, SNEAKER_SIZE_RUN } from "@/lib/sizes";
import { cn } from "@/lib/utils";

type Action = "pass" | "like" | "hunt";

const SIGNUP_AFTER = 10;
const TASTE_AFTER = 20;
const THRESHOLD = 110;

function usd(n: number) {
  return `$${n.toLocaleString()}`;
}

function priceLine(c: SwipeCard): string {
  if (c.kind === "in_stock") return `In stock in ${c.size} · ${c.price != null ? usd(c.price) : ""}`;
  const cond = c.condition === "used" ? "used" : "new";
  const where = c.size ? `in your size ${c.size}` : "";
  if (c.price == null) return `If it came back ${where} (${cond}), would you cop?`;
  return c.kind === "discovery"
    ? `If we got it ${where}, ${cond}: ${usd(c.price)}`
    : `If it came back ${where}, ${cond}: ${usd(c.price)}`;
}

const KIND_LABEL: Record<SwipeKind, string> = { shoes: "Shoes", clothing: "Clothing" };

function prefsReady(p: SwipePrefs): boolean {
  if (!p.kinds.length) return false;
  if (p.kinds.includes("shoes") && !p.shoeSizes.length) return false;
  if (p.kinds.includes("clothing") && !p.apparelSizes.length) return false;
  return true;
}

function prefsLine(p: SwipePrefs): string {
  return p.kinds
    .map((k) => `${KIND_LABEL[k]} ${(k === "shoes" ? p.shoeSizes : p.apparelSizes).join(", ")}`)
    .join(" · ");
}

export function SwipeDeck({ initialPrefs, identified: initiallyIdentified }: { initialPrefs: SwipePrefs; identified: boolean }) {
  const initiallyReady = prefsReady(initialPrefs);
  const [prefs, setPrefs] = useState<SwipePrefs>(initialPrefs);
  const [stage, setStage] = useState<"onboarding" | "loading" | "deck">(initiallyReady ? "loading" : "onboarding");
  const [cards, setCards] = useState<SwipeCard[]>([]);
  const [count, setCount] = useState(0);
  const [identified, setIdentified] = useState(initiallyIdentified);
  const [promptOpen, setPromptOpen] = useState(false);
  const [promptDismissed, setPromptDismissed] = useState(false);
  const [taste, setTaste] = useState<TasteProfile | null>(null);
  const [tasteShown, setTasteShown] = useState(false);
  const [buy, setBuy] = useState<{ url: string; card: SwipeCard } | null>(null);
  const [pendingHunts, setPendingHunts] = useState(0);
  const shownAt = useRef(0);
  const [, startTransition] = useTransition();

  const apply = useCallback((res: DeckState) => {
    setPrefs(res.prefs);
    setIdentified(res.identified);
    setCards(res.cards);
    setStage(res.ready ? "deck" : "onboarding");
    shownAt.current = Date.now();
  }, []);

  const load = (pick: SwipePrefs) => {
    setStage("loading");
    startTransition(async () => apply(await getDeckAction(pick)));
  };

  useEffect(() => {
    if (!initiallyReady) return;
    let live = true;
    getDeckAction().then((res) => {
      if (live) apply(res);
    });
    return () => {
      live = false;
    };
  }, [initiallyReady, apply]);

  const top = cards[0];

  const swipe = (action: Action) => {
    if (!top) return;
    const dwellMs = Math.min(600000, Date.now() - shownAt.current);
    const card = top;
    setCards((c) => c.slice(1));
    shownAt.current = Date.now();
    const next = count + 1;
    setCount(next);

    startTransition(async () => {
      const res = await recordSwipeAction({
        productId: card.productId,
        unitId: card.unitId,
        kind: card.kind,
        condition: card.condition,
        size: card.size,
        action,
        dwellMs,
      });
      if (!res.ok) return;
      if (res.buyUrl) setBuy({ url: res.buyUrl, card });
      if (res.hunted) toast.success("Got it. We'll email you first if it comes in.");
      if (res.huntNeedsEmail) {
        setPendingHunts((n) => n + 1);
        setPromptOpen(true);
      }
    });

    if (!identified && !promptDismissed && next === SIGNUP_AFTER) setPromptOpen(true);
    if (!tasteShown && next === TASTE_AFTER) {
      setTasteShown(true);
      startTransition(async () => setTaste(await getTasteAction()));
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (stage !== "deck" || promptOpen || taste || buy) return;
      if (e.key === "ArrowLeft") swipe("pass");
      if (e.key === "ArrowRight") swipe("like");
      if (e.key === "ArrowUp") swipe("hunt");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (stage === "onboarding") {
    return <Onboarding initial={prefs} onStart={load} />;
  }

  if (stage === "loading") {
    return <div className="mx-auto aspect-[3/4] w-full max-w-sm animate-pulse rounded-2xl border border-border/60 bg-card/40" />;
  }

  return (
    <div className="mx-auto w-full max-w-sm">
      <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground">
        <span>
          <span className="tabular-nums text-foreground">{prefsLine(prefs)}</span>{" "}
          <button type="button" onClick={() => setStage("onboarding")} className="text-gold hover:underline">
            change
          </button>
        </span>
        <span className="tabular-nums">{count} swiped</span>
      </div>

      <div className="relative aspect-[3/4] w-full">
        <AnimatePresence>
          {top ? (
            cards
              .slice(0, 2)
              .reverse()
              .map((c, i, arr) => (
                <DeckCard key={c.key} card={c} isTop={i === arr.length - 1} onSwipe={swipe} />
              ))
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl border border-dashed border-border p-6 text-center"
            >
              <p className="font-display text-xl uppercase text-foreground">That&rsquo;s the whole rack</p>
              <p className="mt-2 text-sm text-muted-foreground">
                You&rsquo;ve seen everything for now. New pairs and sold styles get added all the time.
              </p>
              <div className="mt-5 flex gap-2">
                <Link href="/shop" className="rounded-md border border-gold/40 px-4 py-2 text-sm text-gold">
                  Shop in stock
                </Link>
                <button
                  type="button"
                  onClick={() => startTransition(async () => setTaste(await getTasteAction()))}
                  className="rounded-md border border-border px-4 py-2 text-sm text-foreground"
                >
                  See my taste
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {top && (
        <div className="mt-5 grid grid-cols-3 items-start gap-2">
          <ActionButton label="Pass" hint="Not for me" onClick={() => swipe("pass")} className="text-muted-foreground">
            <X className="size-6" />
          </ActionButton>
          {top.kind === "in_stock" ? (
            <ActionButton label="Buy it" hint="It's here now" onClick={() => swipe("like")} className="text-gold" big>
              <ShoppingBag className="size-6" />
            </ActionButton>
          ) : (
            <ActionButton label="Notify me" hint="Email me first if it comes in" onClick={() => swipe("hunt")} className="text-gold" big>
              <BellRing className="size-6" />
            </ActionButton>
          )}
          <ActionButton label="I'd buy it" hint="At this price" onClick={() => swipe("like")} className="text-foreground">
            <Heart className="size-6" />
          </ActionButton>
        </div>
      )}
      <p className="mt-4 text-center text-xs text-muted-foreground">
        <span className="text-gold">Notify me</span> means we look for this pair in your size and email you first when
        one comes in, with 30 minutes to buy it before anyone else. Swipe left to pass, right if you&rsquo;d buy it, up to
        get notified. Arrow keys work too.
      </p>

      {buy && (
        <Overlay onClose={() => setBuy(null)}>
          <p className="font-display text-2xl uppercase text-foreground">It&rsquo;s here. Buy it?</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {buy.card.brand} {buy.card.model} is in stock in {buy.card.size}
            {buy.card.price != null ? ` at ${usd(buy.card.price)}` : ""}. It&rsquo;s one pair.
          </p>
          <div className="mt-5 flex gap-2">
            <Link href={buy.url} className="flex-1 rounded-md bg-metallic px-4 py-3 text-center font-display text-sm uppercase tracking-widest text-black">
              See it
            </Link>
            <button type="button" onClick={() => setBuy(null)} className="flex-1 rounded-md border border-border px-4 py-3 text-sm text-foreground">
              Keep swiping
            </button>
          </div>
        </Overlay>
      )}

      {promptOpen && !identified && (
        <SignupPrompt
          pendingHunts={pendingHunts}
          onDone={(hunts) => {
            setIdentified(true);
            setPromptOpen(false);
            setPendingHunts(0);
            if (hunts) toast.success(`${hunts} pair${hunts === 1 ? "" : "s"} on your Hunt List.`);
          }}
          onDismiss={() => {
            setPromptOpen(false);
            setPromptDismissed(true);
          }}
        />
      )}

      {taste && <TasteCard taste={taste} onClose={() => setTaste(null)} />}
    </div>
  );
}

function ActionButton({
  label,
  hint,
  onClick,
  className,
  big,
  children,
}: {
  label: string;
  hint: string;
  onClick: () => void;
  className?: string;
  big?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button type="button" onClick={onClick} className="group flex flex-col items-center gap-1.5 text-center">
      <span
        className={cn(
          "flex items-center justify-center rounded-full border border-border bg-card/60 transition-transform group-hover:scale-105 group-active:scale-95",
          big ? "size-16 border-gold/50" : "size-14",
          className,
        )}
      >
        {children}
      </span>
      <span className={cn("text-sm font-medium", big ? "text-gold" : "text-foreground")}>{label}</span>
      <span className="text-[11px] leading-tight text-muted-foreground">{hint}</span>
    </button>
  );
}

function DeckCard({ card, isTop, onSwipe }: { card: SwipeCard; isTop: boolean; onSwipe: (a: Action) => void }) {
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-200, 200], [-12, 12]);
  const likeOpacity = useTransform(x, [20, THRESHOLD], [0, 1]);
  const passOpacity = useTransform(x, [-THRESHOLD, -20], [1, 0]);
  const huntOpacity = useTransform(y, [-THRESHOLD, -20], [1, 0]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y < -THRESHOLD && Math.abs(info.offset.y) > Math.abs(info.offset.x)) onSwipe("hunt");
    else if (info.offset.x > THRESHOLD) onSwipe("like");
    else if (info.offset.x < -THRESHOLD) onSwipe("pass");
  };

  return (
    <motion.div
      className={cn(
        "absolute inset-0 touch-none select-none overflow-hidden rounded-2xl border border-border/60 bg-card shadow-xl",
        isTop ? "cursor-grab active:cursor-grabbing" : "pointer-events-none",
      )}
      style={isTop ? { x, y, rotate } : undefined}
      drag={isTop}
      dragSnapToOrigin
      dragElastic={0.6}
      onDragEnd={isTop ? onDragEnd : undefined}
      initial={reduce ? false : { scale: isTop ? 1 : 0.96, opacity: isTop ? 1 : 0.7 }}
      animate={{ scale: isTop ? 1 : 0.96, opacity: isTop ? 1 : 0.7 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, x: x.get() >= 0 ? 400 : -400, transition: { duration: 0.25 } }}
    >
      <ProductImage
        path={card.image}
        alt={`${card.brand} ${card.model}`}
        brand={card.brand}
        label={card.model}
        sizes="384px"
        priority={isTop}
        className="aspect-auto h-[68%]"
      />
      {isTop && (
        <>
          <motion.span style={{ opacity: likeOpacity }} className="absolute left-4 top-4 rotate-[-12deg] rounded border-2 border-gold px-2 py-1 font-display text-lg uppercase text-gold">
            I&rsquo;d buy
          </motion.span>
          <motion.span style={{ opacity: passOpacity }} className="absolute right-4 top-4 rotate-[12deg] rounded border-2 border-muted-foreground px-2 py-1 font-display text-lg uppercase text-muted-foreground">
            Pass
          </motion.span>
          <motion.span style={{ opacity: huntOpacity }} className="absolute left-1/2 top-4 -translate-x-1/2 rounded border-2 border-gold bg-black/60 px-2 py-1 font-display text-lg uppercase text-gold">
            {card.kind === "in_stock" ? "Buy it" : "Notify me"}
          </motion.span>
        </>
      )}
      <div className="flex h-[32%] flex-col justify-between p-4">
        <div>
          <div className="flex items-center gap-2">
            <p className="font-display text-xs uppercase tracking-[0.2em] text-muted-foreground">{card.brand}</p>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                card.condition === "new" ? "bg-gold/15 text-gold" : "bg-secondary text-foreground",
              )}
            >
              {card.kind === "in_stock" && card.grade ? card.grade : card.condition === "new" ? "New" : "Used"}
            </span>
            {card.kind === "in_stock" && (
              <span className="rounded-full bg-gold px-2 py-0.5 text-[10px] font-semibold uppercase text-black">In stock</span>
            )}
          </div>
          <p className="mt-1 line-clamp-1 font-display text-xl uppercase leading-tight text-foreground">{card.model}</p>
          {card.colorway && <p className="line-clamp-1 text-sm text-muted-foreground">&ldquo;{card.colorway}&rdquo;</p>}
        </div>
        <p className="price text-sm font-medium text-foreground">{priceLine(card)}</p>
      </div>
    </motion.div>
  );
}

function Overlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm rounded-2xl border border-border bg-background p-6 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

function SignupPrompt({
  pendingHunts,
  onDone,
  onDismiss,
}: {
  pendingHunts: number;
  onDone: (hunts: number) => void;
  onDismiss: () => void;
}) {
  const [email, setEmail] = useState("");
  const [optIn, setOptIn] = useState(false);
  const [pending, start] = useTransition();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await identifyFromSwipeAction({ email, emailOptIn: optIn });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      onDone(res.hunts ?? 0);
    });
  };
  return (
    <Overlay onClose={onDismiss}>
      <p className="font-display text-2xl uppercase text-foreground">
        {pendingHunts > 0 ? "Where should we email you?" : "Save your picks"}
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        {pendingHunts > 0
          ? `Add your email and we'll let you know first when ${pendingHunts === 1 ? "that one comes" : `any of those ${pendingHunts} come`} in, with 30 minutes to buy before anyone else.`
          : "Add your email to keep your picks and get notified first when what you want comes in, in your size."}
      </p>
      <form onSubmit={submit} className="mt-4 space-y-3 text-left">
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@email.com"
          aria-label="Email"
          className="w-full rounded-md border border-input bg-background px-3 py-2.5 text-sm text-foreground focus-visible:border-gold focus-visible:outline-none"
        />
        <label className="flex items-start gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} className="mt-0.5" />
          Also email me new pairs in my size. Unsubscribe anytime.
        </label>
        <button
          disabled={pending}
          className="w-full rounded-md bg-metallic px-5 py-3 font-display text-sm uppercase tracking-widest text-black disabled:opacity-60"
        >
          {pending ? "…" : "Save & notify me"}
        </button>
        <button type="button" onClick={onDismiss} className="w-full text-center text-xs text-muted-foreground hover:text-foreground">
          Keep swiping without saving
        </button>
        <p className="text-[11px] text-muted-foreground">
          We use your swipes to personalize alerts and recommendations. See our{" "}
          <Link href="/privacy" className="underline">
            privacy policy
          </Link>
          .
        </p>
      </form>
    </Overlay>
  );
}

const STANCE: Record<TasteProfile["usedStance"], string> = {
  new_only: "Deadstock only",
  used_ok: "Clean used OK",
  prefers_used: "Loves a used deal",
  unknown: "",
};

function TasteCard({ taste, onClose }: { taste: TasteProfile; onClose: () => void }) {
  const brands = taste.brands.slice(0, 3).map((b) => b.label);
  const price = taste.priceBand
    ? taste.priceBand.low === taste.priceBand.high
      ? `~$${taste.priceBand.low}`
      : `$${taste.priceBand.low}–${taste.priceBand.high}`
    : "";
  const params = new URLSearchParams({ b: brands.join(","), p: price, v: STANCE[taste.usedStance] });
  const imageUrl = `/api/taste-card?${params.toString()}`;

  const share = async () => {
    try {
      const blob = await (await fetch(imageUrl)).blob();
      const file = new File([blob], "my-shoeboxx-taste.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "My taste", text: "My Shoeboxx taste" });
        return;
      }
    } catch {
      /* fall through to download */
    }
    window.open(imageUrl, "_blank", "noopener");
  };

  return (
    <Overlay onClose={onClose}>
      <p className="font-display text-xs uppercase tracking-[0.3em] text-gold">Your taste</p>
      <p className="mt-3 font-display text-3xl uppercase leading-tight text-foreground">{brands[0] ?? "Still learning"}</p>
      {brands.length > 1 && <p className="text-lg uppercase text-muted-foreground">{brands.slice(1).join(" · ")}</p>}
      <p className="mt-3 text-sm text-foreground">{taste.summary}</p>
      <div className="mt-5 flex gap-2">
        <button
          type="button"
          onClick={share}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-metallic px-4 py-3 font-display text-sm uppercase tracking-widest text-black"
        >
          <Share2 className="size-4" /> Share to story
        </button>
        <button type="button" onClick={onClose} className="flex-1 rounded-md border border-border px-4 py-3 text-sm text-foreground">
          Keep swiping
        </button>
      </div>
    </Overlay>
  );
}

const STEP_KINDS: { value: SwipeKind[]; label: string; icon: React.ReactNode }[] = [
  { value: ["shoes"], label: "Shoes", icon: <Footprints className="size-6" /> },
  { value: ["clothing"], label: "Clothing", icon: <Shirt className="size-6" /> },
  {
    value: ["shoes", "clothing"],
    label: "Both",
    icon: (
      <span className="flex gap-0.5">
        <Footprints className="size-5" />
        <Shirt className="size-5" />
      </span>
    ),
  },
];

function Onboarding({ initial, onStart }: { initial: SwipePrefs; onStart: (p: SwipePrefs) => void }) {
  const [kinds, setKinds] = useState<SwipeKind[]>(initial.kinds);
  const [shoe, setShoe] = useState<string[]>(initial.shoeSizes);
  const [apparel, setApparel] = useState<string[]>(initial.apparelSizes);
  const draft: SwipePrefs = { kinds, shoeSizes: shoe, apparelSizes: apparel };
  const same = (a: SwipeKind[], b: SwipeKind[]) => a.length === b.length && a.every((k) => b.includes(k));

  return (
    <div className="mx-auto max-w-md space-y-7">
      <section className="space-y-3 text-center">
        <h2 className="font-display text-2xl uppercase text-foreground">What do you want to swipe?</h2>
        <div className="grid grid-cols-3 gap-2">
          {STEP_KINDS.map((k) => {
            const on = same(kinds, k.value);
            return (
              <button
                key={k.label}
                type="button"
                aria-pressed={on}
                onClick={() => setKinds(k.value)}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-xl border px-3 py-4 text-sm font-medium transition-colors",
                  on ? "border-gold bg-gold/10 text-gold" : "border-border text-foreground hover:border-gold/40",
                )}
              >
                {k.icon}
                {k.label}
              </button>
            );
          })}
        </div>
      </section>

      {kinds.includes("shoes") && (
        <section className="space-y-2">
          <h3 className="font-display text-lg uppercase text-foreground">Your shoe sizes</h3>
          <p className="text-xs text-muted-foreground">
            Brands fit differently, so pick every size you wear (up to {MAX_SAVED_SIZES}).
          </p>
          <SizeChips options={SNEAKER_SIZE_RUN} value={shoe} onChange={setShoe} />
        </section>
      )}

      {kinds.includes("clothing") && (
        <section className="space-y-2">
          <h3 className="font-display text-lg uppercase text-foreground">Your clothing sizes</h3>
          <p className="text-xs text-muted-foreground">
            Pick every size you wear. Some brands run small, so it&rsquo;s fine to pick two or three.
          </p>
          <SizeChips options={APPAREL_SIZE_RUN} value={apparel} onChange={setApparel} />
        </section>
      )}

      <button
        type="button"
        disabled={!prefsReady(draft)}
        onClick={() => onStart(draft)}
        className="w-full rounded-md bg-metallic px-6 py-3 font-display text-sm uppercase tracking-widest text-black disabled:opacity-50"
      >
        Start swiping
      </button>
      {!prefsReady(draft) && kinds.length > 0 && (
        <p className="-mt-4 text-center text-xs text-muted-foreground">Pick at least one size for each.</p>
      )}
    </div>
  );
}
