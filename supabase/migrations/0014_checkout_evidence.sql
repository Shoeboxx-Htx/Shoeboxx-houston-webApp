-- ============================================================================
-- Dispute evidence + dispute tracking on orders (Payments & Fraud plan).
--
-- Card-not-present disputes are won with evidence, so each order now keeps:
--   * billing_address      — Stripe's customer_details.address (billing)
--   * client_ip/user_agent — captured server-side when checkout started
--   * terms_accepted_at    — when the buyer ticked the required Terms checkbox
--   * three_d_secure       — { result, version, authentication_flow } of the
--                            card authentication (liability shift for fraud)
--   * card                 — { brand, last4, wallet, checks } of the payment
--   * item_snapshot        — the pair as sold: title, size, grade, condition
--                            notes and photo paths, frozen at sale time so a
--                            later edit to the unit can't change the evidence
--   * subtotal / tax_amount / shipping_amount — the charge broken down (Stripe
--                            Tax + shipping), so revenue excludes tax
--   * dispute_*            — filled from charge.dispute.* webhooks
-- All written only by the Stripe webhook (service_role). Staff with
-- manage_orders read them through the existing orders policy (0013).
-- Idempotent.
-- ============================================================================

alter table orders
  add column if not exists billing_address   jsonb,
  add column if not exists client_ip         text,
  add column if not exists user_agent        text,
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists three_d_secure    jsonb,
  add column if not exists card              jsonb,
  add column if not exists item_snapshot     jsonb,
  add column if not exists subtotal          numeric(10,2),
  add column if not exists tax_amount        numeric(10,2),
  add column if not exists shipping_amount   numeric(10,2),
  add column if not exists dispute_id        text,
  add column if not exists dispute_status    text,
  add column if not exists dispute_reason    text,
  add column if not exists dispute_amount    numeric(10,2),
  add column if not exists dispute_due_by    timestamptz,
  add column if not exists dispute_opened_at timestamptz;

create index if not exists orders_payment_intent_idx on orders (stripe_payment_intent);
create index if not exists orders_open_dispute_idx
  on orders (dispute_due_by)
  where dispute_status is not null and dispute_status not in ('won', 'lost', 'warning_closed');
