"use client";

import { useEffect } from "react";
import { syncPwaSessionUser } from "@/lib/pwa/cache-purge";

/**
 * Renders nothing. It runs on the pages that already resolve the session (the
 * `/app` tabs layout with the member id, `/login` with none) and purges the
 * origin's cache storage when the signed-in user changes or the session ends.
 * It is not mounted in the `/app` root layout: `/app/offline` must render
 * without a session, and a client-only effect cannot guard a server render.
 */
export function PwaSessionCacheGuard({ userId }: { userId: string | null }) {
  useEffect(() => {
    void syncPwaSessionUser(userId);
  }, [userId]);

  return null;
}
