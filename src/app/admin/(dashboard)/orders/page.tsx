import Link from "next/link";
import { getAdminOrders } from "@/lib/queries/admin";
import { formatUsd } from "@/components/product/price";
import { requirePermission } from "@/lib/auth/profile";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage() {
  await requirePermission("manage_orders");
  const orders = await getAdminOrders();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">
          Orders
        </h1>
        <p className="text-sm text-muted-foreground">
          {orders.length} online {orders.length === 1 ? "order" : "orders"}
        </p>
      </div>

      {orders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border py-20 text-center text-sm text-muted-foreground">
          No online orders yet. In-store sales are logged from each product.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-border bg-secondary/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Item</th>
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Amount</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="border-b border-border/60 last:border-0">
                  <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                    {new Date(o.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3">
                    {o.item ? (
                      <Link href={`/product/${o.item.slug}`} target="_blank" className="hover:text-gold">
                        <span className="font-medium">
                          {o.item.brand} {o.item.model}
                        </span>
                        <span className="text-muted-foreground"> · {o.item.size}</span>
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{o.customer_email ?? "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-medium tabular-nums">
                    {o.amount != null ? formatUsd(Number(o.amount)) : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <StatusChip status={o.payment_status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function StatusChip({ status }: { status: string | null }) {
  const paid = status === "paid";
  const refunded = status?.includes("refunded");
  return (
    <span
      className={
        "rounded-full px-2 py-0.5 text-[11px] font-medium capitalize " +
        (paid
          ? "bg-green-600/15 text-green-700"
          : refunded
            ? "bg-amber-500/15 text-amber-700"
            : "bg-muted text-muted-foreground")
      }
    >
      {status ?? "—"}
    </span>
  );
}
