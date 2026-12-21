import Link from "next/link";
import type { EventView } from "@027apps/dates/service.js";
import type { Locale } from "@027apps/i18n/types.js";
import {
  formatEventInstant,
  reminderText,
  type SourceInfo,
} from "@/lib/app/dates-display";
import type { Translator } from "@/lib/app/types";

/** The locked-date card of a source projection (detail screen). */
export function DatesSourceCard({ info }: { info: SourceInfo }) {
  return (
    <section className="app-dates-source">
      <p className="app-dates-source-summary">{info.summary}</p>
      <p className="app-dates-source-title">{info.managedBy}</p>
      <p>{info.locked}</p>
      <p>{info.reference}</p>
      <Link href={info.href} className="app-dates-link">
        {info.openLabel}
      </Link>
    </section>
  );
}

export function DatesParticipants({
  event,
  tr,
}: {
  event: EventView;
  tr: Translator;
}) {
  return (
    <section className="app-todo-section">
      <h2 className="app-todo-section-title">{tr("Participants")}</h2>
      {event.participants.length === 0 ? (
        <p className="app-dates-hint">{tr("No participants.")}</p>
      ) : (
        <ul role="list" className="app-dates-participants-list">
          {event.participants.map((participant) => (
            <li key={participant.id} className="app-dates-participant">
              {participant.displayName}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DatesReminders({
  event,
  tr,
}: {
  event: EventView;
  tr: Translator;
}) {
  return (
    <section className="app-todo-section">
      <h2 className="app-todo-section-title">{tr("Reminders")}</h2>
      {event.reminders.length === 0 ? (
        <p className="app-dates-hint">{tr("No reminders.")}</p>
      ) : (
        <ul role="list" className="app-dates-reminder-list">
          {event.reminders.map((reminder, index) => (
            <li key={`${reminder.value}-${reminder.unit}-${index}`}>
              {reminderText(reminder, tr)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DatesNotes({ notes, tr }: { notes: string | null; tr: Translator }) {
  if (!notes) return null;
  return (
    <section className="app-todo-section">
      <h2 className="app-todo-section-title">{tr("Notes")}</h2>
      <p className="app-dates-text">{notes}</p>
    </section>
  );
}

export function DatesLastEdited({
  event,
  editorName,
  locale,
  tr,
}: {
  event: EventView;
  editorName: string | null;
  locale: Locale;
  tr: Translator;
}) {
  if (!event.last_edited_at) return null;
  const editedAt = formatEventInstant(event.last_edited_at, event.tz, locale);
  return (
    <p className="app-dates-edited">
      {editorName
        ? tr("Last edited by {name} on {date}", { name: editorName, date: editedAt })
        : tr("Last edited on {date}", { date: editedAt })}
    </p>
  );
}
