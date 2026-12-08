import type { EmojiLabels } from "@/components/app/owe-no/emoji-palette";
import type { TaskFormInitial, TaskFormLabels } from "@/components/app/todo/task-form";
import type { Translator } from "@/lib/app/types";
import type { TodoRecurrence } from "@027apps/todo/domain/types.js";

/** A blank task, kept server-side: a client module cannot export plain helpers. */
export function emptyTask(): {
  title: string;
  notes: string;
  power: null;
  assigneeId: null;
  keepAssignee: false;
  recurrence: TodoRecurrence;
  repeatUntil: string;
  plannedOn: string;
  plannedTime: string;
  dueOn: string;
  dueTime: string;
} {
  return {
    title: "",
    notes: "",
    power: null,
    assigneeId: null,
    keepAssignee: false,
    recurrence: "none",
    repeatUntil: "",
    plannedOn: "",
    plannedTime: "",
    dueOn: "",
    dueTime: "",
  };
}

/** The shape the task form reads; kept as a type alias for the pages. */
export type EmptyTask = TaskFormInitial;

/**
 * The copy of the task form, written once for the create page, the task page
 * and its edit sheet. Kept out of the pages so a wording change never lands in
 * one screen only.
 */
export function taskFormLabels(tr: Translator): TaskFormLabels {
  return {
    title: tr("Title"),
    notes: tr("Notes"),
    list: tr("List"),
    holder: tr("Holder"),
    free: tr("Free"),
    mine: tr("Mine"),
    power: tr("Power"),
    keepHolder: tr("Keep the same person"),
    recurrence: tr("Recurrence"),
    oneOff: tr("One-off"),
    daily: tr("Daily"),
    weekly: tr("Weekly"),
    monthly: tr("Monthly"),
    yearly: tr("Yearly"),
    repeatUntil: tr("Repeat until"),
    planned: tr("Planned"),
    due: tr("Due"),
    time: tr("Time"),
    save: tr("Save"),
    cancel: tr("Cancel"),
    failed: tr("Could not save the task. Try again."),
    conflict: tr("Somebody changed the task first. Open it again."),
    seasonClosed: tr("That season is closed: the completion cannot be undone."),
  };
}

/** The everyday emoji catalog, the same one the OweNo forms use. */
export function taskEmojiLabels(tr: Translator): EmojiLabels {
  return {
    insert: tr("Insert emoji"),
    home: tr("Home & cleaning"),
    kitchen: tr("Kitchen & shopping"),
    family: tr("Family & pets"),
    papers: tr("Papers & money"),
    health: tr("Health & sport"),
    travel: tr("Travel & fun"),
  };
}
