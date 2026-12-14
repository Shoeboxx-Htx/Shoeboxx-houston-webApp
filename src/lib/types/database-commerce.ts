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
};

export type CommerceTables = {
  credit_ledger: {
    Row: CreditLedgerRow;
    Insert: Partial<CreditLedgerRow> & Pick<CreditLedgerRow, "customer_id" | "amount_cents" | "reason">;
    Update: Partial<CreditLedgerRow>;
    Relationships: [];
  };
};

export type CommerceViews = {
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
};

/** Placeholder so `Json` stays referenced as later tables are added. */
export type CommerceJson = Json;
