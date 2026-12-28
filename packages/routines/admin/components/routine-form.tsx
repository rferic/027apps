"use client";

import { useRef, useState } from "react";
import type { LocalizedRoutineCategory } from "../../src/catalogue";
import type { RoutineDetailView } from "../../src/resources/types";
import type { AlarmMode } from "../../src/types";
import { Select } from "./select";
import { RoutineGlyph } from "./category-chip";
import {
  RoutineParticipantPicker,
  type RoutineParticipantCandidate,
  type RoutineParticipantLabels,
} from "./participant-picker";
import type { RoutineFormLabels } from "../shared";

const INPUT =
  "min-h-11 w-full rounded-control border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const LABEL = "flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground";
const SECONDARY =
  "inline-flex min-h-11 items-center justify-center rounded-control border border-border bg-surface px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";
const PRIMARY =
  "inline-flex min-h-11 items-center justify-center rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";

interface TimeRow {
  id: number;
  value: string;
}

export interface RoutineFormProps {
  action: (formData: FormData) => void | Promise<void>;
  mode: "create" | "edit";
  routine?: RoutineDetailView;
  categories: readonly LocalizedRoutineCategory[];
  maxTimes: number;
  defaultStartDate: string;
  defaultAlarmMode: AlarmMode;
  candidates: readonly RoutineParticipantCandidate[];
  canManageParticipants: boolean;
  labels: RoutineFormLabels;
  cancelHref: string;
}

function Section({
  legend,
  children,
}: {
  legend: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2 rounded-card border border-border bg-surface p-3">
      <legend className="px-1 text-xs font-semibold">{legend}</legend>
      {children}
    </fieldset>
  );
}

