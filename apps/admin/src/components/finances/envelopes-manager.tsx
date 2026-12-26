"use client";

import { useRef, useState, type FormEvent } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import {
  ENVELOPE_COLOR_SLOTS,
  type EnvelopeColorSlot,
  type EnvelopeView,
} from "@027apps/finances/envelopes.js";
import { FailureAlert } from "@/components/finances/import-review";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, inputClass } from "@/components/ui/form";
import { Select } from "@/components/ui/select";
import { DialogActions } from "@/components/ui/action-dock";
import { capitalizeName } from "@/lib/name-case";
import {
  freshIdempotencyKey,
  requestCreateEnvelope,
  requestUpdateEnvelope,
  type FinancesFailure,
} from "@/lib/finances-client";

type Translate = (text: string, params?: Record<string, string | number>) => string;

export interface FinancesEnvelopesManagerProps {
  envelopes: EnvelopeView[];
  account: { id: string; name: string };
  canEdit?: boolean;
  messages: TranslationMap;
  locale: Locale;
}

function colorLabel(slot: EnvelopeColorSlot, tr: Translate): string {
  switch (slot) {
    case "teal":
      return tr("Teal");
    case "indigo":
      return tr("Indigo");
    case "violet":
      return tr("Violet");
    case "amber":
      return tr("Amber");
    case "rose":
      return tr("Rose");
    case "emerald":
      return tr("Emerald");
    case "sky":
      return tr("Sky");
    case "slate":
      return tr("Slate");
  }
}

function serverFieldError(failure: FinancesFailure, field: string): string | undefined {
  const raw = failure.details?.fieldErrors;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const value = (raw as Record<string, unknown>)[field];
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  if (typeof value === "string") return value;
  return undefined;
}

function sortEnvelopes(envelopes: EnvelopeView[], locale: string): EnvelopeView[] {
  return [...envelopes].sort((left, right) => left.name.localeCompare(right.name, locale));
}

/**
 * Envelopes manager for the panel: lists the group's report pots and creates
 * or edits them through the module REST API. Viewers see the list read-only.
 */
