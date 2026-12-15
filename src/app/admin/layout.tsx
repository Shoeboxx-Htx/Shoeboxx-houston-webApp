import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
  // Installable admin app (order alerts with push): Add to Home Screen.
  manifest: "/admin/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Admin", statusBarStyle: "black-translucent" },
  icons: { apple: "/pwa-icon/180" },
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
