# Personalization

Built on the customer profiles (0016+) and migration 0040.

| Piece | Where |
|---|---|
| Taste from a shopper's own history (views, swipes, Hunt List, purchases) | `signals.ts` → `customers/affinity.ts` |
| "For you" shop sort + home rails ("New in your size", "Picked for you") | `rank.ts`, `context.ts`, `/api/for-you` |
| "New in your size" + markdown alerts (rare, owner-switched) | `plan.ts` (rules, pure), `run.ts` (daily cron) |
| Send hour: the customer's pick, else a fixed default (not learned) | `send-time.ts` |
| Register lookup by phone | `register.ts`, `/admin/register` |

## Guardrails (don't break these)

- **Same price for everyone.** Personalization only reorders. It never changes a
  price, never hides an item, and never shows a per-person discount.
- **Markdowns are store events.** A price-drop alert is sent only when the pair's
  public asking price actually went down (`price_drops`, logged by a trigger) and
  is still at that price. The email says it's the same price online and in store.
- **No invented urgency.** Scores never drive copy like "selling fast" or
  "3 people are looking".
- **Consent.** Personal emails need `email_opt_in` (only the customer can turn it
  on) plus the per-type toggle, skip anyone on `email_suppressions`, and carry an
  unsubscribe link, one-click List-Unsubscribe headers, a "change alerts" link
  and the postal address. No store address in Settings (or `SHOP_POSTAL_ADDRESS`) → nothing is sent.
- **Quiet by default (0042).** Automatic emails are OFF until the owner turns
  them on (Admin > Settings > Customer emails). Then at most ONE automatic email
  per customer every `email_gap_days` (default 14, floor 7), shared by both
  kinds. Each alert type is off until the customer turns it on. No weekly
  blasts, no Hunt List renewal reminders.
- **Not creepy.** Markdown alerts only cover styles the customer liked or put
  on their Hunt List, never ones they merely viewed, and the email never says
  "you looked at this". Send times aren't learned from browsing.
- **Off switch.** `customers.personalize = false` turns off "For you" ordering.
- **Register lookup** shows staff with "Mark items sold" sizes, taste, last
  purchase and what to pull; spend and the full profile are for
  "Manage customers" only.
