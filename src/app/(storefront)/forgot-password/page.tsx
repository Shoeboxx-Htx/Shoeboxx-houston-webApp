import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/account/password-forms";

export const metadata: Metadata = {
  title: "Reset password",
  robots: { index: false },
};

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const { from } = await searchParams;
  const backHref = from === "admin" ? "/admin/login" : "/account";

  return (
    <div className="mx-auto max-w-md px-4 py-20">
      <h1 className="mb-2 text-center font-display text-3xl uppercase text-foreground">
        Forgot password
      </h1>
      <p className="mb-8 text-center text-sm text-muted-foreground">
        Enter the email you sign in with and we&rsquo;ll send you a link to choose a new
        password.
      </p>
      <ForgotPasswordForm backHref={backHref} />
    </div>
  );
}
