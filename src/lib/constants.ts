/**
 * Brand vocabulary + fixed enums shared by storefront, admin, and the DB.
 * These MUST stay in sync with the Postgres enums in
 * supabase/migrations/0001_init.sql.
 */

export const CATEGORIES = ["sneakers", "apparel", "accessories"] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  sneakers: "Sneakers",
  apparel: "Apparel",
  accessories: "Accessories",
};

export const PRODUCT_STATUSES = ["draft", "live", "archived"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const UNIT_STATUSES = [
  "available",
  "reserved",
  "sold",
  "removed",
] as const;
export type UnitStatus = (typeof UNIT_STATUSES)[number];

export const SALE_CHANNELS = ["online", "in_store"] as const;
export type SaleChannel = (typeof SALE_CHANNELS)[number];

/** Fixed condition grade enum — displayed prominently as a badge system. */
export const CONDITION_GRADES = ["DS", "VNDS", "9/10", "8/10"] as const;
export type ConditionGrade = (typeof CONDITION_GRADES)[number];

/** Grades that describe a *used* item and therefore require notes + real photos. */
export const USED_GRADES: ConditionGrade[] = ["VNDS", "9/10", "8/10"];

export function isUsedGrade(grade: ConditionGrade): boolean {
  return USED_GRADES.includes(grade);
}

export interface ConditionMeta {
  grade: ConditionGrade;
  /** Short label used on badges. */
  label: string;
  /** One-line meaning, shown in tooltips and the condition report. */
  meaning: string;
  /** "gold" = the deadstock treatment; "mono" = clean monochrome used treatment. */
  treatment: "gold" | "mono";
  used: boolean;
}

export const CONDITION_META: Record<ConditionGrade, ConditionMeta> = {
  DS: {
    grade: "DS",
    label: "DS",
    meaning: "Deadstock — brand new, never worn.",
    treatment: "gold",
    used: false,
  },
  VNDS: {
    grade: "VNDS",
    label: "VNDS",
    meaning: "Very Near Deadstock — tried on or worn once, indistinguishable from new.",
    treatment: "mono",
    used: true,
  },
  "9/10": {
    grade: "9/10",
    label: "9/10",
    meaning: "Gently used — minor, documented wear. Flaws pictured.",
    treatment: "mono",
    used: true,
  },
  "8/10": {
    grade: "8/10",
    label: "8/10",
    meaning: "Used — visible, documented wear. Flaws pictured.",
    treatment: "mono",
    used: true,
  },
};

/**
 * Reservation hold window for in-flight Stripe checkouts. Set to 30 (not 15) to
 * match Stripe Checkout's 30-minute minimum session expiry: the DB hold and the
 * payable session expire together, closing the oversell window that a shorter
 * hold would open. See src/app/api/webhooks/stripe/route.ts.
 */
export const RESERVATION_MINUTES = 30;

/** Supabase Storage bucket for all product/unit imagery. */
export const PRODUCT_IMAGES_BUCKET = "product-images";

/** Staff roles + the per-person permission flags (owner implies all). */
export const APP_ROLES = ["owner", "staff", "customer"] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const STAFF_PERMISSIONS = [
  "manage_inventory",
  "mark_sold",
  "view_financials",
  "manage_orders",
  "manage_preorders",
  "manage_deals",
  "manage_email",
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

export const PERMISSION_LABELS: Record<StaffPermission, string> = {
  manage_inventory: "Manage inventory (add/edit/delete products & units)",
  mark_sold: "Mark items sold",
  view_financials: "View cost basis, margin & analytics",
  manage_orders: "View & manage orders",
  manage_preorders: "Manage pre-orders & drops",
  manage_deals: "Manage the deals page",
  manage_email: "Send emails & manage lists",
};

export const BRAND = {
  name: "Shoeboxx Houston",
  shortName: "Shoeboxx",
  city: "Houston, TX",
  instagram: "https://instagram.com/shoeboxxhouston",
  instagramHandle: "@shoeboxxhouston",
  email: "shoeboxxhouston@gmail.com",
} as const;
