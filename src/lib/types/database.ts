/**
 * Database types for the Shoeboxx schema.
 *
 * Hand-authored to match supabase/migrations/0001_init.sql and kept in the
 * same shape the Supabase codegen emits, so it can be regenerated with:
 *   npx supabase gen types typescript --project-id <ref> > src/lib/types/database.ts
 */

export type Json = string | number | boolean | null | { [k: string]: Json } | Json[];

import type { CommerceFunctions, CommerceTables, CommerceViews } from "./database-commerce";

export type AppRole = "owner" | "staff" | "customer";
export type InquiryType = "sell" | "trade" | "contact";
export type Category = "sneakers" | "apparel" | "accessories";
export type ProductStatus = "draft" | "live" | "archived";
export type UnitStatus = "available" | "reserved" | "sold" | "removed";
export type SaleChannel = "online" | "in_store";
export type ConditionGrade = "DS" | "VNDS" | "9/10" | "8/10";
/** text + CHECK constraint in 0008/0015 (not a Postgres enum). */
export type FulfillmentStatus =
  | "unfulfilled"
  | "packed"
  | "shipped"
  | "delivered"
  | "ready_for_pickup"
  | "picked_up";
/** text + CHECK constraint in 0015. */
export type FulfillmentMethod = "ship" | "pickup" | "in_store";

type ProductsRow = {
  id: string;
  created_at: string;
  updated_at: string;
  brand: string;
  model: string;
  colorway: string | null;
  category: Category;
  style_code: string | null;
  retail_price: number | null;
  description: string | null;
  tags: string[];
  slug: string;
  hero_images: string[];
  status: ProductStatus;
  featured: boolean;
  /** What we'd list it at if it came back (swipe cards; 0019). */
  comeback_price_new: number | null;
  comeback_price_used: number | null;
  /** Taste attributes (0050). Inferred at read time unless taste_source = 'staff'. */
  silhouette: string | null;
  cut: "low" | "mid" | "high" | null;
  colors: string[];
  materials: string[];
  collaborator: string | null;
  story_tags: string[];
  style_tags: string[];
  release_year: number | null;
  taste_source: "staff" | null;
}

type UnitsRow = {
  id: string;
  created_at: string;
  updated_at: string;
  product_id: string;
  size: string;
  condition_grade: ConditionGrade;
  condition_notes: string | null;
  unit_photos: string[];
  asking_price: number;
  cost_basis: number | null;
  acquired_at: string;
  status: UnitStatus;
  reserved_until: string | null;
  sale_channel: SaleChannel | null;
  sold_price: number | null;
  sold_price_estimated: boolean;
  sold_at: string | null;
  order_id: string | null;
  /** Token of the current checkout hold (0013); null when not reserved. */
  hold_id: string | null;
  /** Who bought it, online or in store (0016). */
  buyer_id: string | null;
  /** Hunt List early-access window end (0018); hidden from the public until then. */
  early_access_until: string | null;
  /** Owner-entered resale market comp (0032). */
  market_comp: number | null;
  /** Short code printed under the unit's QR label (0021). */
  label_code: string;
  /** Shelf / bin (0021). */
  location: string | null;
}

