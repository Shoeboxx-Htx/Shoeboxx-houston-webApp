/**
 * Database types for store credit, trade-ins, pricing and story posts
 * (migrations 0030-0039). Hand-authored in the Supabase codegen shape and
 * merged into `Database` in ./database.ts.
 */
import type { Json } from "./database";

export type CreditLedgerRow = {
  id: string;
  created_at: string;
  customer_id: string;
  amount_cents: number;
  reason: "trade_in" | "promo" | "adjustment" | "redemption";
  status: "pending" | "posted" | "void";
  order_id: string | null;
  unit_id: string | null;
  stripe_session_id: string | null;
  hold_expires_at: string | null;
  note: string | null;
  created_by: string | null;
  posted_at: string | null;
  voided_at: string | null;
  trade_in_id: string | null;
};

export type TradeInRow = {
  id: string;
  created_at: string;
  updated_at: string;
  inquiry_id: string | null;
  customer_id: string | null;
  item_text: string | null;
  brand: string | null;
  model: string | null;
  style_code: string | null;
  size: string | null;
  condition_grade: "DS" | "VNDS" | "9/10" | "8/10" | null;
  product_id: string | null;
  status: "draft" | "offered" | "accepted" | "declined" | "expired" | "completed" | "canceled";
  cash_offer: number | null;
  credit_offer: number | null;
  note: string | null;
  internal_note: string | null;
  suggestion: Json | null;
  token_hash: string | null;
  offered_at: string | null;
  expires_at: string | null;
  offered_by: string | null;
  choice: "cash" | "credit" | null;
  decided_at: string | null;
  completed_at: string | null;
  completed_by: string | null;
  credit_entry_id: string | null;
  unit_id: string | null;
};

export type UnitPriceChangeRow = {
  id: number;
  created_at: string;
  unit_id: string;
  old_price: number;
  new_price: number;
  changed_by: string | null;
  source: "manual" | "markdown" | "ai" | "import";
};

export type PricingSuggestionRow = {
  id: string;
  created_at: string;
  kind: "listing" | "markdown" | "trade_in" | "label";
  unit_id: string | null;
  product_id: string | null;
  trade_in_id: string | null;
  input: Json;
  output: Json;
  model: string;
  created_by: string | null;
  applied: boolean;
  applied_at: string | null;
};

export type MarkdownReviewRow = {
  id: string;
  created_at: string;
  week_of: string;
  summary: string | null;
  items: Json;
  model: string;
};

export type StoryPostRow = {
  id: string;
  created_at: string;
  created_by: string | null;
  code: string;
  template: "single" | "multi" | "price_drop";
  headline: string | null;
  product_ids: string[];
  unit_ids: string[];
  target_path: string;
  was_price: number | null;
  archived: boolean;
};

export type StoryClickRow = {
  id: number;
  created_at: string;
  post_id: string;
  visitor_hash: string | null;
  anon_id: string | null;
};

export type CommerceTables = {
  story_posts: {
    Row: StoryPostRow;
    Insert: Partial<StoryPostRow> & Pick<StoryPostRow, "code" | "template" | "target_path">;
    Update: Partial<StoryPostRow>;
    Relationships: [];
  };
  story_clicks: {
    Row: StoryClickRow;
    Insert: Partial<Omit<StoryClickRow, "id">> & Pick<StoryClickRow, "post_id">;
    Update: Partial<StoryClickRow>;
    Relationships: [];
  };
  unit_price_changes: {
    Row: UnitPriceChangeRow;
    Insert: Partial<UnitPriceChangeRow> & Pick<UnitPriceChangeRow, "unit_id" | "old_price" | "new_price">;
    Update: Partial<UnitPriceChangeRow>;
    Relationships: [];
  };
  pricing_suggestions: {
    Row: PricingSuggestionRow;
    Insert: Partial<PricingSuggestionRow> & Pick<PricingSuggestionRow, "kind" | "model">;
    Update: Partial<PricingSuggestionRow>;
    Relationships: [];
  };
  markdown_reviews: {
    Row: MarkdownReviewRow;
    Insert: Partial<MarkdownReviewRow> & Pick<MarkdownReviewRow, "week_of" | "model">;
    Update: Partial<MarkdownReviewRow>;
    Relationships: [];
  };
  credit_ledger: {
    Row: CreditLedgerRow;
    Insert: Partial<CreditLedgerRow> & Pick<CreditLedgerRow, "customer_id" | "amount_cents" | "reason">;
    Update: Partial<CreditLedgerRow>;
    Relationships: [];
  };
  trade_ins: {
    Row: TradeInRow;
    Insert: Partial<TradeInRow>;
    Update: Partial<TradeInRow>;
    Relationships: [];
  };
};

export type CommerceViews = {
  story_post_stats: {
    Row: { post_id: string; clicks: number; visitors: number; orders: number; revenue: number | null };
    Relationships: [];
  };
  credit_balances: {
    Row: { customer_id: string; posted_cents: number; pending_in_cents: number; last_activity_at: string };
    Relationships: [];
  };
};

export type CommerceFunctions = {
  credit_balance: {
    Args: { p_customer_id: string };
    Returns: { posted_cents: number; spendable_cents: number; pending_in_cents: number }[];
  };
  reserve_credit: {
    Args: { p_customer_id: string; p_max_cents: number; p_minutes?: number; p_note?: string | null };
    Returns: { entry_id: string; amount_cents: number }[];
  };
  attach_credit_session: { Args: { p_entry_id: string; p_session_id: string }; Returns: boolean };
  post_credit_entry: { Args: { p_entry_id: string; p_order_id?: string | null }; Returns: boolean };
  void_credit_entry: { Args: { p_entry_id: string }; Returns: boolean };
  reverse_credit_redemption: { Args: { p_entry_id: string; p_note?: string | null }; Returns: string | null };
  staff_credit_entry: {
    Args: {
      p_customer_id: string;
      p_amount_cents: number;
      p_reason: string;
      p_note: string | null;
      p_staff_id: string | null;
      p_unit_id?: string | null;
    };
    Returns: string;
  };
  complete_credit_order: {
    Args: {
      p_unit_id: string;
      p_hold_id: string;
      p_customer_id: string;
      p_user_id: string | null;
      p_subtotal_cents: number;
      p_tax_cents: number;
      p_email: string | null;
      p_name: string | null;
      p_phone: string | null;
    };
    Returns: string | null;
  };
  void_stale_credit_holds: { Args: Record<string, never>; Returns: number };
  accept_trade_offer: { Args: { p_token_hash: string; p_choice: string }; Returns: string };
  decline_trade_offer: { Args: { p_token_hash: string }; Returns: string };
  complete_trade_in: {
    Args: { p_trade_in_id: string; p_staff_id: string | null; p_choice?: string | null; p_unit_id?: string | null };
    Returns: string;
  };
  cancel_trade_in: { Args: { p_trade_in_id: string }; Returns: string };
  expire_trade_offers: { Args: Record<string, never>; Returns: number };
  set_unit_price: {
    Args: { p_unit_id: string; p_price: number; p_source: string; p_staff_id: string | null };
    Returns: boolean;
  };
};
