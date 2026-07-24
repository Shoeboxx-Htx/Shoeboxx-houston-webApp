import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-28 text-center">
      <p className="font-display text-7xl uppercase leading-none text-metallic sm:text-8xl">
        404
      </p>
      <h1 className="mt-4 font-display text-2xl uppercase text-foreground">
        Laced up wrong
      </h1>
      <p className="mt-3 max-w-sm text-muted-foreground">
        This page isn&rsquo;t on the shelf. It may have sold, moved, or never
        existed. Let&rsquo;s get you back to the good stuff.
      </p>
      <Link
        href="/shop"
        className="mt-8 rounded-md bg-metallic px-6 py-3 font-display text-sm uppercase tracking-widest text-black hover:opacity-90"
      >
        Back to the shop
      </Link>
    </div>
  );
}
