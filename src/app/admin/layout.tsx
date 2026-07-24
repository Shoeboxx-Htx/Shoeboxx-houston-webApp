import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

/** Root admin wrapper — applies the light utilitarian admin theme. */
export default function AdminRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="admin-theme min-h-dvh bg-background text-foreground">
      {children}
    </div>
  );
}
