"use client";

import { useRouter } from "next/navigation";

/**
 * «Show done» is a switch, not two tabs: turning it on keeps the finished tasks
 * at the end of the same list. The state lives in the URL so the server decides
 * what to paint and the back button works. The base path decides which list the
 * switch belongs to: «My tasks» or one group.
 */
export function ShowDoneToggle({
  checked,
  label,
  basePath,
}: {
  checked: boolean;
  label: string;
  basePath: string;
}) {
  const router = useRouter();

  return (
    <label className="app-todo-switchline">
      <span className="app-todo-switch-label">{label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) =>
          router.push(event.target.checked ? `${basePath}?done=1` : basePath)
        }
      />
      <span className="app-todo-switch" aria-hidden="true" />
    </label>
  );
}
