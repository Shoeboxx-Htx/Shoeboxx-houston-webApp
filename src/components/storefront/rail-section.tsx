import Link from "next/link";

/** A home-page row: plain title on the left, an optional "Shop" link on the right. */
export function RailSection({
  title,
  href,
  linkLabel = "Shop",
  children,
}: {
  title: string;
  href?: string;
  linkLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-10">
      <div className="mb-5 flex items-end justify-between gap-4">
        <h2 className="text-2xl font-medium tracking-tight text-foreground">{title}</h2>
        {href && (
          <Link
            href={href}
            className="shrink-0 text-[15px] font-medium text-foreground underline-offset-4 hover:underline"
          >
            {linkLabel}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
