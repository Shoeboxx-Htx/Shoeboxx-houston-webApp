export default function ShopLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6 h-10 w-40 animate-pulse rounded bg-card" />
      <div className="mb-6 flex gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-8 w-24 animate-pulse rounded-full bg-card" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-border/60 bg-card/40 p-2">
            <div className="aspect-square animate-pulse rounded-lg bg-card" />
            <div className="mt-3 space-y-2 px-1 pb-1">
              <div className="h-3 w-1/2 animate-pulse rounded bg-card" />
              <div className="h-4 w-3/4 animate-pulse rounded bg-card" />
              <div className="h-5 w-1/3 animate-pulse rounded bg-card" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
