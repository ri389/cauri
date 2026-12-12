/** Skeleton shown while a page loads (slow networks). */
export default function Loading() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Chargement">
      <div className="skeleton h-8 w-48" />
      <div className="card gap-3">
        <div className="skeleton h-5 w-40" />
        <div className="skeleton h-9 w-56" />
        <div className="skeleton h-3 w-full rounded-full" />
        <div className="skeleton h-12 w-full rounded-xl" />
      </div>
      <div className="card gap-3">
        <div className="skeleton h-5 w-32" />
        <div className="skeleton h-4 w-full" />
        <div className="skeleton h-4 w-3/4" />
      </div>
    </div>
  );
}
