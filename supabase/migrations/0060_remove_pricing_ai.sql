-- ============================================================================
-- Remove pricing AI (owner decision, 2026-12-15).
--
-- Drops what only the pricing tools used: the suggestion log, the weekly
-- markdown reviews and set_unit_price(). Kept on purpose:
--   * unit_price_changes + its trigger — the asking-price history that story
--     posts ("was / now") and markdown alerts read. Not AI.
--   * units.market_comp and trade_ins.suggestion — just stored values, left in
--     place so no typed-in data is lost; the app no longer reads or writes them.
-- Box-label scanning still uses Claude, but never wrote to these tables after
-- this change.
-- Idempotent: safe whether or not 0032 was ever applied.
-- ============================================================================

drop table if exists pricing_suggestions;
drop table if exists markdown_reviews;
drop function if exists set_unit_price(uuid, numeric, text, uuid);
