/**
 * The storefront home page, as the shop sets it up at /admin/home-page.
 * Stored as JSON in storefront_home.layout (0062). Pure: types, the Zod
 * schema and defaults, safe on client and server. Anything missing or invalid
 * falls back to the defaults, so a half-saved or older layout never breaks
 * the home page.
 */
import { z } from "zod";

/** Built-in sections, in their default order. */
export const BUILT_IN_SECTIONS = [
  "just_in",
  "your_size",
  "categories",
  "quick_finds",
  "staff_picks",
  "sell",
  "newsletter",
] as const;
export type BuiltInSection = (typeof BUILT_IN_SECTIONS)[number];

export const SECTION_INFO: Record<BuiltInSection, { label: string; hint: string }> = {
  just_in: { label: "Just in", hint: "The newest pairs, newest first." },
  your_size: { label: "New in your size", hint: "Only for shoppers who saved a size. Hidden for everyone else." },
  categories: { label: "Shop by category", hint: "Sneakers, apparel and accessories tiles." },
  quick_finds: { label: "Find your pair", hint: "Shortcut chips: high tops, brand new, under $150…" },
  staff_picks: { label: "Staff picks", hint: "Pairs you star on the Products page or here." },
  sell: { label: "We buy anything", hint: "The sell or trade banner." },
  newsletter: { label: "Hear about new arrivals", hint: "Email sign-up at the bottom." },
};

/**
 * How personal the home page may get. Prices and what's for sale are the
 * same for everyone either way; this only adds a row. Shoppers can still
 * switch it off for themselves in their account.
 */
export const PERSONALIZE_MODES = ["off", "sizes", "picks"] as const;
export type PersonalizeMode = (typeof PERSONALIZE_MODES)[number];

export const PERSONALIZE_INFO: Record<PersonalizeMode, { label: string; hint: string }> = {
  off: { label: "Same for everyone", hint: "No personal rows. Every shopper sees exactly what you set." },
  sizes: {
    label: "Their size only",
    hint: "Shoppers who saved a size get a “New in your size” row. Nothing else changes.",
  },
  picks: {
    label: "Their size + picks for them",
    hint: "Also a “Picked for you” row from what they've liked and browsed. Feels more personal; some shoppers find that a bit much.",
  },
};

export const HERO_MODES = ["auto", "product", "logo"] as const;
export type HeroMode = (typeof HERO_MODES)[number];

const MAX_ROWS = 6;
export const MAX_ROW_PRODUCTS = 12;

/** A path on this site ("/shop?brand=Nike"), never an outside link. */
const sitePath = z
  .string()
  .trim()
  .max(300)
  .regex(/^\/(?!\/)[A-Za-z0-9/_?=&%.,+-]*$/, "Use a page on this site, like /shop or /shop?brand=Nike");

/** "?brand=Nike&height=high" (what the shop page puts in its address). */
const shopQuery = z
  .string()
  .trim()
  .max(300)
  .regex(/^(\?[A-Za-z0-9_=&%.,+-]*)?$/, "Use filters from the shop page's address, like ?brand=Nike");

const button = z.object({
  label: z.string().trim().max(30),
  href: sitePath,
});

export const homeRowSchema = z.object({
  id: z.string().regex(/^row_[a-z0-9]{4,12}$/),
  title: z.string().trim().min(1, "Give the row a title.").max(40),
  /** picked = these exact pairs, in this order; filter = whatever matches a shop filter. */
  source: z.enum(["picked", "filter"]),
  productIds: z.array(z.string().uuid()).max(MAX_ROW_PRODUCTS).default([]),
  filter: shopQuery.default(""),
});
export type HomeRow = z.infer<typeof homeRowSchema>;

export const homeLayoutSchema = z.object({
  version: z.literal(1).default(1),
  hero: z
    .object({
      mode: z.enum(HERO_MODES).default("auto"),
      productId: z.string().uuid().nullable().default(null),
      eyebrow: z.string().trim().max(40).default(""),
      headline: z.string().trim().max(40).default(""),
      subhead: z.string().trim().max(160).default(""),
      primary: button.default({ label: "Shop new", href: "/shop?sort=newest" }),
      secondary: button.default({ label: "Sneakers", href: "/shop?category=sneakers" }),
    })
    .default({
      mode: "auto",
      productId: null,
      eyebrow: "",
      headline: "",
      subhead: "",
      primary: { label: "Shop new", href: "/shop?sort=newest" },
      secondary: { label: "Sneakers", href: "/shop?category=sneakers" },
    }),
  /** Section order and on/off. Ids are built-ins or a row's id. */
  sections: z
    .array(z.object({ id: z.string().max(20), on: z.boolean() }))
    .max(BUILT_IN_SECTIONS.length + MAX_ROWS)
    .default([]),
  rows: z.array(homeRowSchema).max(MAX_ROWS).default([]),
  personalize: z.enum(PERSONALIZE_MODES).default("sizes"),
});
export type HomeLayout = z.infer<typeof homeLayoutSchema>;

export const HERO_DEFAULT_COPY = {
  headline: "One pair at a time",
  subhead: "New and pre-owned sneakers and designer pieces. Every pair checked, graded and photographed.",
};


/**
 * Make any stored value a complete, consistent layout: defaults for anything
 * missing, every built-in section present exactly once (new ones appear on,
 * in their default spot), every row listed, and nothing listed that doesn't
 * exist.
 */
export function normalizeHomeLayout(raw: unknown): HomeLayout {
  const parsed = homeLayoutSchema.safeParse(raw ?? {});
  const base = parsed.success ? parsed.data : homeLayoutSchema.parse({});

  const rowIds = new Set(base.rows.map((r) => r.id));
  const known = new Set<string>([...BUILT_IN_SECTIONS, ...rowIds]);
  const seen = new Set<string>();
  const sections: HomeLayout["sections"] = [];
  for (const s of base.sections) {
    if (!known.has(s.id) || seen.has(s.id)) continue;
    seen.add(s.id);
    sections.push(s);
  }
  // Missing built-ins go back where they'd be by default.
  BUILT_IN_SECTIONS.forEach((id, i) => {
    if (seen.has(id)) return;
    const before = BUILT_IN_SECTIONS.slice(i + 1).find((b) => seen.has(b));
    const at = before ? sections.findIndex((s) => s.id === before) : sections.length;
    sections.splice(at, 0, { id, on: true });
    seen.add(id);
  });
  for (const r of base.rows) if (!seen.has(r.id)) sections.push({ id: r.id, on: true });

  const hero = { ...base.hero };
  if (hero.mode === "product" && !hero.productId) hero.mode = "auto";

  return { ...base, hero, sections };
}

/** Everything on, built-in order: what a shop gets before it changes anything. */
export const DEFAULT_HOME_LAYOUT: HomeLayout = normalizeHomeLayout({});

export function isBuiltIn(id: string): id is BuiltInSection {
  return (BUILT_IN_SECTIONS as readonly string[]).includes(id);
}

export function newRowId(): string {
  return `row_${Math.random().toString(36).slice(2, 10).padEnd(8, "0")}`;
}