// The component owns the list, the create/edit dialog and its field errors.
// eslint-disable-next-line complexity
export function FinancesEnvelopesManager({
  envelopes: initialEnvelopes,
  account,
  canEdit = true,
  messages,
  locale,
}: FinancesEnvelopesManagerProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const [envelopes, setEnvelopes] = useState<EnvelopeView[]>(() =>
    sortEnvelopes(initialEnvelopes, locale),
  );
  const [failure, setFailure] = useState<FinancesFailure | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<EnvelopeView | null>(null);
  const [name, setName] = useState("");
  const [colorSlot, setColorSlot] = useState<EnvelopeColorSlot>("teal");
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const formRef = useRef<HTMLDialogElement>(null);

  function openCreate() {
    setFailure(null);
    setNotice(null);
    setEditing(null);
    setName("");
    setColorSlot("teal");
    setNameError(undefined);
    formRef.current?.showModal();
  }

  function openEdit(envelope: EnvelopeView) {
    setFailure(null);
    setNotice(null);
    setEditing(envelope);
    setName(envelope.name);
    setColorSlot(envelope.color_slot);
    setNameError(undefined);
    formRef.current?.showModal();
  }

  function closeForm() {
    setFailure(null);
    setNameError(undefined);
    formRef.current?.close();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedName = capitalizeName(name);
    setName(normalizedName);
    if (normalizedName === "") {
      setNameError(tr("Name is required"));
      return;
    }
    setBusy(true);
    setFailure(null);
    setNameError(undefined);
    const result = editing
      ? await requestUpdateEnvelope(
          editing.id,
          { name: normalizedName, color_slot: colorSlot },
          freshIdempotencyKey(),
        )
      : await requestCreateEnvelope(
          { account_id: account.id, name: normalizedName, color_slot: colorSlot },
          freshIdempotencyKey(),
        );
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      const fieldMessage = serverFieldError(result.failure, "name");
      if (fieldMessage) setNameError(fieldMessage);
      return;
    }
    const saved = result.value;
    setEnvelopes((current) =>
      sortEnvelopes(
        editing
          ? current.map((envelope) => (envelope.id === saved.id ? saved : envelope))
          : [...current, saved],
        locale,
      ),
    );
    setNotice(tr("Envelope saved."));
    formRef.current?.close();
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="finances-envelopes-list-title" className="text-sm font-bold">
          {tr("Envelopes")}
        </h2>
        {canEdit ? (
          <Button
            type="button"
            className="min-h-11"
            data-testid="finances-new-envelope"
            onClick={openCreate}
          >
            {tr("New envelope")}
          </Button>
        ) : null}
      </div>

      {notice ? (
        <p role="status" className="rounded-control border border-border bg-muted px-3 py-2 text-xs">
          {notice}
        </p>
      ) : null}
      {envelopes.length === 0 ? (
        <p role="status" className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
          {tr("No envelopes yet.")}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-card border border-border bg-surface p-3">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">{tr("Envelopes")}</caption>
            <thead className="text-[11px] uppercase text-muted-foreground">
              <tr>
                <th scope="col" className="px-2 py-2">{tr("Name")}</th>
                <th scope="col" className="px-2 py-2">{tr("Colour")}</th>
                {canEdit ? (
                  <th scope="col" className="px-2 py-2">{tr("Actions")}</th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {envelopes.map((envelope) => (
                <tr
                  key={envelope.id}
                  data-testid={`finances-envelope-${envelope.id}`}
                  className="border-t border-border align-top"
                >
                  <td className="px-2 py-2 font-semibold">{envelope.name}</td>
                  <td className="px-2 py-2">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        data-color-slot={envelope.color_slot}
                        className={`fin-slot-dot fin-slot-${envelope.color_slot} inline-block h-3 w-3 rounded-full`}
                      />
                      <span>{colorLabel(envelope.color_slot, tr)}</span>
                    </span>
                  </td>
                  {canEdit ? (
                    <td className="px-2 py-2">
                      <Button
                        type="button"
                        variant="secondary"
                        className="min-h-11"
                        data-testid={`finances-edit-envelope-${envelope.id}`}
                        disabled={busy}
                        onClick={() => openEdit(envelope)}
                      >
                        {tr("Edit")}
                      </Button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog ref={formRef} labelledBy="finances-envelope-form-title" onClose={() => setFailure(null)}>
        <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
          <h2 id="finances-envelope-form-title" className="text-sm font-bold">
            {editing ? tr("Edit envelope") : tr("New envelope")}
          </h2>
          <FormField
            id="finances-envelope-name"
            label={tr("Name")}
            error={nameError}
            errorId="finances-envelope-name-error"
          >
            <input
              id="finances-envelope-name"
              className={inputClass}
              value={name}
              maxLength={60}
              required
              autoCapitalize="words"
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? "finances-envelope-name-error" : undefined}
              onBlur={(event) => setName(capitalizeName(event.target.value))}
              onChange={(event) => {
                setName(event.target.value);
                if (nameError) setNameError(undefined);
              }}
            />
          </FormField>
          <FormField id="finances-envelope-color" label={tr("Colour")}>
            <Select
              id="finances-envelope-color"
              value={colorSlot}
              onChange={(event) => setColorSlot(event.target.value as EnvelopeColorSlot)}
            >
              {ENVELOPE_COLOR_SLOTS.map((slot) => (
                <option key={slot} value={slot}>
                  {colorLabel(slot, tr)}
                </option>
              ))}
            </Select>
          </FormField>
          {failure ? <FailureAlert failure={failure} messages={messages} /> : null}
          <DialogActions>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              onClick={closeForm}
              disabled={busy}
            >
              {tr("Cancel")}
            </Button>
            <Button type="submit" className="min-h-11" disabled={busy} aria-busy={busy}>
              {busy ? tr("Saving…") : editing ? tr("Save changes") : tr("Create envelope")}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </div>
  );
}
