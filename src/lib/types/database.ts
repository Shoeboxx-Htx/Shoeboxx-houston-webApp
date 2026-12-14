/**
 * Database types for the Shoeboxx schema.
 *
 * Hand-authored to match supabase/migrations/0001_init.sql and kept in the
 * same shape the Supabase codegen emits, so it can be regenerated with:
 *   npx supabase gen types typescript --project-id <ref> > src/lib/types/database.ts
 */

export type Json = string | number | boolean | null | { [k: string]: Json } | Json[];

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
  | "shipped"
  | "delivered"
  | "ready_for_pickup"
  | "picked_up";
/** text + CHECK constraint in 0015. */
export type FulfillmentMethod = "ship" | "pickup";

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
}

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

type WaitlistRow = {
  id: string;
  created_at: string;
  email: string;
  product_id: string;
  size: string | null;
  notified_at: string | null;
}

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
        Insert: Partial<WaitlistRow> & Pick<WaitlistRow, "email" | "product_id">;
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
      email_campaigns: {
        Row: EmailCampaignRow;
        Insert: Partial<EmailCampaignRow> & Pick<EmailCampaignRow, "subject" | "body" | "audience">;
        Update: Partial<EmailCampaignRow>;
        Relationships: [];
      };
    };
    Views: {
      products_public: { Row: ProductPublicRow; Relationships: [] };
      units_public: { Row: UnitPublicRow; Relationships: [] };
      units_financials: { Row: UnitFinancialsRow; Relationships: [] };
      releases_public: { Row: Omit<ReleaseRow, "updated_at">; Relationships: [] };
      deals_public: { Row: Omit<DealRow, "active">; Relationships: [] };
    };
    Functions: {
      reserve_unit_hold: {
        Args: { p_unit_id: string; p_minutes?: number };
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
      is_staff: { Args: Record<string, never>; Returns: boolean };
      is_owner: { Args: Record<string, never>; Returns: boolean };
      has_perm: { Args: { p: string }; Returns: boolean };
    };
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
