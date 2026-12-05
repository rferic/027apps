export default function BackupsLoading() {
  return (
    <div className="space-y-3" aria-busy="true">
      <div className="h-11 w-full animate-pulse rounded-card bg-muted" />
      <div className="h-40 w-full animate-pulse rounded-card bg-muted" />
    </div>
  );
}
