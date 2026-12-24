"use client";

import { useEffect } from "react";

/**
 * Warns before losing unsaved form changes: the browser asks on reload or
 * navigation (`beforeunload`) and in-app cancel links call `confirmLeave()`
 * before navigating away. Clean forms behave exactly as before.
 */
export function useUnsavedChanges(dirty: boolean, message: string) {
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = message;
      return message;
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty, message]);

  return () => {
    if (!dirty) return true;
    if (typeof window === "undefined") return false;
    return window.confirm(message);
  };
}
