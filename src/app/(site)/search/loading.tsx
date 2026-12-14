export default function SiteLoading() {
  return (
    <div className="container-page py-10" role="status" aria-label="Đang tải">
      <div className="skeleton h-8 w-56 rounded-lg" />
      <div className="skeleton mt-3 h-4 w-80 rounded" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={index} className="card overflow-hidden">
            <div className="skeleton aspect-[4/3]" />
            <div className="space-y-2 p-4">
              <div className="skeleton h-3 w-1/2 rounded" />
              <div className="skeleton h-5 w-4/5 rounded" />
              <div className="skeleton h-3 w-2/3 rounded" />
              <div className="skeleton mt-4 h-9 w-full rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
