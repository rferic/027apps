/** One member as the expense form offers them. */
export interface ExpenseMember {
  id: string;
  displayName: string;
}

/** The copy the form needs, already translated by the server page. */
export interface ExpenseFormLabels {
  addExpense: string;
  editExpense: string;
  description: string;
  amount: string;
  date: string;
  paidBy: string;
  members: string;
  save: string;
  cancel: string;
  failed: string;
}

export interface ExpenseInitialValues {
  description: string;
  amount: string;
  occurredOn: string;
  paidById: string | null;
  participantIds: readonly string[];
}

/**
 * The expense form's fields. It is presentational on purpose: the client
 * wrapper owns the sheet, the action state and the close behavior, and the
 * static tests can render every field and its default payer without a browser.
 */
export function ExpenseFields({
  action,
  groupId,
  movementId,
  currency,
  members,
  initial,
  labels,
  pending,
  error,
  onCancel,
}: {
  action: (formData: FormData) => void;
  groupId: string;
  movementId?: string;
  currency: string;
  members: readonly ExpenseMember[];
  initial: ExpenseInitialValues;
  labels: ExpenseFormLabels;
  pending: boolean;
  error: boolean;
  onCancel: () => void;
}) {
  return (
    <form action={action} className="app-expense-form">
      <h2 className="app-form-title">
        {movementId ? labels.editExpense : labels.addExpense}
      </h2>

      <input type="hidden" name="group" value={groupId} />
      {movementId ? <input type="hidden" name="movement" value={movementId} /> : null}

      <label className="app-field">
        <span className="app-field-label">{labels.description}</span>
        <input
          name="description"
          className="app-input"
          type="text"
          required
          maxLength={200}
          autoComplete="off"
          defaultValue={initial.description}
        />
      </label>

      <div className="app-field-row">
        <label className="app-field">
          <span className="app-field-label">{labels.amount}</span>
          <span className="app-input-wrap">
            <input
              name="amount"
              className="app-input"
              type="text"
              inputMode="decimal"
              required
              autoComplete="off"
              defaultValue={initial.amount}
            />
            <span className="app-input-suffix" aria-hidden="true">
              {currency}
            </span>
          </span>
        </label>

        <label className="app-field">
          <span className="app-field-label">{labels.date}</span>
          <input
            name="occurred_on"
            className="app-input"
            type="date"
            required
            defaultValue={initial.occurredOn}
          />
        </label>
      </div>

      <label className="app-field">
        <span className="app-field-label">{labels.paidBy}</span>
        <select name="paid_by" className="app-input" defaultValue={initial.paidById ?? undefined}>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.displayName}
            </option>
          ))}
        </select>
      </label>

      <fieldset className="app-field app-fieldset">
        <legend className="app-field-label">{labels.members}</legend>
        <div className="app-check-list">
          {members.map((member) => (
            <label key={member.id} className="app-check">
              <input
                type="checkbox"
                name="participants"
                value={member.id}
                defaultChecked={initial.participantIds.includes(member.id)}
              />
              <span>{member.displayName}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {error ? (
        <p role="alert" className="app-form-error">
          {labels.failed}
        </p>
      ) : null}

      <div className="app-form-actions">
        <button type="button" className="app-btn app-btn--ghost" onClick={onCancel}>
          {labels.cancel}
        </button>
        <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
          {labels.save}
        </button>
      </div>
    </form>
  );
}
