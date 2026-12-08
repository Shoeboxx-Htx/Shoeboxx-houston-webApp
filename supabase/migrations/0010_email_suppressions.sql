-- ============================================================================
-- Marketing-email suppression list (CAN-SPAM opt-outs).
-- Anyone who clicks "unsubscribe" in a campaign lands here and is skipped by
-- every future campaign, whatever list/audience they're on. Transactional
-- email (order confirmations, shipping, password reset) is unaffected.
--
-- Written only by the server (service_role) from the signed unsubscribe link;
-- staff can read it (count on the Email page). Nobody deletes via the API —
-- re-subscribing someone requires their own fresh consent.
-- ============================================================================

create table if not exists email_suppressions (
  email      text primary key,                 -- always lower-cased
  created_at timestamptz not null default now(),
  source     text not null default 'unsubscribe_link'  -- 'unsubscribe_link' | 'one_click'
);

alter table email_suppressions enable row level security;

drop policy if exists staff_read_suppressions on email_suppressions;
create policy staff_read_suppressions on email_suppressions
  for select to authenticated using (is_staff());

revoke all on table email_suppressions from anon, authenticated;
grant select on table email_suppressions to authenticated;
grant select, insert, update, delete on table email_suppressions to service_role;
