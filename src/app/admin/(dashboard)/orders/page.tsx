import { getAdminOrders } from "@/lib/queries/admin";
import { requirePermission } from "@/lib/auth/profile";
import { OrdersManager } from "@/components/admin/orders-manager";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage() {
  await requirePermission("manage_orders");
  const orders = await getAdminOrders();
  const toShip = orders.filter(
    (o) => o.payment_status === "paid" && o.fulfillment_status === "unfulfilled",
  ).length;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">
          Orders
        </h1>
        <p className="text-sm text-muted-foreground">
          {orders.length} online {orders.length === 1 ? "order" : "orders"} · {toShip} to ship ·
          in-store sales are logged from each product
        </p>
      </div>
      <OrdersManager orders={orders} />
    </div>
  );
}
