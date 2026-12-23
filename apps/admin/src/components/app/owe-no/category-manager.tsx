"use client";

import { useActionState } from "react";
import { ActionRow } from "@/components/ui/action-dock";

export interface CategoryOption {
  id: string;
  name: string;
  archived: boolean;
}

export interface CategoryLabels {
  title: string;
  newCategory: string;
  create: string;
  name: string;
  noCategories: string;
  exists: string;
  failed: string;
}

export interface CategoryFormState {
  status: "idle" | "success" | "error";
  failure?: "failed" | "exists";
}

const INITIAL: CategoryFormState = { status: "idle" };

/**
 * The group's categories, with a form that adds one. The group-scoped list is
 * shared with the expense sheet: a category created here is offered there on
 * the next render, and one created from the sheet lands in this list.
 */
export function CategoryManager({
  groupId,
  categories,
  labels,
  create,
}: {
  groupId: string;
  categories: readonly CategoryOption[];
  labels: CategoryLabels;
  create: (state: CategoryFormState, formData: FormData) => Promise<CategoryFormState>;
}) {
  const [state, formAction, pending] = useActionState(create, INITIAL);
  const active = categories.filter((category) => !category.archived);

  return (
    <section className="app-settings-section">
      <h2 className="app-settings-title">{labels.title}</h2>
      {active.length === 0 ? (
        <p className="app-member-sub">{labels.noCategories}</p>
      ) : (
        <ul role="list" className="app-category-list">
          {active.map((category) => (
            <li key={category.id} className="app-category-list-item">
              {category.name}
            </li>
          ))}
        </ul>
      )}

      <form action={formAction} className="app-category-form">
        <input type="hidden" name="group" value={groupId} />
        <label className="app-field">
          <span className="app-field-label">{labels.newCategory}</span>
          <input
            name="name"
            className="app-input"
            type="text"
            required
            maxLength={40}
            autoComplete="off"
            placeholder={labels.name}
          />
        </label>
        <ActionRow>
          <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
            {labels.create}
          </button>
        </ActionRow>
      </form>

      {state.status === "error" ? (
        <p role="alert" className="app-form-error">
          {state.failure === "exists" ? labels.exists : labels.failed}
        </p>
      ) : null}
    </section>
  );
}
