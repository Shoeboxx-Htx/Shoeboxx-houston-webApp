import { getActiveHolds, getAdminOrders } from "@/lib/queries/admin";
import { requirePermission } from "@/lib/auth/profile";
import { OrdersManager, type QueueView } from "@/components/admin/orders-manager";
import { AlertSettings } from "@/components/admin/orders/alert-settings";

export const dynamic = "force-dynamic";

const VIEWS: QueueView[] = ["new", "packed", "ready", "holds", "done", "all"];

export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  await requirePermission("manage_orders");
  const { view } = await searchParams;
  const [orders, holds] = await Promise.all([getAdminOrders(), getActiveHolds()]);
  const open = orders.filter(
    (o) => o.payment_status === "paid" && (o.fulfillment_status === "unfulfilled" || o.fulfillment_status === "packed") && o.fulfillment_method !== "in_store",
  ).length;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Orders</h1>
        <p className="text-sm text-muted-foreground">
          {open} to get out · {holds.length} on hold · pickup and shipped orders in one queue
        </p>
      </div>
      <AlertSettings vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null} />
      <OrdersManager
        orders={orders}
        holds={holds}
        initialView={VIEWS.includes(view as QueueView) ? (view as QueueView) : "new"}
      />
    </div>
  );
}
