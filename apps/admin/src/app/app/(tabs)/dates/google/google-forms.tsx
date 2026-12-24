"use client";

import { useActionState, useRef, useState, type FormEvent } from "react";
import { useFormStatus } from "react-dom";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

/** Submit button that disables and announces the in-flight label. */
export function SubmitButton({
  label,
  pendingLabel,
  className = "app-btn app-btn--primary",
}: {
  label: string;
  pendingLabel: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      disabled={pending}
      aria-busy={pending || undefined}
    >
      {pending ? pendingLabel : label}
    </button>
  );
}

interface CalendarOption {
  id: string;
  label: string;
}

/**
 * Disconnect form: asks for confirmation before revoking Google access and
 * keeps the ghost trigger and a pending label while the action runs.
 */
export function DisconnectForm({
  action,
  labels,
}: {
  action: () => Promise<void>;
  labels: {
    disconnect: string;
    disconnecting: string;
    confirmTitle: string;
    confirmBody: string;
    cancel: string;
  };
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const bypass = useRef(false);
  const [, formAction, pending] = useActionState(
    async () => {
      await action();
      return undefined;
    },
    undefined,
  );

  return (
    <>
      <form
        ref={formRef}
        action={formAction}
        data-google-disconnect-form="true"
        onSubmit={(event) => {
          if (!bypass.current) {
            event.preventDefault();
            setOpen(true);
            return;
          }
          bypass.current = false;
        }}
      >
        <button
          type="submit"
          className="app-btn app-btn--ghost"
          disabled={pending}
          aria-busy={pending || undefined}
        >
          {pending ? labels.disconnecting : labels.disconnect}
        </button>
      </form>
      <ConfirmDialog
        open={open}
        title={labels.confirmTitle}
        confirmLabel={labels.disconnect}
        cancelLabel={labels.cancel}
        pending={pending}
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          bypass.current = true;
          setOpen(false);
          formRef.current?.requestSubmit();
        }}
      >
        <p>{labels.confirmBody}</p>
      </ConfirmDialog>
    </>
  );
}

/**
 * Default calendar form: warns before the select, asks for confirmation when
 * the chosen calendar differs from the current one (changing it archives
 * imported events and resets the import), and disables while saving.
 */
export function CalendarSelectForm({
  action,
  initialId,
  options,
  labels,
}: {
  action: (formData: FormData) => Promise<void>;
  initialId: string;
  options: readonly CalendarOption[];
  labels: {
    selectLabel: string;
    warning: string;
    save: string;
    saving: string;
    confirmTitle: string;
    cancel: string;
  };
}) {
  const [selected, setSelected] = useState(initialId);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const bypass = useRef(false);
  const [, formAction, pending] = useActionState(
    async (_previous: undefined, formData: FormData) => {
      await action(formData);
      return undefined;
    },
    undefined,
  );

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (selected !== initialId && !bypass.current) {
      event.preventDefault();
      setConfirmOpen(true);
      return;
    }
    bypass.current = false;
  }

  return (
    <>
      <p className="app-settings-muted" data-google-calendar-warning="true">
        {labels.warning}
      </p>
      <form
        action={formAction}
        onSubmit={onSubmit}
        className="app-dates-google-form"
        data-google-calendar-form="true"
      >
        <label className="app-settings-name" htmlFor="dates-google-calendar">
          {labels.selectLabel}
        </label>
        <select
          id="dates-google-calendar"
          name="calendarId"
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
          className="app-dates-google-select"
        >
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
        <div className="action-row">
          <button
            type="submit"
            className="app-btn app-btn--primary"
            disabled={pending}
            aria-busy={pending || undefined}
          >
            {pending ? labels.saving : labels.save}
          </button>
        </div>
      </form>
      <ConfirmDialog
        open={confirmOpen}
        title={labels.confirmTitle}
        confirmLabel={labels.save}
        cancelLabel={labels.cancel}
        pending={pending}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          bypass.current = true;
          setConfirmOpen(false);
          const form = document.querySelector<HTMLFormElement>(
            '[data-google-calendar-form="true"]',
          );
          form?.requestSubmit();
        }}
      >
        <p>{labels.warning}</p>
      </ConfirmDialog>
    </>
  );
}
