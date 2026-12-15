-- ============================================================================
-- RFID (RFID Inventory plan, phases 2-3).
--
--   * rfid_tags        — every UHF tag we know, by EPC (hex). A unit can carry
--                        several (box label + hang tag + our own sticker).
--                        Brand tags are usually SGTIN-96: GTIN (= UPC on the
--                        box) + a serial unique to that one item. Decoded in
--                        the app with epc-tds and cached here.
--   * rfid_counts      — a full-store (or zone) count session.
--   * rfid_count_reads — each distinct EPC seen during a count, with how many
--                        times and when. The report compares these against the
--                        units that should be on the floor.
--   * record_rfid_reads(count, epcs[]) — batch ingest from the reader page
--                        (keyboard-mode readers, Web Serial, or a native app).
--
-- Access: any staff can read tags (lookup). Linking tags and counting need
-- manage_inventory. Nothing here is visible to customers or anon.
-- Idempotent: safe to run more than once.
-- ============================================================================

create table if not exists rfid_tags (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  epc          text not null unique,
  unit_id      uuid references units (id) on delete set null,
  -- 'brand' = came on the box / hang tag; 'ours' = a label we applied.
  kind         text not null default 'brand' check (kind in ('brand', 'ours')),
  scheme       text,                -- 'SGTIN-96', 'GID-96', ... (null = not a GS1 EPC)
  gtin         text,                -- 14 digits when the EPC carries one
  serial       text,
  status       text not null default 'active' check (status in ('active', 'retired')),
  linked_by    uuid default auth.uid(),
  linked_at    timestamptz,
  last_seen_at timestamptz,
  note         text check (note is null or length(note) <= 200),
  constraint rfid_tags_epc_hex check (epc ~ '^[0-9A-F]{8,64}$'),
  constraint rfid_tags_gtin_digits check (gtin is null or gtin ~ '^[0-9]{14}$')
);
create index if not exists rfid_tags_unit_idx on rfid_tags (unit_id) where unit_id is not null;
create index if not exists rfid_tags_gtin_idx on rfid_tags (gtin) where gtin is not null;

drop trigger if exists rfid_tags_updated_at on rfid_tags;
create trigger rfid_tags_updated_at
  before update on rfid_tags
  for each row execute function set_updated_at();

-- Our own labels: serials for GID-96 EPCs we write ourselves.
create sequence if not exists rfid_our_serial_seq start 1000;

-- ---------------------------------------------------------------------------
-- Count sessions
-- ---------------------------------------------------------------------------
create table if not exists rfid_counts (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  started_by    uuid default auth.uid(),
  status        text not null default 'open' check (status in ('open', 'closed')),
  zone          text check (zone is null or length(zone) <= 60),
  note          text check (note is null or length(note) <= 500),
  closed_at     timestamptz,
  -- Snapshot written when the count is closed (the report stays reproducible
  -- from the reads, but this is what the history list shows).
  expected_units int,
  found_units    int,
  missing_units  int,
  untagged_units int,
  unexpected_tags int,
  unknown_tags   int
);
create index if not exists rfid_counts_created_idx on rfid_counts (created_at desc);

create table if not exists rfid_count_reads (
  count_id      uuid not null references rfid_counts (id) on delete cascade,
  epc           text not null check (epc ~ '^[0-9A-F]{8,64}$'),
  first_seen_at timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  reads         int not null default 1,
  primary key (count_id, epc)
);

-- Batch ingest. SECURITY DEFINER so the counter can bump read counts and tag
-- last-seen times in one call; checks the caller's permission itself.
create or replace function record_rfid_reads(p_count_id uuid, p_epcs text[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new int;
begin
  if not has_perm('manage_inventory') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from rfid_counts where id = p_count_id and status = 'open') then
    raise exception 'Count is closed' using errcode = '22023';
  end if;
  if cardinality(p_epcs) > 2000 then
    raise exception 'Too many reads in one batch' using errcode = '22023';
  end if;

  with clean as (
    select upper(e) as epc, count(*)::int as n
      from unnest(p_epcs) e
     where upper(e) ~ '^[0-9A-F]{8,64}$'
     group by upper(e)
  ), ins as (
    insert into rfid_count_reads as r (count_id, epc, reads)
    select p_count_id, epc, n from clean
    on conflict (count_id, epc) do update
      set reads = r.reads + excluded.reads, last_seen_at = now()
    returning (xmax = 0) as inserted
  )
  select count(*) filter (where inserted) into v_new from ins;

  update rfid_tags t set last_seen_at = now()
   where t.epc in (select upper(e) from unnest(p_epcs) e);

  return v_new;
end;
$$;
revoke all on function record_rfid_reads(uuid, text[]) from public, anon;
grant execute on function record_rfid_reads(uuid, text[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS + grants
-- ---------------------------------------------------------------------------
alter table rfid_tags        enable row level security;
alter table rfid_counts      enable row level security;
alter table rfid_count_reads enable row level security;

drop policy if exists rfid_tags_staff_read on rfid_tags;
create policy rfid_tags_staff_read on rfid_tags
  for select to authenticated using (is_staff());
drop policy if exists rfid_tags_inventory_write on rfid_tags;
create policy rfid_tags_inventory_write on rfid_tags
  for all to authenticated
  using (has_perm('manage_inventory')) with check (has_perm('manage_inventory'));

drop policy if exists rfid_counts_staff_read on rfid_counts;
create policy rfid_counts_staff_read on rfid_counts
  for select to authenticated using (is_staff());
drop policy if exists rfid_counts_inventory_write on rfid_counts;
create policy rfid_counts_inventory_write on rfid_counts
  for all to authenticated
  using (has_perm('manage_inventory')) with check (has_perm('manage_inventory'));

drop policy if exists rfid_reads_staff_read on rfid_count_reads;
create policy rfid_reads_staff_read on rfid_count_reads
  for select to authenticated using (is_staff());

revoke all on table rfid_tags, rfid_counts, rfid_count_reads from anon, authenticated;
grant select, insert, update, delete on table rfid_tags to authenticated;
grant select, insert, update on table rfid_counts to authenticated;
grant select on table rfid_count_reads to authenticated;
grant select, insert, update, delete on table rfid_tags, rfid_counts, rfid_count_reads to service_role;
grant usage on sequence rfid_our_serial_seq to service_role;

-- Next serial for one of our own GID-96 labels (manage_inventory only).
create or replace function next_rfid_serial()
returns bigint
language plpgsql
security definer
set search_path = public
as $$
begin
  if not has_perm('manage_inventory') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return nextval('rfid_our_serial_seq');
end;
$$;
revoke all on function next_rfid_serial() from public, anon;
grant execute on function next_rfid_serial() to authenticated, service_role;
