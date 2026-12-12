"use client";

import type { ReactNode } from "react";
import { inviteAppScheme } from "@/lib/invite-variant";

/**
 * The app's open link. It carries a host (`open`): the Android manifest
 * registers hosts, not a bare scheme, so `zero27apps://` alone resolves to no
 * intent-filter and never opens the installed app.
 *
 * The href is the production scheme, so it also works without JavaScript. A
 * plain-HTTP instance is the debug build, whose `-dev` scheme is exclusive and
 * cannot be intercepted by the stable app, so the click resolves the scheme
 * from the page protocol the same way the invitation page does.
 */
export const ANDROID_APP_DEEP_LINK = "zero27apps://open";

export function AndroidAppLink({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      className={className}
      href={ANDROID_APP_DEEP_LINK}
      onClick={(event) => {
        event.preventDefault();
        window.location.href = `${inviteAppScheme(window.location.protocol)}://open`;
      }}
    >
      {children}
    </a>
  );
}
