/**
 * The four app states, as presentational components: loading, empty, error and
 * offline. They carry no data by construction — the offline view only explains
 * what is missing, so nothing is invented when the network is gone.
 */

export function LoadingState({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" className="app-state app-state--loading">
      <span className="app-state-text">{label}</span>
    </div>
  );
}

export function EmptyState({ title, message }: { title?: string; message: string }) {
  return (
    <div className="app-state app-state--empty">
      {title ? <p className="app-state-title">{title}</p> : null}
      <p className="app-state-text">{message}</p>
    </div>
  );
}

export function ErrorState({
  title,
  message,
  retryLabel,
  onRetry,
}: {
  title: string;
  message: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="app-state app-state--error">
      <p className="app-state-title">{title}</p>
      <p className="app-state-text">{message}</p>
      <button type="button" onClick={onRetry} className="app-retry">
        {retryLabel}
      </button>
    </div>
  );
}

export function OfflineState({
  title,
  message,
  retryLabel,
  retryHref,
}: {
  title: string;
  message: string;
  retryLabel: string;
  retryHref: string;
}) {
  return (
    <div className="app-state app-state--offline">
      <p className="app-brand">027Apps</p>
      <p className="app-state-title">{title}</p>
      <p className="app-state-text">{message}</p>
      <a href={retryHref} className="app-retry">
        {retryLabel}
      </a>
    </div>
  );
}

/** Compact banner shown above the shell while the browser reports offline. */
export function OfflineNotice({ title, message }: { title: string; message: string }) {
  return (
    <div role="status" className="app-offline-notice">
      <span className="app-offline-notice-title">{title}</span>
      <span className="app-offline-notice-text">{message}</span>
    </div>
  );
}