type OrdersRow = {
  id: string;
  created_at: string;
  stripe_session_id: string | null;
  stripe_payment_intent: string | null;
  unit_id: string | null;
  customer_email: string | null;
  amount: number | null;
  currency: string;
  payment_status: string | null;
  shipping: Json | null;
  customer_id: string | null;
  fulfillment_status: FulfillmentStatus;
  carrier: string | null;
  tracking_number: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  // Dispute evidence (0014) — written only by the Stripe webhook.
  billing_address: Json | null;
  client_ip: string | null;
  user_agent: string | null;
  terms_accepted_at: string | null;
  three_d_secure: Json | null;
  card: Json | null;
  item_snapshot: Json | null;
  subtotal: number | null;
  tax_amount: number | null;
  shipping_amount: number | null;
  dispute_id: string | null;
  dispute_status: string | null;
  dispute_reason: string | null;
  dispute_amount: number | null;
  dispute_due_by: string | null;
  dispute_opened_at: string | null;
  // Pickup + shipping (0015).
  fulfillment_method: FulfillmentMethod;
  shipping_service: Json | null;
  address_changed: boolean;
  ready_at: string | null;
  picked_up_at: string | null;
  pickup_checked_by: string | null;
  pickup_id_name: string | null;
  pickup_id_matches: boolean | null;
  pickup_note: string | null;
  // Store credit (0030).
  credit_applied: number;
  payment_method: "card" | "card_and_credit" | "store_credit";
  /** Story post whose short link brought the buyer (0033). */
  story_post_id: string | null;
  // Order queue + labels (0022).
  packed_at: string | null;
  pickup_token: string | null;
  label_url: string | null;
  label_cost: number | null;
  label_carrier: string | null;
  label_service: string | null;
  label_signature: boolean | null;
  shippo_transaction_id: string | null;
  label_purchased_at: string | null;
  label_purchased_by: string | null;
}

/** Single row (id = 1): the shop's settings (0020). */
export type ShopSettingsRow = {
  id: number;
  updated_at: string;
  updated_by: string | null;
  name: string;
  short_name: string;
  tagline: string | null;
  city_label: string;
  email: string | null;
  phone: string | null;
  instagram_url: string | null;
  instagram_handle: string | null;
  logo_url: string | null;
  street1: string;
  street2: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  hours: string;
  timezone: string;
  pickup_promise: string;
  pickup_hold_days: number;
  sales_tax_rate: number;
  holds_enabled: boolean;
  hold_deposit_usd: number;
  hold_hours: number;
  /** 0042: automatic personal emails on/off (default off). */
  auto_emails_enabled: boolean;
  /** 0042: min days between automatic emails to one person (7-90). */
  email_gap_days: number;
  /** Admin menu pages the owner switched off for everyone (0061). */
  admin_hidden_pages: string[] | null;
};

/** Home page layout the shop edits at /admin/home-page (0062). See src/lib/home-layout.ts. */
export type StorefrontHomeRow = {
  id: number;
  updated_at: string;
  updated_by: string | null;
  layout: Record<string, unknown>;
};

/** UPC/EAN/GTIN-14 -> product (+ size) (0021). */
export type ProductGtinRow = {
  gtin: string;
  product_id: string;
  size: string | null;
  created_at: string;
  created_by: string | null;
};

export type InStoreMethod = "qr_checkout" | "tap" | "cash";

/** Every in-store sale (0021). Staff with mark_sold / view_financials. */
export type InStoreSaleRow = {
  id: string;
  created_at: string;
  business_date: string;
  unit_id: string | null;
  product_id: string | null;
  method: InStoreMethod;
  price: number;
  price_estimated: boolean;
  tax_amount: number;
  deposit_applied: number;
  total: number;
  stripe_payment_intent: string | null;
  reference: string | null;
  order_id: string | null;
  customer_id: string | null;
  receipt_phone: string | null;
  receipt_email: string | null;
  receipt_sent_at: string | null;
  staff_id: string | null;
  hold_id: string | null;
  voided_at: string | null;
  voided_by: string | null;
  void_reason: string | null;
};

/** The daily register check (0021). */
export type RegisterCloseoutRow = {
  business_date: string;
  created_at: string;
  updated_at: string;
  opening_float: number;
  cash_sales: number;
  expected_cash: number;
  counted_cash: number | null;
  card_sales: number;
  stripe_charges_total: number | null;
  unmatched: Json | null;
  notes: string | null;
  closed_by: string | null;
  closed_at: string | null;
};

/** A staff device subscribed to Web Push order alerts (0022). */
export type PushSubscriptionRow = {
  id: string;
  created_at: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  last_used_at: string | null;
};

export type UnitHoldStatus = "active" | "completed" | "expired" | "canceled" | "refunded";

