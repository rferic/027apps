"use client";

import { useState, useTransition } from "react";
import {
  removeDeviceAction,
  revokeConnectionAction,
  revokeOtherSessionsAction,
} from "./actions";

/**
 * A button that runs one settings action and reports its failure. It exists
 * because the actions take arguments (a device or connection id); a plain
 * `<form>` cannot carry one without a hidden field, and this keeps the row a
 * real button.
 */
export function SettingsActionButton({
  action,
  deviceId,
  connectionId,
  label,
  failedLabel,
  variant = "primary",
  pendingLabel,
}: {
  action: "remove-device" | "sign-out-others" | "revoke-connection";
  deviceId?: string;
  connectionId?: string;
  label: string;
  failedLabel: string;
  variant?: "primary" | "ghost";
  pendingLabel?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  async function runAction(): Promise<{ ok: boolean }> {
    if (action === "remove-device" && deviceId) return removeDeviceAction(deviceId);
    if (action === "revoke-connection" && connectionId) {
      return revokeConnectionAction(connectionId);
    }
    return revokeOtherSessionsAction();
  }

  function run() {
    setFailed(false);
    startTransition(async () => {
      const result = await runAction();
      if (!result.ok) setFailed(true);
    });
  }

  return (
    <div className="app-settings-action">
      <button
        type="button"
        className={`app-btn ${variant === "primary" ? "app-btn--primary" : "app-btn--ghost"}`}
        onClick={run}
        disabled={
          pending ||
          (action === "remove-device" && !deviceId) ||
          (action === "revoke-connection" && !connectionId)
        }
      >
        {pending && pendingLabel ? pendingLabel : label}
      </button>
      {failed ? (
        <p role="alert" className="app-settings-error">
          {failedLabel}
        </p>
      ) : null}
    </div>
  );
}
