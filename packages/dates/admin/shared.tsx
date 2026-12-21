import { t } from "@027apps/i18n/t.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import type { EventReminderSpec } from "@027apps/core/api/event-links.js";
import {
  categoryLabel,
  categoryStyleFor,
  localizedCatalogue,
} from "../src/catalogue";
import { localDateTime } from "../src/domain/time";
import type { EventView, ParticipantCandidate } from "../src/service";
import {
  timeShapeOf,
  type EventsFormSettings,
} from "../src/panel";
import { CategoryChip, CategoryChoices } from "./components/category-style";

/** Server actions the admin wrapper injects into the module's panel pages. */
export interface EventsPanelActions {
  create: (formData: FormData) => Promise<void>;
  update: (formData: FormData) => Promise<void>;
  remove: (formData: FormData) => Promise<void>;
  leave: (formData: FormData) => Promise<void>;
}

export type Translate = (text: string, params?: Record<string, string | number>) => string;

export function translator(context: Pick<ModulePageContext, "messages">): Translate {
  return (text, params) => t(text, context.messages, params);
}

const INPUT =
  "min-h-11 w-full rounded-control border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const LABEL = "flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground";
const PRIMARY =
  "min-h-11 rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50";
const SECONDARY =
  "min-h-11 rounded-control border border-border bg-surface px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const LINK =
  "font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function kindLabel(kind: string, locale = "en"): string {
  return categoryLabel(kind, locale);
}

