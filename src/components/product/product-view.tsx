"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import { createCheckoutAction } from "@/lib/actions/checkout";
import { getMyCreditAction } from "@/lib/actions/credit";
import { formatUsd } from "@/components/product/price";
import { ShieldCheck, Box, Camera, Expand } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProductImage } from "@/components/product/product-image";
import { PhotoViewer } from "@/components/product/photo-viewer";
import { resolveImageUrl } from "@/lib/images";
import { ConditionBadge } from "@/components/product/condition-badge";
import { Price, RetailCompare } from "@/components/product/price";
import { ScarcityTag } from "@/components/product/scarcity-tag";
import {
  type ProductWithUnits,
  unitOptions,
  isOneOfOne,
  retailDelta,
  productTitle,
  type UnitOption,
} from "@/lib/domain/product";
import { CONDITION_META } from "@/lib/constants";
import { useShop } from "@/components/shop-provider";
import { DeliveryPicker, type Delivery } from "@/components/product/delivery-picker";
import { track } from "@/lib/track";
import { SizeRunHunt } from "@/components/hunt/size-run-hunt";
import { HoldButton } from "@/components/product/hold-button";

export function ProductView({
  product,
  huntToken,
}: {
  product: ProductWithUnits;
  /** Private Hunt List early-access link token (unlocks a members-only pair). */
  huntToken?: string;
}) {
  const options = useMemo(() => unitOptions(product), [product]);
  const [selectedId, setSelectedId] = useState<string>(options[0]?.unitId ?? "");
  const selected = options.find((o) => o.unitId === selectedId) ?? options[0];

  const selectedUnit = product.units.find((u) => u.id === selected?.unitId);
  const galleryImages =
    selectedUnit?.unit_photos?.length
      ? selectedUnit.unit_photos
      : product.hero_images;

  const rd = retailDelta(product);
  const meta = selected ? CONDITION_META[selected.grade] : null;
  const router = useRouter();
  const shop = useShop();
  const [isPending, startTransition] = useTransition();

  const [delivery, setDelivery] = useState<Delivery>({ method: "pickup" });

  // Store credit: looked up after load so the page stays cached for everyone.
  const [creditCents, setCreditCents] = useState(0);
  const [useCredit, setUseCredit] = useState(true);
  useEffect(() => {
    let live = true;
    getMyCreditAction()
      .then((r) => live && setCreditCents(r.spendableCents))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const handleBuy = () => {
    if (!selected) return;
    if (delivery.method === "ship" && (!delivery.to || !delivery.quote)) {
      document.getElementById("delivery")?.scrollIntoView({ behavior: "smooth", block: "start" });
      toast.message("Enter your address to see shipping options — or choose pickup.");
      return;
    }
    startTransition(async () => {
      const res = await createCheckoutAction({
        unitId: selected.unitId,
        huntToken,
        useCredit: creditCents > 0 && useCredit,
        fulfillment:
          delivery.method === "ship"
            ? { method: "ship", to: delivery.to!, token: delivery.quote!.token }
            : { method: "pickup" },
      });
      if (res.ok) {
        window.location.href = res.url; // redirect to Stripe hosted checkout
      } else {
        toast.error(res.error);
        if (res.soldOut) router.refresh(); // pull fresh availability
        if (res.requote) setDelivery({ method: "ship", to: null, quote: null });
      }
    });
  };

  return (
    <>
    <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
      <Gallery
        // Remount when the selected pair changes so its own photos show from
        // the first frame (the cover is only the fallback when a unit has none).
        key={selectedUnit?.unit_photos?.length ? selected?.unitId : "cover"}
        images={galleryImages}
        brand={product.brand}
        label={product.model}
        alt={productTitle(product)}
        isActualPair={!!selectedUnit?.unit_photos?.length}
      />

      <div className="lg:py-2">
        {isOneOfOne(product) && <ScarcityTag className="mb-4" />}

        <p className="font-display text-sm uppercase tracking-[0.2em] text-muted-foreground">
          {product.brand}
        </p>
        <h1 className="mt-1 font-display text-3xl uppercase leading-tight text-foreground sm:text-4xl">
          {product.model}
        </h1>
        {product.colorway && (
          <p className="mt-1 text-lg text-muted-foreground">
            &ldquo;{product.colorway}&rdquo;
          </p>
        )}

        {rd && (
          <div className="mt-4">
            <RetailCompare {...rd} />
          </div>
        )}

        {/* Selected price */}
        {selected && (
          <div className="mt-5">
            <Price amount={selected.price} metallic size="xl" />
          </div>
        )}

        {/* Size / condition selector */}
        <div className="mt-7">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="font-display text-sm uppercase tracking-widest text-foreground">
              Select — Size &amp; Condition
            </h2>
            <span className="text-xs text-muted-foreground">
              {options.length} available
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {options.map((opt) => (
              <OptionButton
                key={opt.unitId}
                option={opt}
                selected={opt.unitId === selectedId}
                onSelect={() => {
                  setSelectedId(opt.unitId);
                  track({ type: "size_select", productId: product.id, unitId: opt.unitId, size: opt.size, brand: product.brand });
                  // Rates depend on the pair (signature over the threshold).
                  setDelivery((d) => (d.method === "ship" ? { method: "ship", to: null, quote: null } : d));
                }}
              />
            ))}
          </div>
        </div>

        {!huntToken && (
          <SizeRunHunt
            productId={product.id}
            category={product.category}
            inStockSizes={options.map((o) => o.size)}
          />
        )}

        {/* Pickup or ship — re-mounted per pair (price decides signature) */}
        {selected && (
          <DeliveryPicker
            key={selected.unitId}
            unitId={selected.unitId}
            price={selected.price}
            value={delivery}
            onChange={setDelivery}
            huntToken={huntToken}
          />
        )}

        {/* Store credit */}
        {selected && creditCents > 0 && (
          <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-lg border border-gold/50 bg-gold/5 px-4 py-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-[var(--color-gold,#d4af37)]"
              checked={useCredit}
              onChange={(e) => setUseCredit(e.target.checked)}
            />
            <span>
              <span className="font-medium text-foreground">
                Use my store credit ({formatUsd(creditCents / 100)})
              </span>
              <span className="mt-0.5 block text-muted-foreground">
                {creditCents / 100 >= selected.price * (1 + shop.salesTaxRate) && delivery.method === "pickup"
                  ? "Covers this pair — no card needed for pickup."
                  : `Takes ${formatUsd(Math.min(creditCents / 100, selected.price))} off at checkout.`}
              </span>
            </span>
          </label>
        )}

        {/* Buy */}
        <div className="mt-7">
          <BuyButton selected={selected} onBuy={handleBuy} pending={isPending} />
          {selected && !huntToken && <HoldButton key={selected.unitId} unitId={selected.unitId} price={selected.price} />}
          <TrustRow />
          <p className="mt-3 text-center text-xs font-medium uppercase tracking-wide text-muted-foreground">
            All sales final · No refunds or returns
          </p>
        </div>

        {/* Condition report for used units */}
        {selected && meta?.used && (
          <ConditionReport
            grade={selected.grade}
            notes={selected.notes}
            hasPhotos={selected.hasPhotos}
          />
        )}

        {/* Details */}
        {product.description && (
          <div className="mt-8 border-t border-border/60 pt-6">
            <h2 className="font-display text-sm uppercase tracking-widest text-foreground">
              Details
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              {product.description}
            </p>
            {product.style_code && (
              <p className="mt-3 text-xs text-muted-foreground">
                Style: <span className="tabular-nums">{product.style_code}</span>
              </p>
            )}
          </div>
        )}
      </div>
    </div>

    {/* Sticky mobile buy bar */}
    {selected && (
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/95 px-4 py-3 backdrop-blur-md lg:hidden">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs text-muted-foreground">
              {product.model} · {selected.size}
            </p>
            <Price amount={selected.price} metallic size="md" />
          </div>
          <button
            type="button"
            onClick={handleBuy}
            disabled={isPending}
            className="shrink-0 rounded-lg bg-metallic px-6 py-3 font-display text-sm uppercase tracking-widest text-black disabled:opacity-60"
          >
            {isPending ? "…" : "Buy Now"}
          </button>
        </div>
      </div>
    )}
    </>
  );
}

function Gallery({
  images,
  brand,
  label,
  alt,
  isActualPair = false,
}: {
  images: string[];
  brand: string;
  label: string;
  alt: string;
  isActualPair?: boolean;
}) {
  const reduce = useReducedMotion();
  const [idx, setIdx] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const current = images[idx];
  const hasPhotos = images.some((p) => !!resolveImageUrl(p));

  return (
    <div>
      <div className="relative overflow-hidden rounded-xl border border-border/60">
        {isActualPair && (
          <span className="absolute left-3 top-3 z-10 rounded-full bg-black/70 px-2.5 py-1 font-display text-[10px] uppercase tracking-widest text-gold backdrop-blur-sm">
            Photos of this pair
          </span>
        )}
        <AnimatePresence mode="wait">
          <motion.div
            key={idx}
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduce ? undefined : { opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            {hasPhotos ? (
              <button
                type="button"
                onClick={() => setViewerOpen(true)}
                className="block w-full cursor-zoom-in"
                aria-label="Open photos full screen"
              >
                <ProductImage
                  path={current}
                  alt={alt}
                  brand={brand}
                  label={label}
                  priority
                  sizes="(max-width: 1024px) 100vw, 50vw"
                />
              </button>
            ) : (
              <ProductImage
                path={current}
                alt={alt}
                brand={brand}
                label={label}
                priority
                sizes="(max-width: 1024px) 100vw, 50vw"
              />
            )}
          </motion.div>
        </AnimatePresence>
        {hasPhotos && (
          <span className="pointer-events-none absolute right-3 bottom-3 z-10 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-[11px] text-white/90 backdrop-blur-sm">
            <Expand className="size-3" aria-hidden />
            Tap to zoom
          </span>
        )}
      </div>
      {hasPhotos && (
        <PhotoViewer
          images={images}
          index={idx}
          onIndexChange={setIdx}
          open={viewerOpen}
          onOpenChange={setViewerOpen}
          alt={alt}
        />
      )}

      {images.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {images.map((img, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setIdx(i)}
              className={cn(
                "relative size-16 shrink-0 overflow-hidden rounded-md border transition-colors",
                i === idx ? "border-gold" : "border-border/60 hover:border-border",
              )}
              aria-label={`View image ${i + 1}`}
            >
              <ProductImage
                path={img}
                alt={`${alt} ${i + 1}`}
                brand={brand}
                label={label}
                sizes="64px"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function OptionButton({
  option,
  selected,
  onSelect,
}: {
  option: UnitOption;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-colors",
        selected
          ? "border-gold bg-gold/5"
          : "border-border hover:border-gold/40",
      )}
    >
      <div className="flex w-full items-center justify-between">
        <span className="font-display text-sm uppercase tracking-wide text-foreground">
          {option.size}
        </span>
        <ConditionBadge grade={option.grade} size="sm" />
      </div>
      <span className="price text-sm font-semibold tabular-nums text-foreground">
        ${option.price.toLocaleString()}
      </span>
    </button>
  );
}

function ConditionReport({
  grade,
  notes,
  hasPhotos,
}: {
  grade: UnitOption["grade"];
  notes: string | null;
  hasPhotos: boolean;
}) {
  const meta = CONDITION_META[grade];
  return (
    <div className="mt-8 rounded-xl border border-border/60 bg-card/40 p-5">
      <div className="flex items-center gap-2">
        <ShieldCheck className="size-4 text-gold" />
        <h2 className="font-display text-sm uppercase tracking-widest text-foreground">
          Condition Report
        </h2>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <ConditionBadge grade={grade} />
        <span className="text-sm text-muted-foreground">{meta.meaning}</span>
      </div>
      {notes && (
        <p className="mt-3 text-sm leading-relaxed text-foreground/90">{notes}</p>
      )}
      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Camera className="size-3.5" />
        {hasPhotos
          ? "Photos above are of the actual pair."
          : "Photos of the actual pair are added before this listing goes live."}
      </p>
    </div>
  );
}

function TrustRow() {
  const items = [
    { icon: ShieldCheck, label: "Inspected & graded" },
    { icon: Box, label: "Original box included" },
    { icon: Camera, label: "Real photos" },
  ];
  return (
    <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
      {items.map(({ icon: Icon, label }) => (
        <li key={label} className="flex items-center gap-1.5">
          <Icon className="size-3.5 text-gold/80" />
          {label}
        </li>
      ))}
    </ul>
  );
}

function BuyButton({
  selected,
  onBuy,
  pending,
}: {
  selected?: UnitOption;
  onBuy: () => void;
  pending: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onBuy}
      disabled={!selected || pending}
      className="w-full rounded-lg bg-metallic px-6 py-4 font-display text-base uppercase tracking-widest text-black transition-opacity hover:opacity-90 disabled:opacity-50"
    >
      {pending
        ? "Taking you to checkout…"
        : selected
          ? `Buy Now — ${selected.size} · $${selected.price.toLocaleString()}`
          : "Select a size"}
    </button>
  );
}