function TimesEditor({
  initialTimes,
  maxTimes,
  labels,
}: {
  initialTimes: readonly string[];
  maxTimes: number;
  labels: RoutineFormLabels;
}) {
  const nextId = useRef(initialTimes.length);
  const [rows, setRows] = useState<TimeRow[]>(() =>
    initialTimes.length > 0
      ? initialTimes.map((value, index) => ({ id: index, value }))
      : [{ id: 0, value: "09:00" }],
  );

  function addRow() {
    setRows((current) => {
      if (current.length >= maxTimes) return current;
      const row: TimeRow = { id: nextId.current, value: "12:00" };
      nextId.current += 1;
      return [...current, row];
    });
  }

  function updateRow(id: number, value: string) {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, value } : row)));
  }

  function removeRow(id: number) {
    setRows((current) => (current.length > 1 ? current.filter((row) => row.id !== id) : current));
  }

  return (
    <Section legend={labels.times}>
      <div className="flex flex-col gap-2">
        {rows.map((row, index) => (
          <div key={row.id} className="flex flex-wrap items-end gap-2">
            <label className={`${LABEL} min-w-0 flex-1`}>
              {labels.timeN.replace("{n}", String(index + 1))}
              <input
                type="time"
                name="times"
                required
                value={row.value}
                onChange={(event) => updateRow(row.id, event.target.value)}
                className={INPUT}
              />
            </label>
            <button
              type="button"
              onClick={() => removeRow(row.id)}
              disabled={rows.length <= 1}
              aria-label={labels.removeTime}
              className={SECONDARY}
            >
              {labels.removeTime}
            </button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={addRow}
          disabled={rows.length >= maxTimes}
          className={SECONDARY}
        >
          {labels.addTime}
        </button>
        <span className="text-[11px] text-muted-foreground">{labels.maxTimesNote}</span>
      </div>
    </Section>
  );
}

function WeekdayToggles({
  selected,
  labels,
  onChange,
}: {
  selected: readonly number[];
  labels: RoutineFormLabels;
  onChange: (next: number[]) => void;
}) {
  function toggle(day: number) {
    onChange(
      selected.includes(day)
        ? selected.filter((value) => value !== day)
        : [...selected, day].sort((a, b) => a - b),
    );
  }
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-[11px] font-semibold text-muted-foreground">{labels.weekdays}</legend>
      <input type="hidden" name="weekdays_form" value="1" />
      <div className="flex flex-wrap gap-1.5">
        {labels.weekdayNames.map((name, index) => {
          const day = index + 1;
          const checked = selected.includes(day);
          return (
            <label
              key={day}
              className={`inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border px-3 text-xs font-semibold ${
                checked
                  ? "border-accent bg-accent text-accent-foreground"
                  : "border-border bg-surface text-foreground"
              }`}
            >
              <input
                type="checkbox"
                name="weekdays"
                value={day}
                checked={checked}
                onChange={() => toggle(day)}
                className="sr-only"
              />
              {name}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function CategoryChoices({
  categories,
  defaultValue,
  label,
}: {
  categories: readonly LocalizedRoutineCategory[];
  defaultValue: string;
  label: string;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="text-[11px] font-semibold text-muted-foreground">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {categories.map((category) => (
          <label key={category.key} className="dates-choice">
            <input
              type="radio"
              name="category"
              value={category.key}
              required
              defaultChecked={category.key === defaultValue}
              className="dates-choice-input"
            />
            <span
              className={`dates-chip dates-tone-${category.color}`}
              data-category-chip="true"
              data-category-color={category.color}
              data-category-icon={category.icon}
            >
              <span className="dates-chip-icon">
                <RoutineGlyph icon={category.icon} />
              </span>
              <span className="dates-chip-label">{category.label}</span>
              <span className="dates-choice-check" aria-hidden="true">
                ✓
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// The form keeps each control in its own small helper; its single render stays
// readable as the fieldset order of the mockup.
// eslint-disable-next-line complexity
export function RoutineForm({
  action,
  mode,
  routine,
  categories,
  maxTimes,
  defaultStartDate,
  defaultAlarmMode,
  candidates,
  canManageParticipants,
  labels,
  cancelHref,
}: RoutineFormProps) {
  const editing = mode === "edit" && routine !== undefined;
  const [weekdays, setWeekdays] = useState<number[]>(() => routine?.weekdays ?? [1, 2, 3, 4, 5, 6, 7]);
  const participantLabels: RoutineParticipantLabels = {
    participants: labels.participants,
    peopleWithAccess: labels.peopleWithAccess,
    noPeopleWithAccess: labels.noPeopleWithAccess,
    searchPeople: labels.searchPeople,
    noResults: labels.noResults,
    allSelected: labels.allSelected,
    selectedCount: labels.selectedCount,
    removePerson: labels.removePerson,
    creator: labels.creator,
  };

  return (
    <form
      action={action}
      data-routine-form="true"
      className="flex w-full flex-col gap-4 rounded-card border border-border bg-surface p-4"
    >
      {editing ? <input type="hidden" name="routine" value={routine.id} /> : null}
      <label className={LABEL}>
        {labels.title}
        <input
          type="text"
          name="title"
          required
          maxLength={120}
          defaultValue={routine?.title ?? ""}
          autoComplete="off"
          className={INPUT}
        />
      </label>

      <CategoryChoices
        categories={categories}
        defaultValue={routine?.category ?? "other"}
        label={labels.category}
      />

      <TimesEditor
        initialTimes={routine?.times ?? ["09:00"]}
        maxTimes={maxTimes}
        labels={labels}
      />

      <WeekdayToggles selected={weekdays} labels={labels} onChange={setWeekdays} />

      <div className="flex flex-wrap gap-2">
        <label className={`${LABEL} min-w-0 flex-1 basis-40`}>
          {labels.startDate}
          <input
            type="date"
            name="startDate"
            required
            defaultValue={routine?.startDate ?? defaultStartDate}
            className={INPUT}
          />
        </label>
        <label className={`${LABEL} min-w-0 flex-1 basis-40`}>
          {labels.endDateOptional}
          <input
            type="date"
            name="endDate"
            defaultValue={routine?.endDate ?? ""}
            aria-describedby="end-date-hint"
            className={INPUT}
          />
        </label>
      </div>
      <p id="end-date-hint" className="text-[11px] text-muted-foreground">
        {labels.endDateHint}
      </p>

      <label className={LABEL}>
        {labels.notes}
        <textarea
          name="notes"
          rows={3}
          maxLength={2000}
          defaultValue={routine?.notes ?? ""}
          className={`${INPUT} py-2`}
        />
      </label>

      <Section legend={labels.alarmSettings}>
        <label className={LABEL}>
          {labels.defaultAlarmMode}
          <Select name="defaultAlarmMode" defaultValue={routine?.defaultAlarmMode ?? defaultAlarmMode}>
            <option value="full_screen">{labels.fullScreen}</option>
            <option value="notification">{labels.notificationOnly}</option>
            <option value="none">{labels.none}</option>
          </Select>
        </label>
        <div className="flex flex-wrap gap-4">
          <label className="flex min-h-11 items-center gap-2 text-xs font-semibold">
            <input type="hidden" name="soundEnabled" value="0" />
            <input
              type="checkbox"
              name="soundEnabled"
              value="1"
              defaultChecked={routine?.soundEnabled ?? true}
            />
            {labels.sound}
          </label>
          <label className="flex min-h-11 items-center gap-2 text-xs font-semibold">
            <input type="hidden" name="vibrateEnabled" value="0" />
            <input
              type="checkbox"
              name="vibrateEnabled"
              value="1"
              defaultChecked={routine?.vibrateEnabled ?? true}
            />
            {labels.vibrate}
          </label>
        </div>
      </Section>

      {editing ? (
        <Section legend={labels.myPreferences}>
          <input type="hidden" name="preferences_form" value="1" />
          <label className={LABEL}>
            {labels.myAlarmMode}
            <Select name="myAlarmMode" defaultValue={routine.myPreference.alarmMode}>
              <option value="inherit">{labels.useRoutineDefault}</option>
              <option value="full_screen">{labels.fullScreen}</option>
              <option value="notification">{labels.notificationOnly}</option>
              <option value="none">{labels.none}</option>
            </Select>
          </label>
          <label className="flex min-h-11 items-center gap-2 text-xs font-semibold">
            <input type="hidden" name="courtesyPush" value="0" />
            <input
              type="checkbox"
              name="courtesyPush"
              value="1"
              defaultChecked={routine.myPreference.courtesyPush}
            />
            {labels.courtesyPush}
          </label>
        </Section>
      ) : null}

      {canManageParticipants ? (
        <RoutineParticipantPicker
          candidates={candidates}
          initialParticipants={routine?.participants ?? []}
          labels={participantLabels}
        />
      ) : (
        <Section legend={labels.participants}>
          <ul className="flex flex-wrap gap-2 text-xs">
            {(routine?.participants ?? []).map((participant) => (
              <li
                key={participant.userId ?? participant.displayName ?? "participant"}
                className="rounded-full border border-border bg-muted px-2.5 py-1 font-semibold"
              >
                {participant.displayName ?? "—"}
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-muted-foreground">
            {labels.onlyCreatorParticipants}
          </p>
        </Section>
      )}

      <div className="action-dock">
        <div className="action-dock__start">
          <a
            href={cancelHref}
            className="inline-flex min-h-11 items-center rounded-control px-2 text-xs font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {labels.cancel}
          </a>
        </div>
        <div className="action-dock__actions">
          <button type="submit" className={PRIMARY}>
            {editing ? labels.saveRoutine : labels.createRoutine}
          </button>
        </div>
      </div>
    </form>
  );
}
