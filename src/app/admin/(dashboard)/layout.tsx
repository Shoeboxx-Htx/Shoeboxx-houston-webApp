import { redirect } from "next/navigation";
import { getMyProfile, isStaff } from "@/lib/auth/profile";
import { AdminShell } from "@/components/admin/admin-shell";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await getMyProfile();

  // Must be signed in AND staff (owner/staff). Customers get bounced.
  if (!profile) redirect("/admin/login");
  if (!isStaff(profile)) redirect("/admin/login?denied=1");

  return (
    <AdminShell
      email={profile.email ?? "admin"}
      role={profile.role}
      permissions={profile.permissions}
    >
      {children}
    </AdminShell>
  );
}
