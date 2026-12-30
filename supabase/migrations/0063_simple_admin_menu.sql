-- ============================================================================
-- 0063 Shorter admin menu.
--
-- shop_settings.admin_hidden_pages may now be NULL, meaning "never customised":
-- the app then shows its short default menu (DEFAULT_HIDDEN_PAGES in
-- src/lib/admin-nav.ts) and keeps the extras (RFID, Drops, Deals, Swipes...)
-- switched off. Once the owner flips a switch in Settings the exact list is
-- stored. Nothing is deleted; hidden pages still open by address.
--
-- The reset to NULL runs once, only while the column is still NOT NULL (0061),
-- so re-running this never undoes the owner's own switches. Idempotent.
-- ============================================================================
do $$ begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'shop_settings'
       and column_name = 'admin_hidden_pages' and is_nullable = 'NO'
  ) then
    alter table shop_settings alter column admin_hidden_pages drop not null;
    alter table shop_settings alter column admin_hidden_pages set default null;
    update shop_settings set admin_hidden_pages = null;
  end if;
end $$;
