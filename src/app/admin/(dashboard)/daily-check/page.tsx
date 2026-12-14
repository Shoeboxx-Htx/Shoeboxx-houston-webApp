import { requirePermission } from "@/lib/auth/profile";
import { getShopSettings } from "@/lib/shop-settings";
import { shopDate } from "@/lib/shop";
import { getRegisterDay } from "@/lib/daily-check";
import { RegisterDayView } from "@/components/admin/in-store/daily-check-view";

export const dynamic = "force-dynamic";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requirePermission("mark_sold");
  const shop = await getShopSettings();
  const today = shopDate(shop);
  const { date: raw } = await searchParams;
  const date = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && raw <= today ? raw : today;
  const day = await getRegisterDay(date, shop.timezone);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Daily check</h1>
        <p className="text-sm text-muted-foreground">
          The daily check: every in-store sale logged here vs. what Stripe charged, and the cash drawer.
          Unmatched Stripe charges usually mean a tap sale wasn&rsquo;t logged — log it, or the pair could
          still be for sale online.
        </p>
      </div>
      <RegisterDayView day={day} today={today} />
    </div>
  );
}
