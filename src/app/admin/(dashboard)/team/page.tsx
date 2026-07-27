import { redirect } from "next/navigation";
import { getMyProfile, isOwner } from "@/lib/auth/profile";
import { getStaff } from "@/lib/queries/admin";
import { TeamManager } from "@/components/admin/team-manager";

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const profile = await getMyProfile();
  if (!isOwner(profile)) redirect("/admin");

  const staff = await getStaff();
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">
          Team
        </h1>
        <p className="text-sm text-muted-foreground">
          Create staff accounts and set exactly what each person can do.
        </p>
      </div>
      <TeamManager staff={staff} currentUserId={profile!.id} />
    </div>
  );
}
