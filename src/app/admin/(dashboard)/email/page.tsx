import { getEmailAdminData } from "@/lib/queries/admin";
import { requirePermission } from "@/lib/auth/profile";
import { EmailManager } from "@/components/admin/email-manager";
import { getShopSettings } from "@/lib/shop-settings";
import { getPostalAddress } from "@/lib/email/unsubscribe";

export const dynamic = "force-dynamic";

export default async function AdminEmailPage() {
  await requirePermission("manage_email");
  const data = await getEmailAdminData();

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">
          Email
        </h1>
        <p className="text-sm text-muted-foreground">
          Blast new releases, drops, and deals to your lists.
        </p>
      </div>
      <EmailManager data={data} hasPostalAddress={!!getPostalAddress(await getShopSettings())} />
    </div>
  );
}
