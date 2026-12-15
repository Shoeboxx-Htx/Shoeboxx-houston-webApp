export default function ShopLoading() {
  return (
    <div className="mx-auto max-w-[1440px] px-4 pt-6 sm:px-6 lg:px-10">
      <div className="mb-5 h-8 w-48 animate-pulse rounded bg-card" />
      <div className="mb-6 flex gap-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-9 w-24 animate-pulse rounded-full bg-card" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i}>
            <div className="aspect-square animate-pulse rounded-md bg-card" />
            <div className="mt-3 space-y-2">
              <div className="h-4 w-3/4 animate-pulse rounded bg-card" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-card" />
              <div className="h-4 w-1/4 animate-pulse rounded bg-card" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
