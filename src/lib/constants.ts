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

/**
 * Fraud protection at checkout (Payments & Fraud plan). Orders at or above
 * this amount (USD) always go through 3D Secure, which shifts liability for
 * "I didn't make this purchase" disputes to the card issuer.
 */
export const THREE_DS_THRESHOLD_USD = 150;

/** Supabase Storage bucket for all product/unit imagery. */
export const PRODUCT_IMAGES_BUCKET = "product-images";

/** PRIVATE bucket for seller photos on Sell/Trade offers (0012). */
export const INQUIRY_PHOTOS_BUCKET = "inquiry-photos";
/** Max photos per offer — MUST match the inquiries_photos_max constraint. */
export const MAX_INQUIRY_PHOTOS = 6;

/** Staff roles + the per-person permission flags (owner implies all). */
export const APP_ROLES = ["owner", "staff", "customer"] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const STAFF_PERMISSIONS = [
  "view_inventory",
  "manage_inventory",
  "mark_sold",
  "view_financials",
  "manage_orders",
  "manage_preorders",
  "manage_deals",
  "manage_email",
  "manage_inquiries",
  "manage_customers",
  "manage_credit",
  "manage_marketing",
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

/** Short name + one plain sentence for the Team page toggles. */
export const PERMISSION_META: Record<StaffPermission, { label: string; hint: string }> = {
  view_inventory: { label: "See products", hint: "Products list, Scan and RFID look-up." },
  mark_sold: { label: "Sell in store", hint: "Ring up pairs, holds and the daily cash-up." },
  manage_orders: { label: "Orders & pickups", hint: "Pack, ship, hand over pickups, Hunt List." },
  manage_inventory: { label: "Add & edit products", hint: "Add pairs, photos, prices, labels, RFID tags, counts." },
  manage_customers: { label: "Customers", hint: "Profiles, sizes, history, swipes." },
  manage_inquiries: { label: "Inbox", hint: "Sell/trade offers and contact messages." },
  manage_credit: { label: "Store credit & trade-ins", hint: "Issue and spend credit, send trade-in offers." },
  manage_marketing: { label: "Social posts", hint: "Instagram and TikTok posts with tracked links." },
  manage_email: { label: "Email", hint: "Send emails and manage lists." },
  manage_deals: { label: "Deals", hint: "The deals page." },
  manage_preorders: { label: "Drops & pre-orders", hint: "Upcoming drops and pre-order requests." },
  view_financials: { label: "Money", hint: "Cost, margin, sales totals and analytics." },
};

/** How the Team page groups the toggles. */
export const PERMISSION_GROUPS: { title: string; perms: StaffPermission[] }[] = [
  { title: "Selling", perms: ["view_inventory", "mark_sold", "manage_orders"] },
  { title: "Stock", perms: ["manage_inventory"] },
  { title: "Customers", perms: ["manage_customers", "manage_inquiries", "manage_credit"] },
  { title: "Marketing", perms: ["manage_marketing", "manage_email", "manage_deals", "manage_preorders"] },
  { title: "Money", perms: ["view_financials"] },
];

/** One-tap starting points on the Team page (the owner can fine-tune after). */
export const ROLE_PRESETS: { id: string; label: string; hint: string; perms: StaffPermission[] }[] = [
  {
    id: "floor",
    label: "Sales floor",
    hint: "Look up, sell, hand over pickups.",
    perms: ["view_inventory", "mark_sold", "manage_orders"],
  },
  {
    id: "stock",
    label: "Stock & shipping",
    hint: "Add pairs, labels, counts, pack orders.",
    perms: ["view_inventory", "manage_inventory", "manage_orders"],
  },
  {
    id: "social",
    label: "Social media",
    hint: "Make and track Instagram/TikTok posts.",
    perms: ["view_inventory", "manage_marketing"],
  },
  {
    id: "manager",
    label: "Manager",
    hint: "Everything except money.",
    perms: STAFF_PERMISSIONS.filter((p) => p !== "view_financials"),
  },
];

/** MUST match customer_events_type_check (0016). */
export const CUSTOMER_EVENT_TYPES = [
  "product_view",
  "size_select",
  "search",
  "search_no_results",
  "hunt_join",
  "swipe",
  "checkout_start",
  "purchase",
  "signup",
  "profile_update",
] as const;
export type CustomerEventType = (typeof CUSTOMER_EVENT_TYPES)[number];

/** Events the browser may report itself (the rest are logged server-side). */
export const CLIENT_EVENT_TYPES = [
  "product_view",
  "size_select",
  "search",
  "search_no_results",
] as const satisfies readonly CustomerEventType[];
export type ClientEventType = (typeof CLIENT_EVENT_TYPES)[number];

/** MUST match customers_source_check (0016). */
export const CUSTOMER_SOURCES = [
  "signup",
  "checkout",
  "hunt_list",
  "swipe",
  "in_store",
  "staff",
  "backfill",
] as const;
export type CustomerSource = (typeof CUSTOMER_SOURCES)[number];

/**
 * Business promises shown on /terms and /privacy. ⚠️ OWNER TO CONFIRM each
 * value before launch — these are commitments to customers, not code details.
 * Bump lastUpdated whenever either page's wording changes.
 */
export const LEGAL = {
  lastUpdated: "December 14, 2026",
  /** Business days to ship a paid online order (FTC Mail Order Rule). */
  shipWithinBusinessDays: 3,
  /** Days a pre-order is held for pickup after we announce it's ready. */
  preorderPickupHoldDays: 14,
  /** Days after delivery to report a wrong item / damage / loss. */
  reportProblemDays: 3,
  /**
   * Days after delivery to raise an authenticity concern (refund if a
   * reputable third-party authenticator confirms it isn't authentic).
   * Set to null to remove the authenticity guarantee from the Terms.
   */
  authenticityGuaranteeDays: 7 as number | null,
  governingState: "Texas",
  governingCounty: "Harris County",
} as const;

/** MUST match the CHECK constraint on orders.fulfillment_status (0008, 0015, 0022). */
export const FULFILLMENT_STATUSES = [
  "unfulfilled",
  "packed",
  "shipped",
  "delivered",
  "ready_for_pickup",
  "picked_up",
] as const;
export type FulfillmentStatus = (typeof FULFILLMENT_STATUSES)[number];

export const FULFILLMENT_LABELS: Record<FulfillmentStatus, string> = {
  unfulfilled: "New",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  ready_for_pickup: "Ready for pickup",
  picked_up: "Picked up",
};

/**
 * How an order reaches the buyer. MUST match orders.fulfillment_method
 * (0015, 0021). in_store = paid at the counter by scanning a QR (handed over
 * on payment).
 */
export const FULFILLMENT_METHODS = ["ship", "pickup", "in_store"] as const;
export type FulfillmentMethod = (typeof FULFILLMENT_METHODS)[number];

/**
 * DEFAULTS ONLY. The live values are the owner's Shop settings
 * (/admin/settings, table shop_settings — 0020), read with getShopSettings()
 * on the server or useShop() in client components. These are used only until
 * that row exists. Don't read STORE/BRAND directly in new code.
 */
export const STORE = {
  name: "Shoeboxx Houston",
  street1: "" as string, // e.g. "1234 Main St" — REQUIRED before launch
  street2: "" as string,
  city: "Houston",
  state: "TX",
  zip: "" as string, // REQUIRED before launch
  country: "US",
  phone: "" as string,
  hours: "" as string, // e.g. "Mon–Sat 11am–7pm, Sun 12–5pm"
  /** Shown at checkout and in emails, e.g. "Ready within 2 hours during store hours". */
  pickupPromise: "Usually ready same day",
  /** Days a paid pickup order is held before staff follow up. */
  pickupHoldDays: 14,
} as const;

/** True once the store's street address is filled in (pickup copy + rates need it). */
export function storeAddressKnown(): boolean {
  return !!STORE.street1 && !!STORE.zip;
}

/** One-line store address for pickup copy, or null until it's filled in. */
export function storeAddressLine(): string | null {
  if (!storeAddressKnown()) return null;
  return [STORE.street1, STORE.street2, `${STORE.city}, ${STORE.state} ${STORE.zip}`]
    .filter(Boolean)
    .join(", ");
}

/**
 * Package used to quote shipping, by category (box + packing). Rates come from
 * the carrier by weight, size, distance and speed. Tune these to the real
 * boxes the shop ships in.
 */
export const SHIP_PACKAGES: Record<Category, { lengthIn: number; widthIn: number; heightIn: number; weightLb: number }> = {
  sneakers: { lengthIn: 16, widthIn: 12, heightIn: 7, weightLb: 4.5 },
  apparel: { lengthIn: 14, widthIn: 11, heightIn: 4, weightLb: 2 },
  accessories: { lengthIn: 10, widthIn: 8, heightIn: 4, weightLb: 1 },
};

export const INQUIRY_TYPE_LABELS = {
  sell: "Sell offer",
  trade: "Trade offer",
  contact: "Message",
} as const;

export const BRAND = {
  name: "Shoeboxx Houston",
  shortName: "Shoeboxx",
  city: "Houston, TX",
  instagram: "https://instagram.com/shoeboxxhouston",
  instagramHandle: "@shoeboxxhouston",
  email: "shoeboxxhouston@gmail.com",
} as const;

/**
 * Hunt List (0018). A matching new listing is visible ONLY through private
 * links for this long, then goes public. Entries quietly close after
 * HUNT_EXPIRY_DAYS with no reminder email (0042); the shopper can stop one
 * any time, and re-adding the pair starts it fresh.
 */
export const HUNT_EARLY_ACCESS_MINUTES = 30;
export const HUNT_EXPIRY_DAYS = 365;

/** MUST match waitlist_condition_pref_check (0018). */
export const HUNT_CONDITION_PREFS = ["any", "new", "used"] as const;
export type HuntConditionPref = (typeof HUNT_CONDITION_PREFS)[number];
export const HUNT_CONDITION_LABELS: Record<HuntConditionPref, string> = {
  any: "New or used",
  new: "New (DS) only",
  used: "Used is fine",
};

/** MUST match waitlist_source_check (0018). */
export const HUNT_SOURCES = ["product_page", "sold_page", "search", "swipe", "account", "manual", "legacy"] as const;
export type HuntSource = (typeof HUNT_SOURCES)[number];

// ---------------------------------------------------------------------------
// Store credit (0030)
// ---------------------------------------------------------------------------

/** MUST match credit_ledger_reason_check (0030). */
export const CREDIT_REASONS = ["trade_in", "promo", "adjustment", "redemption"] as const;
export type CreditReason = (typeof CREDIT_REASONS)[number];
export const CREDIT_REASON_LABELS: Record<CreditReason, string> = {
  trade_in: "Trade-in",
  promo: "Promo",
  adjustment: "Adjustment",
  redemption: "Spent",
};

/** MUST match credit_ledger_status_check (0030). */
export const CREDIT_STATUSES = ["pending", "posted", "void"] as const;
export type CreditStatus = (typeof CREDIT_STATUSES)[number];

/** MUST match orders_payment_method_check (0030). */
export const PAYMENT_METHODS = ["card", "card_and_credit", "store_credit"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/**
 * Sales tax charged on a pickup order paid entirely with store credit (no
 * Stripe, so no Stripe Tax). Houston combined rate. ⚠️ OWNER TO CONFIRM with
 * the store's accountant; card orders use Stripe Tax instead.
 */
export const PICKUP_SALES_TAX_RATE = 0.0825;

// ---------------------------------------------------------------------------
// Trade-ins (0031)
// ---------------------------------------------------------------------------

/** MUST match trade_ins_status_check (0031). */
export const TRADE_IN_STATUSES = ["draft", "offered", "accepted", "declined", "expired", "completed", "canceled"] as const;
export type TradeInStatus = (typeof TRADE_IN_STATUSES)[number];
export const TRADE_IN_STATUS_LABELS: Record<TradeInStatus, string> = {
  draft: "Needs an offer",
  offered: "Offer sent",
  accepted: "Accepted · awaiting drop-off",
  declined: "Declined",
  expired: "Offer expired",
  completed: "Done",
  canceled: "Canceled",
};

/**
 * Store credit offers are this much higher than cash (0.2 = +20%), so the
 * money stays in the store. ⚠️ OWNER TO CONFIRM.
 */
export const TRADE_IN_CREDIT_BONUS = 0.2;
/** Days an emailed trade-in offer stays open. */
export const TRADE_IN_OFFER_DAYS = 7;
