export function SkeletonGrid({ count = 10 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="relative aspect-3/4 overflow-hidden rounded-2xl border border-white/6 skeleton-shimmer"
        >
          <div className="absolute right-2.5 top-2.5 h-5 w-12 rounded-full bg-black/35" />
          <div className="absolute inset-x-3 bottom-3 space-y-2">
            <div className="h-4 w-2/3 rounded-md bg-white/10" />
            <div className="h-3 w-full rounded-md bg-white/5" />
            <div className="h-3 w-4/5 rounded-md bg-white/5" />
          </div>
        </div>
      ))}
    </div>
  );
}
