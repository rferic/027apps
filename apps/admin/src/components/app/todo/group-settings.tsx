"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import {
  addMemberAction,
  deleteGroupAction,
  leaveGroupAction,
  removeMemberAction,
  searchCandidatesAction,
  updateGroupAction,
  type CandidateResult,
  type GroupState,
} from "@/app/app/todo/actions";
import {
  EmojiPalette,
  type EmojiLabels,
} from "@/components/app/owe-no/emoji-palette";
import type { MemberCandidate } from "@027apps/todo/domain/groups.js";

import { ActionRow, DialogActions } from "@/components/ui/action-dock";

const INITIAL_GROUP: GroupState = { status: "idle" };

type Period = "infinite" | "weekly" | "monthly" | "yearly";

export interface GroupSettingsLabels {
  name: string;
  power: string;
  off: string;
  season: string;
  endless: string;
  weekly: string;
  monthly: string;
  yearly: string;
  save: string;
  saved: string;
  failed: string;
  notAllowed: string;
  lastOwner: string;
}

function failureText(state: GroupState, labels: GroupSettingsLabels): string {
  if (state.failure === "not_allowed") return labels.notAllowed;
  if (state.failure === "last_owner") return labels.lastOwner;
  return labels.failed;
}

/** Rename, the power switch and its season: the owner's half of the settings. */
export function GroupSettingsForm({
  groupId,
  name: initialName,
  powerEnabled: initialPower,
  powerPeriod: initialPeriod,
  labels,
  emoji,
}: {
  groupId: string;
  name: string;
  powerEnabled: boolean;
  powerPeriod: Period;
  labels: GroupSettingsLabels;
  emoji: EmojiLabels;
}) {
  const [state, formAction, pending] = useActionState(updateGroupAction, INITIAL_GROUP);
  const [name, setName] = useState(initialName);
  const [power, setPower] = useState(initialPower);
  const [period, setPeriod] = useState(initialPeriod);
  const input = useRef<HTMLInputElement>(null);

  function insertEmoji(character: string) {
    const field = input.current;
    if (field === null) {
      setName((current) => current + character);
      return;
    }
    const start = field.selectionStart ?? name.length;
    const end = field.selectionEnd ?? name.length;
    setName(`${name.slice(0, start)}${character}${name.slice(end)}`);
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + character.length, start + character.length);
    });
  }

  return (
    <form action={formAction} className="app-todo-form">
      <input type="hidden" name="group" value={groupId} />
      <div className="app-field">
        <label className="app-field-label" htmlFor="todo-list-name">
          {labels.name}
        </label>
        <span className="app-title-row">
          <input
            ref={input}
            id="todo-list-name"
            name="name"
            className="app-input"
            type="text"
            required
            maxLength={120}
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <EmojiPalette labels={emoji} onPick={insertEmoji} />
        </span>
      </div>

      <label className="app-todo-switchline">
        <span className="app-todo-switch-label">{labels.power}</span>
        <input
          type="checkbox"
          name="power_enabled"
          checked={power}
          onChange={(event) => setPower(event.target.checked)}
        />
        <span className="app-todo-switch" aria-hidden="true" />
      </label>

      {power ? (
        <label className="app-field">
          <span className="app-field-label">{labels.season}</span>
          <select
            name="power_period"
            className="app-input"
            value={period}
            onChange={(event) =>
              setPeriod(event.target.value as Period)
            }
          >
            <option value="infinite">{labels.endless}</option>
            <option value="weekly">{labels.weekly}</option>
            <option value="monthly">{labels.monthly}</option>
            <option value="yearly">{labels.yearly}</option>
          </select>
        </label>
      ) : (
        <input type="hidden" name="power_period" value="infinite" />
      )}

      {state.status === "success" ? (
        <p role="status" className="app-form-note">
          {labels.saved}
        </p>
      ) : null}
      {state.status === "error" ? (
        <p role="alert" className="app-form-error">
          {failureText(state, labels)}
        </p>
      ) : null}

      <ActionRow>
        <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
          {labels.save}
        </button>
      </ActionRow>
    </form>
  );
}

/** The bin beside a member: the owner removes them, their tasks go free. */
export function RemoveMemberForm({
  groupId,
  userId,
  removeLabel,
  failed,
}: {
  groupId: string;
  userId: string;
  removeLabel: string;
  failed: string;
}) {
  const [state, formAction, pending] = useActionState(removeMemberAction, INITIAL_GROUP);

  return (
    <form action={formAction} className="app-todo-member-remove">
      <input type="hidden" name="group" value={groupId} />
      <input type="hidden" name="user" value={userId} />
      {state.status === "error" ? (
        <span role="alert" className="app-form-error">
          {failed}
        </span>
      ) : null}
      <button
        type="submit"
        className="app-icon-button"
        aria-label={removeLabel}
        disabled={pending}
      >
        ✕
      </button>
    </form>
  );
}