/** A paid hold: deposit paid to hold a pair for pickup (0022). */
export type UnitHoldRow = {
  id: string;
  created_at: string;
  unit_id: string | null;
  product_id: string | null;
  customer_id: string | null;
  customer_email: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  deposit: number;
  price_at_hold: number;
  stripe_session_id: string | null;
  stripe_payment_intent: string | null;
  hold_id: string | null;
  pickup_at: string | null;
  expires_at: string;
  status: UnitHoldStatus;
  completed_at: string | null;
  sale_id: string | null;
  staff_note: string | null;
};

export type ReleaseStatus = "upcoming" | "open" | "closed";

type ReleaseRow = {
  id: string;
  created_at: string;
  updated_at: string;
  brand: string;
  model: string;
  colorway: string | null;
  description: string | null;
  image_url: string | null;
  release_date: string | null;
  price: number;
  sizes: string[];
  status: ReleaseStatus;
  slug: string;
};

type PreorderRow = {
  id: string;
  created_at: string;
  release_id: string | null;
  customer_id: string | null;
  customer_email: string | null;
  size: string | null;
  amount: number | null;
  phone: string | null;
  stripe_session_id: string | null;
  stripe_payment_intent: string | null;
  status: string;
};

type EmailListRow = { id: string; created_at: string; name: string };
type EmailListMemberRow = {
  id: string;
  created_at: string;
  list_id: string;
  email: string;
};
type EmailCampaignRow = {
  id: string;
  created_at: string;
  subject: string;
  body: string;
  audience: string;
  recipient_count: number;
  sent_count: number;
  status: string;
  sent_at: string | null;
};

type DealRow = {
  id: string;
  created_at: string;
  title: string;
  brand: string | null;
  size: string | null;
  price: number;
  original_price: number | null;
  image_url: string | null;
  note: string | null;
  active: boolean;
  sold: boolean;
};

export type HuntConditionPref = "new" | "used" | "any";
export type HuntSource = "product_page" | "sold_page" | "search" | "swipe" | "account" | "manual" | "legacy";
export type HuntStatus = "open" | "fulfilled" | "expired" | "cancelled";

/** Hunt List entry (waitlist_entries, extended in 0018). */
type WaitlistRow = {
  id: string;
  created_at: string;
  updated_at: string;
  email: string | null;
  product_id: string | null;
  size: string | null;
  notified_at: string | null;
  customer_id: string | null;
  condition_pref: HuntConditionPref;
  max_price: number | null;
  source: HuntSource;
  status: HuntStatus;
  expires_at: string | null;
  renewal_sent_at: string | null;
  last_offered_at: string | null;
  query: string | null;
}

type HuntOfferRow = {
  id: string;
  created_at: string;
  token_hash: string;
  entry_id: string;
  unit_id: string;
  customer_id: string | null;
  expires_at: string;
  emailed: boolean;
  opened_at: string | null;
  order_id: string | null;
};

export type SwipeAction = "pass" | "like" | "hunt";
export type DeckSource = "in_stock" | "comeback" | "discovery" | "condition_pair";

type SwipeRow = {
  id: number;
  created_at: string;
  customer_id: string | null;
  anon_id: string | null;
  product_id: string;
  unit_id: string | null;
  size: string | null;
  condition: "new" | "used";
  shown_price: number | null;
  action: SwipeAction;
  dwell_ms: number | null;
  deck_source: DeckSource;
};

type DropSubscriberRow = {
  id: string;
  created_at: string;
  email: string;
}

type ProfileRow = {
  id: string;
  email: string | null;
  full_name: string | null;
  role: AppRole;
  permissions: Record<string, boolean>;
  created_at: string;
};

type InquiryRow = {
  id: string;
  created_at: string;
  type: InquiryType;
  name: string;
  email: string;
  phone: string | null;
  item: string | null;
  asking_price: number | null;
  message: string | null;
  handled: boolean;
  photos: string[];
}

// ---- Customers (0016) -------------------------------------------------------
export type CustomerSourceDb =
  | "signup"
  | "checkout"
  | "hunt_list"
  | "swipe"
  | "in_store"
  | "staff"
  | "backfill";

