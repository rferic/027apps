"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { refreshWhenVisible } from "@/lib/app/visibility-refresh";

/**
 * No websocket in this delivery (task 14 owns live updates): when the PWA
 * returns to the foreground, the router re-renders the current route against
 * the server. Invisible and data-free.
 */
export function FocusRefresh() {
  const router = useRouter();

  useEffect(() => {
    return refreshWhenVisible(document, () => router.refresh());
  }, [router]);

  return null;
}