export function sourceModuleLabel(moduleKey: string): string {
  return moduleKey
    .split(/[-_]/)
    .filter((part) => part.length > 0)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

function formatDay(date: string, locale: string): string {
  const parsed = new Date(`${date}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

function formatInstant(instant: string, tz: string, locale: string, withTime = true): string {
  const parsed = new Date(instant);
  if (Number.isNaN(parsed.getTime())) return instant;
  const options: Intl.DateTimeFormatOptions = {
    timeZone: tz,
    day: "numeric",
    month: "short",
    year: "numeric",
  };
  if (withTime) {
    options.hour = "2-digit";
    options.minute = "2-digit";
    options.hourCycle = "h23";
  }
  return new Intl.DateTimeFormat(locale, options).format(parsed);
}

export function formatEventTime(instant: string, tz: string, locale: string): string {
  const parsed = new Date(instant);
  if (Number.isNaN(parsed.getTime())) return instant;
  return new Intl.DateTimeFormat(locale, {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(parsed);
}

export function eventTimeSummary(event: EventView, locale: string, tr: Translate): string {
  if (event.allDay) {
    const start = formatDay(event.startsOn ?? "", locale);
    if (event.endsOn) {
      return tr("All day from {start} to {end}", {
        start,
        end: formatDay(event.endsOn, locale),
      });
    }
    return tr("All day on {date}", { date: start });
  }
  if (event.endsAt) {
    return tr("From {start} to {end}", {
      start: formatInstant(event.startsAt, event.tz, locale),
      end: formatInstant(event.endsAt, event.tz, locale),
    });
  }
  return tr("Starts {start}", { start: formatInstant(event.startsAt, event.tz, locale) });
}

export function reminderText(reminder: EventReminderSpec, tr: Translate): string {
  if (reminder.unit === "hours") {
    return reminder.value === 1
      ? tr("1 hour before")
      : tr("{value} hours before", { value: reminder.value });
  }
  return reminder.value === 1
    ? tr("1 day before")
    : tr("{value} days before", { value: reminder.value });
}

export function panelError(code: string | undefined, tr: Translate): string | null {
  if (!code) return null;
  switch (code) {
    case "owner_cannot_leave":
      return tr("The event owner cannot leave.");
    case "source_managed":
      return tr("The date of an event linked to another module is managed by that module.");
    case "validation_failed":
      return tr("Check the event fields: the time shape or reminders are not valid.");
    case "forbidden":
      return tr("You do not have permission to edit this event.");
    case "not_found":
      return tr("Event not found.");
    default:
      return tr("Something went wrong. Please try again.");
  }
}

export function panelSuccess(code: string | undefined, tr: Translate): string | null {
  if (!code) return null;
  switch (code) {
    case "created":
    case "updated":
      return tr("Event saved.");
    case "deleted":
      return tr("Event deleted.");
    case "left":
      return tr("You left the event.");
    default:
      return null;
  }
}

export function ErrorBanner({ code, tr }: { code: string | undefined; tr: Translate }) {
  const message = panelError(code, tr);
  if (!message) return null;
  return (
    <p
      role="alert"
      data-code={code}
      className="rounded-control border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive"
    >
      {message}
    </p>
  );
}

export function OkBanner({ code, tr }: { code: string | undefined; tr: Translate }) {
  const message = panelSuccess(code, tr);
  if (!message) return null;
  return (
    <p
      role="status"
      className="rounded-control border border-success/40 bg-success/10 px-3 py-2 text-xs font-semibold text-success"
    >
      {message}
    </p>
  );
}

export function KindBadge({ kind, locale }: { kind: string; locale: string }) {
  const style = categoryStyleFor(kind);
  return (
    <span data-kind-badge={kind}>
      <CategoryChip
        label={kindLabel(kind, locale)}
        color={style.color}
        icon={style.icon}
      />
    </span>
  );
}

/** Category options for the grouped create/edit radio-chip selector. */
export function categoryChoiceOptions(locale: string) {
  const catalogue = localizedCatalogue(locale);
  return {
    groups: catalogue.groups.map((group) => ({
      value: group.key,
      label: group.label,
      color: group.color,
      icon: group.icon,
    })),
    categories: catalogue.categories.map((category) => ({
      value: category.key,
      label: category.label,
      color: category.color,
      icon: category.icon,
      groupKey: category.group_key,
    })),
  };
}

export function ReminderList({
  reminders,
  tr,
}: {
  reminders: readonly EventReminderSpec[];
  tr: Translate;
}) {
  if (reminders.length === 0) {
    return <p className="text-xs text-muted-foreground">{tr("No reminders.")}</p>;
  }
  return (
    <ul className="flex flex-col gap-1 text-xs">
      {reminders.map((reminder, index) => (
        <li key={`${reminder.value}-${reminder.unit}-${index}`}>{reminderText(reminder, tr)}</li>
      ))}
    </ul>
  );
}

export function ParticipantNames({
  event,
  tr,
}: {
  event: EventView;
  tr: Translate;
}) {
  if (event.participants.length === 0) {
    return <p className="text-xs text-muted-foreground">{tr("No participants.")}</p>;
  }
  return (
    <ul className="flex flex-wrap gap-2 text-xs">
      {event.participants.map((participant) => (
        <li
          key={participant.id}
          className="rounded-full border border-border bg-muted px-2.5 py-1 font-semibold"
        >
          {participant.displayName}
        </li>
      ))}
    </ul>
  );
}

export function ReminderRowsEditor({
  reminders,
  maxReminders,
  tr,
}: {
  reminders: readonly EventReminderSpec[];
  maxReminders: number;
  tr: Translate;
}) {
  const count = Math.max(1, maxReminders, reminders.length);
  return (
    <fieldset className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3">
      <legend className="px-1 text-xs font-semibold">{tr("Reminders")}</legend>
      <div className="flex flex-col gap-2">
        {Array.from({ length: count }, (_, index) => {
          const current = reminders[index];
          return (
            <div key={index} className="flex flex-wrap items-end gap-2">
              <label className={`${LABEL} w-32`}>
                {tr("Reminder {n}", { n: index + 1 })}
                <input
                  type="number"
                  name="reminder_value"
                  min={1}
                  max={365}
                  step={1}
                  defaultValue={current ? String(current.value) : ""}
                  className={INPUT}
                />
              </label>
              <label className={`${LABEL} w-32`}>
                {tr("Unit")}
                <select
                  name="reminder_unit"
                  defaultValue={current?.unit ?? "days"}
                  className={INPUT}
                >
                  <option value="days">{tr("Days")}</option>
                  <option value="hours">{tr("Hours")}</option>
                </select>
              </label>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-muted-foreground">
        {tr("Leave a value empty to skip that reminder.")}
      </p>
    </fieldset>
  );
}

function ParticipantSelector({
  candidates,
  selectedUserIds,
  freeNames,
  canManage,
  event,
  tr,
}: {
  candidates: readonly ParticipantCandidate[];
  selectedUserIds: ReadonlySet<string>;
  freeNames: string;
  canManage: boolean;
  event?: EventView;
  tr: Translate;
}) {
  if (!canManage) {
    return (
      <fieldset className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3">
        <legend className="px-1 text-xs font-semibold">{tr("Participants")}</legend>
        {event ? <ParticipantNames event={event} tr={tr} /> : null}
        <p className="text-[11px] text-muted-foreground">
          {tr("Only the creator can manage participants.")}
        </p>
      </fieldset>
    );
  }
  return (
    <fieldset className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3">
      <legend className="px-1 text-xs font-semibold">{tr("Participants")}</legend>
      <input type="hidden" name="participants_form" value="1" />
      <p className="text-[11px] text-muted-foreground">{tr("People with access")}</p>
      {candidates.length === 0 ? (
        <p className="text-xs text-muted-foreground">{tr("No people with access.")}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {candidates.map((candidate) => (
            <label
              key={candidate.id}
              className="inline-flex min-h-9 items-center gap-2 rounded-control border border-border bg-background px-2 text-xs"
            >
              <input
                type="checkbox"
                name="participant_user"
                value={candidate.id}
                defaultChecked={selectedUserIds.has(candidate.id)}
                className="accent-accent"
              />
              {candidate.displayName}
            </label>
          ))}
        </div>
      )}
      <label className={LABEL}>
        {tr("Free-text participants (comma separated)")}
        <input
          type="text"
          name="participant_free"
          defaultValue={freeNames}
          autoComplete="off"
          className={INPUT}
        />
      </label>
    </fieldset>
  );
}

interface EventFormProps {
  mode: "create" | "edit";
  context: ModulePageContext;
  actions: EventsPanelActions;
  event?: EventView;
  candidates: readonly ParticipantCandidate[];
  settings: EventsFormSettings;
  tr: Translate;
}

export function EventForm({
  mode,
  context,
  actions,
  event,
  candidates,
  settings,
  tr,
}: EventFormProps) {
  const editing = mode === "edit" && event !== undefined;
  const sourceManaged = editing && event.kind === "source";
  const shape = editing ? timeShapeOf(event) : "all_day";
  const isCreator = !editing || event.created_by === context.caller.userId;
  const startLocal =
    editing && !event.allDay
      ? localDateTime(event.startsAt, event.tz)
      : { date: "", time: "" };
  const endLocal =
    editing && !event.allDay && event.endsAt
      ? localDateTime(event.endsAt, event.tz)
      : { date: "", time: "" };
  const selectedUserIds = new Set(
    (event?.participants ?? [])
      .map((participant) => participant.userId)
      .filter((id): id is string => id !== null),
  );
  const freeNames = (event?.participants ?? [])
    .filter((participant) => participant.userId === null)
    .map((participant) => participant.displayName)
    .join(", ");
  const action = editing ? actions.update : actions.create;
  const cancelHref = editing
    ? `/panel/dates?event=${encodeURIComponent(event.id)}`
    : "/panel/dates";
  const choices = categoryChoiceOptions(context.locale);

  return (
    <form action={action} className="flex max-w-2xl flex-col gap-4">
      {editing ? <input type="hidden" name="event" value={event.id} /> : null}
      <header className="flex flex-col gap-1">
        <h1 className="text-base font-bold">{editing ? tr("Edit event") : tr("New event")}</h1>
      </header>

      {sourceManaged ? (
        <p className="text-xs text-muted-foreground">
          {tr("Type")}: <KindBadge kind={event.kind} locale={context.locale} />
        </p>
      ) : (
        <CategoryChoices
          name="kind"
          legend={tr("Type")}
          groups={choices.groups}
          categories={choices.categories}
          defaultValue={editing ? event.kind : "reminder"}
        />
      )}

      <label className={LABEL}>
        {tr("Title")}
        <input
          type="text"
          name="title"
          required
          maxLength={120}
          defaultValue={event?.title ?? ""}
          autoComplete="off"
          className={INPUT}
        />
      </label>

      {sourceManaged ? (
        <section className="flex flex-col gap-1 rounded-card border border-border bg-surface p-3 text-xs">
          <p className="font-semibold">{eventTimeSummary(event, context.locale, tr)}</p>
          <p className="font-semibold">
            {tr("Managed by {module}", { module: sourceModuleLabel(event.source!.moduleKey) })}
          </p>
          <p className="text-muted-foreground">
            {tr("This event is linked to another module. Its date is read-only here; the title and reminders are edited here.")}
          </p>
          <p className="text-muted-foreground">
            {tr("Reference: {reference}", {
              reference: `${event.source!.moduleKey} / ${event.source!.recordId} / ${event.source!.field}`,
            })}
          </p>
          <a
            href={`/panel/${encodeURIComponent(event.source!.moduleKey)}`}
            className={LINK}
          >
            {tr("Open {module}", { module: sourceModuleLabel(event.source!.moduleKey) })}
          </a>
        </section>
      ) : (
        <section className="flex flex-col gap-3 rounded-card border border-border bg-surface p-3">
          <label className={LABEL}>
            {tr("Time")}
            <select name="timeShape" defaultValue={shape} className={INPUT}>
              <option value="all_day">{tr("All day event")}</option>
              <option value="timed">{tr("At a time")}</option>
              <option value="range">{tr("Time range")}</option>
            </select>
          </label>
          <fieldset className="flex flex-wrap gap-3">
            <legend className="mb-1 text-xs font-semibold">{tr("All day")}</legend>
            <label className={`${LABEL} w-44`}>
              {tr("Starts on")}
              <input
                type="date"
                name="startsOn"
                defaultValue={event?.startsOn ?? ""}
                className={INPUT}
              />
            </label>
            <label className={`${LABEL} w-44`}>
              {tr("Ends on (optional)")}
              <input
                type="date"
                name="endsOn"
                defaultValue={event?.endsOn ?? ""}
                className={INPUT}
              />
            </label>
          </fieldset>
          <fieldset className="flex flex-wrap gap-3">
            <legend className="mb-1 text-xs font-semibold">{tr("At a time or time range")}</legend>
            <label className={`${LABEL} w-40`}>
              {tr("Start date")}
              <input
                type="date"
                name="startsDate"
                defaultValue={startLocal.date}
                className={INPUT}
              />
            </label>
            <label className={`${LABEL} w-32`}>
              {tr("Start time")}
              <input
                type="time"
                name="startsTime"
                defaultValue={startLocal.time}
                className={INPUT}
              />
            </label>
            <label className={`${LABEL} w-40`}>
              {tr("End date")}
              <input
                type="date"
                name="endsDate"
                defaultValue={endLocal.date}
                className={INPUT}
              />
            </label>
            <label className={`${LABEL} w-32`}>
              {tr("End time")}
              <input
                type="time"
                name="endsTime"
                defaultValue={endLocal.time}
                className={INPUT}
              />
            </label>
          </fieldset>
        </section>
      )}

      <label className={LABEL}>
        {tr("Notes")}
        <textarea
          name="notes"
          rows={3}
          maxLength={2000}
          defaultValue={event?.notes ?? ""}
          className={`${INPUT} py-2`}
        />
      </label>

      <ReminderRowsEditor
        reminders={event?.reminders ?? []}
        maxReminders={settings.maxReminders}
        tr={tr}
      />

      <ParticipantSelector
        candidates={candidates}
        selectedUserIds={selectedUserIds}
        freeNames={freeNames}
        canManage={isCreator}
        event={event}
        tr={tr}
      />

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={PRIMARY}>
          {editing ? tr("Save event") : tr("Create event")}
        </button>
        <a href={cancelHref} className={SECONDARY}>
          {tr("Cancel")}
        </a>
      </div>
    </form>
  );
}