export type CustomersRow = {
  id: string;
  created_at: string;
  updated_at: string;
  user_id: string | null;
  email: string | null;
  phone: string | null;
  full_name: string | null;
  shoe_sizes: string[];
  apparel_sizes: string[];
  email_opt_in: boolean;
  email_opt_in_at: string | null;
  sms_opt_in: boolean;
  sms_opt_in_at: string | null;
  source: CustomerSourceDb;
  /** Personalization switches (0040). */
  personalize: boolean;
  alert_new_in_size: boolean;
  alert_price_drops: boolean;
  /** Fixed send hour 0-23 (store time); null = learned from browsing. */
  preferred_send_hour: number | null;
};

export type PriceDropRow = {
  id: number;
  created_at: string;
  unit_id: string;
  product_id: string;
  old_price: number;
  new_price: number;
};

export type PersonalEmailKind = "new_in_size" | "price_drop";
export type PersonalEmailRow = {
  id: number;
  created_at: string;
  customer_id: string;
  kind: PersonalEmailKind;
  scheduled_for: string;
  unit_ids: string[];
  provider_id: string | null;
};

export type RfidTagRow = {
  id: string;
  created_at: string;
  updated_at: string;
  epc: string;
  unit_id: string | null;
  kind: "brand" | "ours";
  scheme: string | null;
  gtin: string | null;
  serial: string | null;
  status: "active" | "retired";
  linked_by: string | null;
  linked_at: string | null;
  last_seen_at: string | null;
  note: string | null;
};

export type RfidCountRow = {
  id: string;
  created_at: string;
  started_by: string | null;
  status: "open" | "closed";
  zone: string | null;
  note: string | null;
  closed_at: string | null;
  expected_units: number | null;
  found_units: number | null;
  missing_units: number | null;
  untagged_units: number | null;
  unexpected_tags: number | null;
  unknown_tags: number | null;
};

export type RfidCountReadRow = {
  count_id: string;
  epc: string;
  first_seen_at: string;
  last_seen_at: string;
  reads: number;
};

export type CustomerConsentRow = {
  id: number;
  created_at: string;
  customer_id: string;
  channel: "email" | "sms";
  granted: boolean;
  actor: string;
};

export type CustomerEventRow = {
  id: number;
  created_at: string;
  customer_id: string | null;
  anon_id: string | null;
  type: string;
  product_id: string | null;
  unit_id: string | null;
  size: string | null;
  brand: string | null;
  query: string | null;
  props: Json;
};

export type CustomerNoteRow = {
  id: string;
  created_at: string;
  customer_id: string;
  author_id: string | null;
  body: string;
};

/** Admin view (0017): one row per customer with purchase/browse rollups. */
export type CustomerSummaryRow = {
  id: string;
  created_at: string;
  email: string | null;
  phone: string | null;
  full_name: string | null;
  user_id: string | null;
  shoe_sizes: string[];
  apparel_sizes: string[];
  email_opt_in: boolean;
  sms_opt_in: boolean;
  source: CustomerSourceDb;
  purchases: number;
  spend: number;
  first_purchase_at: string | null;
  last_purchase_at: string | null;
  online_purchases: number;
  in_store_purchases: number;
  views_30d: number;
  views_total: number;
  last_seen_at: string | null;
  sell_offers: number;
};

/** Public projection of products (live/archived only, no private fields). */
export type ProductPublicRow = Omit<ProductsRow, "updated_at">;

/**
 * Public projection of units — never includes cost_basis or sold_price, and
 * asking_price is null unless the unit is available (sold prices stay private).
 */
export type UnitPublicRow = Pick<
  UnitsRow,
  | "id"
  | "created_at"
  | "product_id"
  | "size"
  | "condition_grade"
  | "condition_notes"
  | "unit_photos"
  | "status"
> & { asking_price: number | null };

/** A public unit that is for sale: always has a price. */
export type AvailableUnitPublicRow = UnitPublicRow & {
  status: "available";
  asking_price: number;
};

/** Private prices, readable only by staff with view_financials (0013). */
export type UnitFinancialsRow = {
  unit_id: string;
  product_id: string;
  cost_basis: number | null;
  sold_price: number | null;
};