export interface MemberSearchLabels {  addMember: string;
  search: string;
  hint: string;
  searching: string;
  ownerOnly: string;
  empty: string;
  failed: string;
  add: string;
  addFailed: string;
}

function AddMemberForm({
  groupId,
  candidate,
  labels,
}: {
  groupId: string;
  candidate: MemberCandidate;
  labels: MemberSearchLabels;
}) {
  const [state, formAction, pending] = useActionState(addMemberAction, INITIAL_GROUP);

  return (
    <form action={formAction} className="app-todo-member-add">
      <input type="hidden" name="group" value={groupId} />
      <input type="hidden" name="user" value={candidate.id} />
      <span className="app-todo-member-name">
        {candidate.displayName || candidate.id.slice(0, 8)}
      </span>
      {state.status === "error" ? (
        <span role="alert" className="app-form-error">
          {labels.addFailed}
        </span>
      ) : null}
      <button type="submit" className="app-btn app-btn--ghost" disabled={pending}>
        {labels.add}
      </button>
    </form>
  );
}

/**
 * The owner's people picker. It asks the server once the fragment has two
 * letters — the domain refuses anything shorter — and paints what came back:
 * an owner-only refusal, a failure or the names that may still join.
 */
export function MemberSearch({
  groupId,
  labels,
}: {
  groupId: string;
  labels: MemberSearchLabels;
}) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<CandidateResult | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const fragment = query.trim();
    if (fragment.length < 2) return;
    const timer = setTimeout(() => {
      startTransition(async () => {
        setResult(await searchCandidatesAction(groupId, fragment));
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [query, groupId]);

  return (
    <div className="app-todo-membersearch">
      <label className="app-field">
        <span className="app-field-label">{labels.search}</span>
        <input
          className="app-input"
          type="search"
          autoComplete="off"
          maxLength={80}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>

      {query.trim().length < 2 ? (
        <p className="app-todo-hint">{labels.hint}</p>
      ) : result === null || pending ? (
        <p className="app-todo-hint">{labels.searching}</p>
      ) : result.status === "denied" ? (
        <p className="app-todo-hint">{labels.ownerOnly}</p>
      ) : result.status === "failed" || result.status === "invalid" ? (
        <p role="alert" className="app-form-error">
          {labels.failed}
        </p>
      ) : result.candidates.length === 0 ? (
        <p className="app-todo-hint">{labels.empty}</p>
      ) : (
        <ul role="list" className="app-todo-memberlist">
          {result.candidates.map((candidate) => (
            <li key={candidate.id}>
              <AddMemberForm groupId={groupId} candidate={candidate} labels={labels} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export interface GroupDangerLabels {
  delete: string;
  deleteConfirm: string;
  leave: string;
  leaveConfirm: string;
  cancel: string;
  failed: string;
  notAllowed: string;
  lastOwner: string;
}

function dangerText(state: GroupState, labels: GroupDangerLabels): string {
  if (state.failure === "not_allowed") return labels.notAllowed;
  if (state.failure === "last_owner") return labels.lastOwner;
  return labels.failed;
}

/**
 * The way out lives apart and in red: the owner deletes the list, everybody
 * else leaves it. Both ask first; the domain's answer is what the copy shows.
 */
export function GroupDanger({
  groupId,
  isOwner,
  labels,
}: {
  groupId: string;
  isOwner: boolean;
  labels: GroupDangerLabels;
}) {
  const [deleteState, deleteAction, deleting] = useActionState(
    deleteGroupAction,
    INITIAL_GROUP,
  );
  const [leaveState, leaveAction, leaving] = useActionState(leaveGroupAction, INITIAL_GROUP);
  const [confirming, setConfirming] = useState(false);
  const state = isOwner ? deleteState : leaveState;

  return (
    <div className="app-todo-danger">
      {confirming ? (
        <div role="alertdialog" aria-label={isOwner ? labels.deleteConfirm : labels.leaveConfirm}>
          <p className="app-todo-confirm-text">
            {isOwner ? labels.deleteConfirm : labels.leaveConfirm}
          </p>
          <DialogActions>
            <button
              type="button"
              className="app-btn app-btn--text"
              onClick={() => setConfirming(false)}
            >
              {labels.cancel}
            </button>
            <form action={isOwner ? deleteAction : leaveAction}>
              <input type="hidden" name="group" value={groupId} />
              <button type="submit" className="app-btn app-btn--danger" disabled={deleting || leaving}>
                {isOwner ? labels.delete : labels.leave}
              </button>
            </form>
          </DialogActions>
        </div>
      ) : (
        <ActionRow>
          <button
            type="button"
            className="app-btn app-btn--danger-soft"
            aria-haspopup="dialog"
            onClick={() => setConfirming(true)}
          >
            {isOwner ? labels.delete : labels.leave}
          </button>
        </ActionRow>
      )}
      {state.status === "error" ? (
        <p role="alert" className="app-form-error">
          {dangerText(state, labels)}
        </p>
      ) : null}
    </div>
  );
}
