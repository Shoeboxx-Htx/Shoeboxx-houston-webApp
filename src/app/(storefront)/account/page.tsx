import type { Metadata } from "next";
import Link from "next/link";
import { Package, LogOut, CalendarClock, Ruler, BellRing } from "lucide-react";
import { getMyProfile, isStaff } from "@/lib/auth/profile";
import { getMyOrders, getMyPreorders, getMyCustomer, getMyHunts, getMyInStorePurchases } from "@/lib/queries/account";
import { MyHuntList } from "@/components/hunt/my-hunt-list";
import { currentShopper } from "@/lib/customers/identity";
import { ProfileForm } from "@/components/account/profile-form";
import { AccountAuthForm } from "@/components/account/account-auth-form";
import { customerSignOut } from "@/lib/actions/account";
import { formatUsd } from "@/components/product/price";
import { carrierLabel, trackingUrl } from "@/lib/shipping";
import type { MyOrder } from "@/lib/queries/account";
import { StoreCreditCard } from "@/components/account/store-credit-card";
import { getCreditHistory, safeCreditBalance } from "@/lib/credit/ledger";
import { pairName } from "@/lib/product-name";
import { getShopSettings } from "@/lib/shop-settings";
import { shopTime } from "@/lib/shop-time";

/** Customer-facing order status: refunds first, then shipping progress. */
function orderStatusText(o: MyOrder, tz: string): string {
  if (o.paymentStatus?.includes("refunded")) return "Refunded";
  if (o.paymentStatus !== "paid") return "Processing";
  switch (o.fulfillmentStatus) {
    case "shipped":
      return o.shippedAt
        ? `Shipped ${shopTime(o.shippedAt, tz)}`
        : "Shipped";
    case "delivered":
      return "Delivered";
    case "ready_for_pickup":
      return "Ready for pickup — bring a photo ID";
    case "picked_up":
      return o.fulfillmentMethod === "in_store" ? "Bought in store" : "Picked up";
    case "packed":
      return o.fulfillmentMethod === "pickup" ? "Paid · getting it ready for pickup" : "Packed · shipping soon";
    default:
      return o.fulfillmentMethod === "pickup" ? "Paid · getting it ready for pickup" : "Paid · preparing to ship";
  }
}

