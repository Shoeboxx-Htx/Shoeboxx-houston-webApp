import { getAdminInquiries } from "@/lib/queries/admin";
import { requirePermission } from "@/lib/auth/profile";
import { InquiryInbox } from "@/components/admin/inquiry-inbox";

export const dynamic = "force-dynamic";

export default async function AdminInquiriesPage() {
  await requirePermission("manage_inquiries");
  const inquiries = await getAdminInquiries();
  const open = inquiries.filter((i) => !i.handled).length;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">
          Inbox
        </h1>
        <p className="text-sm text-muted-foreground">
          Sell/trade offers and messages from the site · {open} open
        </p>
      </div>
      <InquiryInbox inquiries={inquiries} />
    </div>
  );
}
