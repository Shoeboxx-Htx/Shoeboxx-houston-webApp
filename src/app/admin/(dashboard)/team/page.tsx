import { redirect } from "next/navigation";
import { getMyProfile, isOwner } from "@/lib/auth/profile";
import { getAdminHiddenPages, getStaff } from "@/lib/queries/admin";
import { TeamManager } from "@/components/admin/team-manager";

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const profile = await getMyProfile();
  if (!isOwner(profile)) redirect("/admin");

  const [staff, hiddenPages] = await Promise.all([getStaff(), getAdminHiddenPages()]);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Team</h1>
        <p className="text-sm text-muted-foreground">
          Everyone who works the shop. Pick a starting point, then switch anything on or off. People only see the pages
          they can use.
        </p>
      </div>
      <TeamManager staff={staff} currentUserId={profile!.id} hiddenPages={hiddenPages} />
    </div>
  );
}