export const metadata: Metadata = { title: "Account", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ password?: string }>;
}) {
  const { password } = await searchParams;
  const { timezone: tz } = await getShopSettings();
  const profile = await getMyProfile();

  if (!profile) {
    return (
      <div className="mx-auto max-w-md px-4 py-20">
        <h1 className="mb-2 text-center font-display text-3xl uppercase text-foreground">
          Your account
        </h1>
        <p className="mb-8 text-center text-sm text-muted-foreground">
          Sign in to track your orders and pre-orders.
        </p>
        <AccountAuthForm redirectTo="/account" />
      </div>
    );
  }

  // Make sure a customer record exists for older logins.
  await currentShopper();
  const [orders, preorders, me, hunts, inStoreAll] = await Promise.all([
    getMyOrders(),
    getMyPreorders(),
    getMyCustomer(),
    getMyHunts(),
    getMyInStorePurchases(),
  ]);
  const [credit, creditHistory] = me
    ? await Promise.all([
        safeCreditBalance(me.id),
        getCreditHistory(me.id, 20).catch(() => []),
      ])
    : [null, []];
  // Phone-QR sales can appear as an order too; show each purchase once.
  const orderIds = new Set(orders.map((o) => o.id));
  const inStore = inStoreAll.filter((s) => !s.orderId || !orderIds.has(s.orderId));

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl uppercase text-foreground">Account</h1>
          <p className="mt-1 text-sm text-muted-foreground">{profile.email}</p>
        </div>
        <form action={customerSignOut}>
          <button className="inline-flex items-center gap-1.5 rounded-md border border-border px-4 py-2 text-sm text-foreground hover:border-gold/40">
            <LogOut className="size-4" /> Sign out
          </button>
        </form>
      </div>

      {password === "updated" && (
        <p role="status" className="mt-4 rounded-md border border-gold/30 bg-gold/10 px-3 py-2 text-sm text-foreground">
          Password updated. You&rsquo;re signed in, and any other devices were signed out.
        </p>
      )}

      <Link
        href="/reset-password"
        className="mt-4 inline-block text-sm text-muted-foreground hover:text-gold hover:underline"
      >
        Change password
      </Link>

      {isStaff(profile) && (
        <Link
          href="/admin"
          className="mt-4 inline-block rounded-md border border-gold/40 px-4 py-2 text-sm font-medium text-gold hover:bg-gold/10"
        >
          Go to admin dashboard →
        </Link>
      )}

      {me && (
        <section className="mt-10" id="profile">
          <h2 className="mb-3 flex items-center gap-2 font-display text-lg uppercase text-foreground">
            <Ruler className="size-4 text-gold" /> Your sizes &amp; alerts
          </h2>
          <ProfileForm initial={me} />
        </section>
      )}

      {credit && <StoreCreditCard balance={credit} history={creditHistory} timeZone={tz} />}

      <section className="mt-10" id="hunt-list">
        <h2 className="mb-3 flex items-center gap-2 font-display text-lg uppercase text-foreground">
          <BellRing className="size-4 text-gold" /> My Hunt List
        </h2>
        <MyHuntList hunts={hunts} />
      </section>

      <section className="mt-10">
        <h2 className="mb-3 flex items-center gap-2 font-display text-lg uppercase text-foreground">
          <Package className="size-4 text-gold" /> Orders
        </h2>
        {orders.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
            No orders yet.{" "}
            <Link href="/shop" className="text-gold hover:underline">Shop the rack</Link>
          </p>
        ) : (
          <ul className="space-y-2">
            {orders.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-card/40 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm text-foreground">
                    {o.item ? pairName(o.item) : "Item"}
                    {o.item && <span className="text-muted-foreground"> · {o.item.size}</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {shopTime(o.createdAt, tz)} · {orderStatusText(o, tz)}
                  </p>
                  {o.pickupToken && o.paymentStatus === "paid" && o.fulfillmentStatus !== "picked_up" && (
                    <Link href={`/pickup/${o.pickupToken}`} className="mt-0.5 inline-block text-xs text-gold hover:underline">
                      Show pickup pass
                    </Link>
                  )}
                  {o.trackingNumber && o.fulfillmentStatus !== "unfulfilled" && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {carrierLabel(o.carrier)}{" "}
                      {trackingUrl(o.carrier, o.trackingNumber) ? (
                        <a
                          href={trackingUrl(o.carrier, o.trackingNumber)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-gold hover:underline"
                        >
                          {o.trackingNumber} ↗
                        </a>
                      ) : (
                        <span className="font-mono">{o.trackingNumber}</span>
                      )}
                    </p>
                  )}
                </div>
                <span className="price shrink-0 font-semibold tabular-nums text-foreground">
                  {o.amount != null ? formatUsd(Number(o.amount)) : "—"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {inStore.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 flex items-center gap-2 font-display text-lg uppercase text-foreground">
            <Package className="size-4 text-gold" /> Bought in store
          </h2>
          <ul className="space-y-2">
            {inStore.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-card/40 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm text-foreground">
                    {s.item}
                    {s.size && <span className="text-muted-foreground"> · {s.size}</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">{shopTime(s.createdAt, tz)} · in store</p>
                </div>
                <span className="price shrink-0 font-semibold tabular-nums text-foreground">{formatUsd(s.total)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-10">
        <h2 className="mb-3 flex items-center gap-2 font-display text-lg uppercase text-foreground">
          <CalendarClock className="size-4 text-gold" /> Pre-orders
        </h2>
        {preorders.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
            No pre-orders.{" "}
            <Link href="/drops" className="text-gold hover:underline">See upcoming drops</Link>
          </p>
        ) : (
          <ul className="space-y-2">
            {preorders.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-card/40 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm text-foreground">
                    {p.release ? pairName(p.release) : "Pre-order"}
                    {p.size && <span className="text-muted-foreground"> · {p.size}</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {shopTime(p.createdAt, tz)} · {p.status} · pickup in store
                  </p>
                </div>
                <span className="price shrink-0 font-semibold tabular-nums text-foreground">
                  {p.amount != null ? formatUsd(Number(p.amount)) : "—"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
