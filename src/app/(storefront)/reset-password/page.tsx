import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/account/password-forms";
import { getMyProfile } from "@/lib/auth/profile";

export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false },
  // The URL carries a one-time token — never leak it to other sites.
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

/**
 * Reached from the emailed reset link (?token_hash=…) or from "Change
 * password" while signed in. The token is NOT verified on load — only when the
 * form is submitted — so link-scanning email providers can't burn it.
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string }>;
}) {
  const { token_hash } = await searchParams;
  const tokenHash =
    token_hash && /^[A-Za-z0-9_-]{10,200}$/.test(token_hash) ? token_hash : undefined;
  const profile = tokenHash ? null : await getMyProfile();

  if (!tokenHash && !profile) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="mb-2 font-display text-3xl uppercase text-foreground">Link expired</h1>
        <p className="mb-8 text-sm text-muted-foreground">
          This reset link is missing or no longer valid. Request a fresh one — it only takes a
          second.
        </p>
        <Link
          href="/forgot-password"
          className="inline-block rounded-md bg-metallic px-6 py-3 font-display text-sm uppercase tracking-widest text-black hover:opacity-90"
        >
          Send a new link
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 py-20">
      <h1 className="mb-2 text-center font-display text-3xl uppercase text-foreground">
        {tokenHash ? "Choose a new password" : "Change password"}
      </h1>
      <p className="mb-8 text-center text-sm text-muted-foreground">
        {tokenHash
          ? "Pick something you haven't used here before. You'll be signed in when you save."
          : `Signed in as ${profile?.email ?? "you"}.`}
      </p>
      <ResetPasswordForm tokenHash={tokenHash} />
    </div>
  );
}
