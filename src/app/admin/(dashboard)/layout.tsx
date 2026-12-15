import { redirect } from "next/navigation";
import { can, getMyProfile, isStaff } from "@/lib/auth/profile";
import { getAdminHiddenPages, getOpenInquiryCount, getToShipCount } from "@/lib/queries/admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { OrderAlertsListener } from "@/components/admin/orders/order-alerts";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await getMyProfile();

  // Must be signed in AND staff (owner/staff). Customers get bounced.
  if (!profile) redirect("/admin/login");
  if (!isStaff(profile)) redirect("/admin/login?denied=1");

  const [openInquiries, toShip, hiddenPages] = await Promise.all([
    can(profile, "manage_inquiries") ? getOpenInquiryCount() : 0,
    can(profile, "manage_orders") ? getToShipCount() : 0,
    getAdminHiddenPages(),
  ]);

  return (
    <AdminShell
      email={profile.fullName || profile.email || "admin"}
      role={profile.role}
      permissions={profile.permissions}
      hiddenPages={hiddenPages}
      badges={{ inbox: openInquiries, orders: toShip }}
    >
      {can(profile, "manage_orders") && <OrderAlertsListener />}
      {children}
    </AdminShell>
  );
}