export type Database = {
  public: {
    Tables: {
      products: {
        Row: ProductsRow;
        Insert: Partial<ProductsRow> & Pick<ProductsRow, "brand" | "model" | "slug">;
        Update: Partial<ProductsRow>;
        Relationships: [];
      };
      units: {
        Row: UnitsRow;
        Insert: Partial<UnitsRow> &
          Pick<UnitsRow, "product_id" | "size" | "condition_grade" | "asking_price">;
        Update: Partial<UnitsRow>;
        Relationships: [];
      };
      orders: {
        Row: OrdersRow;
        Insert: Partial<OrdersRow>;
        Update: Partial<OrdersRow>;
        Relationships: [];
      };
      waitlist_entries: {
        Row: WaitlistRow;
        Insert: Partial<WaitlistRow>;
        Update: Partial<WaitlistRow>;
        Relationships: [];
      };
      drop_subscribers: {
        Row: DropSubscriberRow;
        Insert: Partial<DropSubscriberRow> & Pick<DropSubscriberRow, "email">;
        Update: Partial<DropSubscriberRow>;
        Relationships: [];
      };
      email_suppressions: {
        Row: { email: string; created_at: string; source: string };
        Insert: { email: string; source?: string; created_at?: string };
        Update: Partial<{ email: string; created_at: string; source: string }>;
        Relationships: [];
      };
      rate_limit_events: {
        Row: { id: string; created_at: string; kind: string; key: string };
        Insert: { kind: string; key: string; id?: string; created_at?: string };
        Update: Partial<{ id: string; created_at: string; kind: string; key: string }>;
        Relationships: [];
      };
      auth_email_throttle: {
        Row: { id: string; created_at: string; email: string; kind: string };
        Insert: { email: string; kind?: string; id?: string; created_at?: string };
        Update: Partial<{ id: string; created_at: string; email: string; kind: string }>;
        Relationships: [];
      };
      inquiries: {
        Row: InquiryRow;
        Insert: Partial<InquiryRow> &
          Pick<InquiryRow, "type" | "name" | "email">;
        Update: Partial<InquiryRow>;
        Relationships: [];
      };
      profiles: {
        Row: ProfileRow;
        Insert: Partial<ProfileRow> & Pick<ProfileRow, "id">;
        Update: Partial<ProfileRow>;
        Relationships: [];
      };
      releases: {
        Row: ReleaseRow;
        Insert: Partial<ReleaseRow> &
          Pick<ReleaseRow, "brand" | "model" | "price" | "slug">;
        Update: Partial<ReleaseRow>;
        Relationships: [];
      };
      preorders: {
        Row: PreorderRow;
        Insert: Partial<PreorderRow>;
        Update: Partial<PreorderRow>;
        Relationships: [];
      };
      deals: {
        Row: DealRow;
        Insert: Partial<DealRow> & Pick<DealRow, "title" | "price">;
        Update: Partial<DealRow>;
        Relationships: [];
      };
      email_lists: {
        Row: EmailListRow;
        Insert: Partial<EmailListRow> & Pick<EmailListRow, "name">;
        Update: Partial<EmailListRow>;
        Relationships: [];
      };
      email_list_members: {
        Row: EmailListMemberRow;
        Insert: Partial<EmailListMemberRow> & Pick<EmailListMemberRow, "list_id" | "email">;
        Update: Partial<EmailListMemberRow>;
        Relationships: [];
      };
      hunt_offers: {
        Row: HuntOfferRow;
        Insert: Partial<HuntOfferRow> & Pick<HuntOfferRow, "token_hash" | "entry_id" | "unit_id" | "expires_at">;
        Update: Partial<HuntOfferRow>;
        Relationships: [];
      };
      swipes: {
        Row: SwipeRow;
        Insert: Partial<Omit<SwipeRow, "id">> &
          Pick<SwipeRow, "product_id" | "condition" | "action" | "deck_source">;
        Update: Partial<SwipeRow>;
        Relationships: [];
      };
      customers: {
        Row: CustomersRow;
        Insert: Partial<CustomersRow>;
        Update: Partial<CustomersRow>;
        Relationships: [];
      };
      customer_consents: {
        Row: CustomerConsentRow;
        Insert: Omit<CustomerConsentRow, "id" | "created_at">;
        Update: Partial<CustomerConsentRow>;
        Relationships: [];
      };
      customer_anon_links: {
        Row: { anon_id: string; customer_id: string; linked_at: string };
        Insert: { anon_id: string; customer_id: string; linked_at?: string };
        Update: Partial<{ anon_id: string; customer_id: string; linked_at: string }>;
        Relationships: [];
      };
      customer_events: {
        Row: CustomerEventRow;
        Insert: Partial<Omit<CustomerEventRow, "id">> & Pick<CustomerEventRow, "type">;
        Update: Partial<CustomerEventRow>;
        Relationships: [];
      };
      customer_notes: {
        Row: CustomerNoteRow;
        Insert: Partial<CustomerNoteRow> & Pick<CustomerNoteRow, "customer_id" | "body">;
        Update: Partial<CustomerNoteRow>;
        Relationships: [];
      };
      price_drops: {
        Row: PriceDropRow;
        Insert: Omit<PriceDropRow, "id" | "created_at">;
        Update: Partial<PriceDropRow>;
        Relationships: [];
      };
      personal_emails: {
        Row: PersonalEmailRow;
        Insert: Partial<PersonalEmailRow> & Pick<PersonalEmailRow, "customer_id" | "kind">;
        Update: Partial<PersonalEmailRow>;
        Relationships: [];
      };
      rfid_tags: {
        Row: RfidTagRow;
        Insert: Partial<RfidTagRow> & Pick<RfidTagRow, "epc">;
        Update: Partial<RfidTagRow>;
        Relationships: [];
      };
      rfid_counts: {
        Row: RfidCountRow;
        Insert: Partial<RfidCountRow>;
        Update: Partial<RfidCountRow>;
        Relationships: [];
      };
      rfid_count_reads: {
        Row: RfidCountReadRow;
        Insert: Partial<RfidCountReadRow> & Pick<RfidCountReadRow, "count_id" | "epc">;
        Update: Partial<RfidCountReadRow>;
        Relationships: [];
      };
      shop_settings: {
        Row: ShopSettingsRow;
        Insert: Partial<ShopSettingsRow>;
        Update: Partial<ShopSettingsRow>;
        Relationships: [];
      };
      storefront_home: {
        Row: StorefrontHomeRow;
        Insert: Partial<StorefrontHomeRow>;
        Update: Partial<StorefrontHomeRow>;
        Relationships: [];
      };
      product_gtins: {
        Row: ProductGtinRow;
        Insert: Partial<ProductGtinRow> & Pick<ProductGtinRow, "gtin" | "product_id">;
        Update: Partial<ProductGtinRow>;
        Relationships: [];
      };
      in_store_sales: {
        Row: InStoreSaleRow;
        Insert: Partial<InStoreSaleRow> & Pick<InStoreSaleRow, "method" | "price" | "total">;
        Update: Partial<InStoreSaleRow>;
        Relationships: [];
      };
      register_closeouts: {
        Row: RegisterCloseoutRow;
        Insert: Partial<RegisterCloseoutRow> & Pick<RegisterCloseoutRow, "business_date">;
        Update: Partial<RegisterCloseoutRow>;
        Relationships: [];
      };
      push_subscriptions: {
        Row: PushSubscriptionRow;
        Insert: Partial<PushSubscriptionRow> & Pick<PushSubscriptionRow, "user_id" | "endpoint" | "p256dh" | "auth">;
        Update: Partial<PushSubscriptionRow>;
        Relationships: [];
      };
      unit_holds: {
        Row: UnitHoldRow;
        Insert: Partial<UnitHoldRow> & Pick<UnitHoldRow, "deposit" | "price_at_hold" | "expires_at">;
        Update: Partial<UnitHoldRow>;
        Relationships: [];
      };
      email_campaigns: {
        Row: EmailCampaignRow;
        Insert: Partial<EmailCampaignRow> & Pick<EmailCampaignRow, "subject" | "body" | "audience">;
        Update: Partial<EmailCampaignRow>;
        Relationships: [];
      };
    } & CommerceTables;
    Views: {
      products_public: { Row: ProductPublicRow; Relationships: [] };
      units_public: { Row: UnitPublicRow; Relationships: [] };
      units_financials: { Row: UnitFinancialsRow; Relationships: [] };
      customer_summary: { Row: CustomerSummaryRow; Relationships: [] };
      shop_settings_public: { Row: Omit<ShopSettingsRow, "updated_by" | "admin_hidden_pages">; Relationships: [] };
      storefront_home_public: { Row: Pick<StorefrontHomeRow, "id" | "updated_at" | "layout">; Relationships: [] };
      releases_public: { Row: Omit<ReleaseRow, "updated_at">; Relationships: [] };
      deals_public: { Row: Omit<DealRow, "active">; Relationships: [] };
    } & CommerceViews;
    Functions: {
      record_rfid_reads: {
        Args: { p_count_id: string; p_epcs: string[] };
        Returns: number;
      };
      next_rfid_serial: {
        Args: Record<string, never>;
        Returns: number;
      };
      reserve_unit_hold: {
        Args: { p_unit_id: string; p_minutes?: number; p_offer_token_hash?: string | null };
        Returns: string | null;
      };
      release_unit_hold: {
        Args: { p_unit_id: string; p_hold_id: string };
        Returns: boolean;
      };
      confirm_unit_sale_hold: {
        Args: { p_unit_id: string; p_sold_price: number; p_order_id: string; p_hold_id: string };
        Returns: boolean;
      };
      reserve_unit: {
        Args: { p_unit_id: string; p_minutes?: number };
        Returns: boolean;
      };
      confirm_unit_sale: {
        Args: { p_unit_id: string; p_sold_price: number; p_order_id: string };
        Returns: boolean;
      };
      mark_unit_sold_instore: {
        Args: { p_unit_id: string; p_sold_price?: number | null };
        Returns: boolean;
      };
      release_expired_reservations: {
        Args: Record<string, never>;
        Returns: number;
      };
      upsert_customer: {
        Args: {
          p_email?: string | null;
          p_phone?: string | null;
          p_name?: string | null;
          p_user_id?: string | null;
          p_source?: string;
        };
        Returns: string | null;
      };
      link_anon_to_customer: {
        Args: { p_anon_id: string; p_customer_id: string };
        Returns: undefined;
      };
      record_in_store_sale: {
        Args: {
          p_unit_id: string;
          p_method: InStoreMethod;
          p_price?: number | null;
          p_tax?: number;
          p_reference?: string | null;
          p_customer_id?: string | null;
          p_receipt_phone?: string | null;
          p_receipt_email?: string | null;
          p_override_online_hold?: boolean;
          p_hold_id?: string | null;
          p_deposit_applied?: number;
          p_order_id?: string | null;
          p_payment_intent?: string | null;
        };
        Returns: string | null;
      };
      void_in_store_sale: { Args: { p_sale_id: string; p_reason: string }; Returns: boolean };
      reserve_unit_hold_instore: { Args: { p_unit_id: string; p_minutes?: number }; Returns: string | null };
      extend_unit_hold: { Args: { p_unit_id: string; p_hold_id: string; p_until: string }; Returns: boolean };
      release_paid_hold: { Args: { p_hold_row: string }; Returns: boolean };
      shop_business_date: { Args: { p_at?: string }; Returns: string };
      is_staff: { Args: Record<string, never>; Returns: boolean };
      is_owner: { Args: Record<string, never>; Returns: boolean };
      has_perm: { Args: { p: string }; Returns: boolean };
    } & CommerceFunctions;
    Enums: {
      app_role: AppRole;
      release_status: ReleaseStatus;
      inquiry_type: InquiryType;
      category: Category;
      product_status: ProductStatus;
      unit_status: UnitStatus;
      sale_channel: SaleChannel;
      condition_grade: ConditionGrade;
    };
  };
}
