export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl animate-pulse space-y-4" aria-label="Loading page">
      <div className="h-7 w-48 rounded bg-line" />
      <div className="h-4 w-80 rounded bg-line" />
      <div className="grid gap-3 pt-4 sm:grid-cols-2 xl:grid-cols-3">
        {[1, 2, 3, 4, 5, 6].map((item) => (
          <div key={item} className="h-28 rounded-xl bg-line" />
        ))}
      </div>
    </div>
  );
}
