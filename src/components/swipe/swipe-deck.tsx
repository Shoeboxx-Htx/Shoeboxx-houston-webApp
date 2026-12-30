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
import { BellRing, Footprints, Heart, Shirt, X } from "lucide-react";
import { toast } from "sonner";
import { getDeckAction, identifyFromSwipeAction, recordSwipeAction, type DeckState } from "@/lib/actions/swipe";
import type { SwipeCard, SwipeKind } from "@/lib/swipe/deck-rules";
import type { SwipePrefs } from "@/lib/swipe/prefs";
import { SwipeResults } from "@/components/swipe/swipe-results";
import { ProductImage } from "@/components/product/product-image";
import { SizeChips } from "@/components/account/profile-form";
import { APPAREL_SIZE_RUN, MAX_SAVED_SIZES, SNEAKER_SIZE_RUN } from "@/lib/sizes";
import { cn } from "@/lib/utils";
import { pairName } from "@/lib/product-name";

type Action = "pass" | "like" | "hunt";

const SIGNUP_AFTER = 10;
const TASTE_AFTER = 20;
const THRESHOLD = 110;

function usd(n: number) {
  return `$${n.toLocaleString()}`;
}

/** Short status above the price: where this pair stands for them. */
function statusLine(c: SwipeCard): string {
  if (c.kind === "in_stock") return `At the store · size ${c.size}`;
  const size = c.size ? ` · size ${c.size}` : "";
  return c.kind === "discovery" ? `Not in yet${size}` : `Sold out${size}`;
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
  const [stage, setStage] = useState<"onboarding" | "loading" | "deck" | "results">(
    initiallyReady ? "loading" : "onboarding",
  );
  const [cards, setCards] = useState<SwipeCard[]>([]);
  const [count, setCount] = useState(0);
  const [identified, setIdentified] = useState(initiallyIdentified);
  const [promptOpen, setPromptOpen] = useState(false);
  const [promptDismissed, setPromptDismissed] = useState(false);
  const [tasteHinted, setTasteHinted] = useState(false);
  const [pendingHunts, setPendingHunts] = useState(0);
  /** Nothing left to show under the current picks. */
  const [exhausted, setExhausted] = useState(false);
  const [draftPrefs, setDraftPrefs] = useState<SwipePrefs>(initialPrefs);
  const shownAt = useRef(0);
  const [, startTransition] = useTransition();

  const apply = useCallback((res: DeckState) => {
    setPrefs(res.prefs);
    setIdentified(res.identified);
    setCards(res.cards);
    setExhausted(res.ready && res.cards.length === 0);
    setStage(!res.ready ? "onboarding" : res.cards.length ? "deck" : "results");
    shownAt.current = Date.now();
  }, []);

  const load = (pick: SwipePrefs) => {
    setDraftPrefs(pick);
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
    const wasLast = cards.length === 1;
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
      if (card.kind === "in_stock" && action !== "pass") {
        toast(`In the store now: ${pairName(card)}, size ${card.size}${card.price != null ? `, ${usd(card.price)}` : ""}.`, {
          duration: 3500,
        });
      }
      if (res.hunted) toast.success("Got it. We'll email you first if it comes in.");
      if (res.huntNeedsEmail) {
        setPendingHunts((n) => n + 1);
        setPromptOpen(true);
      }
    });

    if (!identified && !promptDismissed && next === SIGNUP_AFTER) setPromptOpen(true);
    if (!tasteHinted && next === TASTE_AFTER) {
      setTasteHinted(true);
      toast("We're starting to get a feel for what you like.", {
        duration: 5000,
        action: { label: "See it", onClick: () => setStage("results") },
      });
    }
    // Out of cards: pull more (everything not swiped yet), else show results.
    if (wasLast) {
      startTransition(async () => {
        const more = await getDeckAction();
        if (more.cards.length) {
          setCards(more.cards);
          shownAt.current = Date.now();
        } else {
          setExhausted(true);
          setStage("results");
        }
      });
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (stage !== "deck" || promptOpen) return;
      if (e.key === "ArrowLeft") swipe("pass");
      if (e.key === "ArrowRight") swipe("like");
      if (e.key === "ArrowUp") swipe(top?.kind === "in_stock" ? "like" : "hunt");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (stage === "onboarding") {
    return <Onboarding key={draftPrefs.kinds.join(",")} initial={draftPrefs} onStart={load} />;
  }

  if (stage === "results") {
    return (
      <SwipeResults
        exhausted={exhausted}
        current={prefs.kinds}
        onKeepSwiping={() => {
          setStage("loading");
          startTransition(async () => apply(await getDeckAction()));
        }}
        onSwitch={(kind) => {
          const next: SwipePrefs = { ...prefs, kinds: [kind] };
          if (prefsReady(next)) load(next);
          else {
            setDraftPrefs(next);
            setStage("onboarding");
          }
        }}
        onChangeSizes={() => {
          setDraftPrefs(prefs);
          setStage("onboarding");
        }}
      />
    );
  }

  if (stage === "loading") {
    return <div className="mx-auto h-[56svh] max-h-[32rem] min-h-[20rem] w-full max-w-sm animate-pulse rounded-2xl border border-border/60 bg-card/40" />;
  }

  return (
    <div className="mx-auto w-full max-w-sm">
      <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground">
        <span>
          <span className="tabular-nums text-foreground">{prefsLine(prefs)}</span>{" "}
          <button
            type="button"
            onClick={() => {
              setDraftPrefs(prefs);
              setStage("onboarding");
            }}
            className="text-gold hover:underline"
          >
            change
          </button>
        </span>
        <span className="flex items-center gap-3">
          <button type="button" onClick={() => setStage("results")} className="text-gold hover:underline">
            My picks{count ? ` (${count})` : ""}
          </button>
        </span>
      </div>

      <div className="relative h-[56svh] max-h-[32rem] min-h-[20rem] w-full">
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
              <p className="font-display text-xl uppercase text-foreground">Loading more…</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {top && (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <ActionButton label="Not for me" onClick={() => swipe("pass")}>
              <X className="size-5" />
            </ActionButton>
            <ActionButton label="I'd buy it" onClick={() => swipe("like")} primary>
              <Heart className="size-5" />
            </ActionButton>
          </div>
          {top.kind !== "in_stock" && (
            <button
              type="button"
              onClick={() => swipe("hunt")}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-border px-4 py-3 text-sm text-foreground hover:border-gold/40"
            >
              <BellRing className="size-4 text-gold" />
              Tell me when it&rsquo;s in my size
            </button>
          )}
          <p className="mt-3 text-center text-[11px] text-muted-foreground">Swipe or tap.<span className="hidden sm:inline"> Arrow keys work too.</span></p>
        </>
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

    </div>
  );
}

function ActionButton({
  label,
  onClick,
  primary,
  children,
}: {
  label: string;
  onClick: () => void;
  primary?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-center justify-center gap-2 rounded-xl border px-4 py-3.5 text-sm font-medium transition-transform active:scale-95",
        primary ? "border-gold/60 text-gold" : "border-border text-foreground",
      )}
    >
      {children}
      {label}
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
    if (info.offset.y < -THRESHOLD && Math.abs(info.offset.y) > Math.abs(info.offset.x))
      onSwipe(card.kind === "in_stock" ? "like" : "hunt");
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
        alt={pairName(card)}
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
            {card.kind === "in_stock" ? "I'd buy" : "Tell me"}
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
        <div className="flex items-end justify-between gap-3">
          <p className="text-xs text-muted-foreground">{statusLine(card)}</p>
          {card.price != null && <p className="price text-lg font-semibold text-foreground">{usd(card.price)}</p>}
        </div>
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
          : "Add your email to keep your picks. We'll only reach out when something you want comes in, in your size."}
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
          Not now
        </button>
        <p className="text-[11px] text-muted-foreground">
          We use your picks to personalize alerts and recommendations. See our{" "}
          <Link href="/privacy" className="underline">
            privacy policy
          </Link>
          .
        </p>
      </form>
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
        <h2 className="font-display text-2xl uppercase text-foreground">What are you looking for?</h2>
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
        Show me
      </button>
      {!prefsReady(draft) && kinds.length > 0 && (
        <p className="-mt-4 text-center text-xs text-muted-foreground">Pick at least one size for each.</p>
      )}
    </div>
  );
}
