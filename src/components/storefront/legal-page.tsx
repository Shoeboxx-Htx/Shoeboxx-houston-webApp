import Link from "next/link";

export interface LegalSection {
  id: string;
  title: string;
  body: React.ReactNode;
}

/**
 * Shared layout for the Privacy Policy and Terms of Sale: title, last-updated
 * date, a jump list, and readable prose (no typography plugin needed).
 */
export function LegalPage({
  title,
  lastUpdated,
  intro,
  sections,
  related,
}: {
  title: string;
  lastUpdated: string;
  intro: React.ReactNode;
  sections: LegalSection[];
  related: { href: string; label: string };
}) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:py-20">
      <header className="mb-10 border-b border-border/60 pb-8">
        <h1 className="font-display text-4xl uppercase leading-none text-foreground sm:text-5xl">
          {title}
        </h1>
        <p className="mt-3 text-xs uppercase tracking-widest text-muted-foreground">
          Last updated {lastUpdated}
        </p>
        <div className="mt-6 text-base leading-relaxed text-muted-foreground">{intro}</div>
      </header>

      <nav aria-label="On this page" className="mb-12 rounded-xl border border-border/60 bg-card/40 p-5">
        <p className="mb-3 font-display text-xs uppercase tracking-widest text-foreground">
          On this page
        </p>
        <ol className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          {sections.map((s, i) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="text-muted-foreground hover:text-gold">
                {i + 1}. {s.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="space-y-12">
        {sections.map((s, i) => (
          <section key={s.id} id={s.id} className="scroll-mt-24">
            <h2 className="mb-4 font-display text-xl uppercase tracking-wide text-foreground">
              {i + 1}. {s.title}
            </h2>
            <div className="space-y-4 text-[15px] leading-relaxed text-muted-foreground [&_a]:text-gold [&_a:hover]:underline [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
              {s.body}
            </div>
          </section>
        ))}
      </div>

      <p className="mt-16 border-t border-border/60 pt-6 text-sm text-muted-foreground">
        See also our{" "}
        <Link href={related.href} className="text-gold hover:underline">
          {related.label}
        </Link>
        .
      </p>
    </article>
  );
}
