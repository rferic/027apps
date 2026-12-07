"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { refreshWhenVisible } from "@/lib/app/visibility-refresh";

/**
 * No websocket in this delivery: when the PWA returns to the foreground, the
 * router re-renders the current route against the server. It is invisible and
 * carries no UI.
 */
export function FocusRefresh() {
  const router = useRouter();

  useEffect(() => {
    return refreshWhenVisible(document, () => router.refresh());
  }, [router]);

  return null;
}
