import { Wordmark } from "@/components/brand/wordmark";
import { LoginForm } from "@/components/admin/login-form";

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string; denied?: string }>;
}) {
  const { redirect, denied } = await searchParams;

  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="rounded-lg bg-[#0a0a0a] px-5 py-4">
            <Wordmark className="text-3xl" onDark />
          </div>
          <h1 className="mt-6 font-display text-xl uppercase tracking-widest text-foreground">
            Admin
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Sign in to manage inventory
          </p>
        </div>
        {denied && (
          <p className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-center text-sm text-destructive">
            That account doesn&rsquo;t have admin access.
          </p>
        )}
        <LoginForm redirectTo={redirect} />
      </div>
    </div>
  );
}
