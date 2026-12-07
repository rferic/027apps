/**
 * Revalidation when the app comes back to the foreground. The web client has no
 * websocket in this delivery (task 06 decision), so returning focus is the
 * moment the screen asks the server for fresh data. It only reads
 * `visibilitychange`; nothing subscribes to Supabase in the browser.
 */

export interface VisibilitySource {
  visibilityState: string;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
}

/**
 * Calls `refresh` when the document becomes visible. It returns an unsubscribe
 * so the effect can remove the listener without leaving one per navigation.
 */
export function refreshWhenVisible(
  source: VisibilitySource,
  refresh: () => void,
): () => void {
  const listener = () => {
    if (source.visibilityState === "visible") refresh();
  };
  source.addEventListener("visibilitychange", listener);
  return () => source.removeEventListener("visibilitychange", listener);
}
