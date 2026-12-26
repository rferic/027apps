"use client";

import { useRef, useState, type FormEvent } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { ConceptPatternView } from "@027apps/finances/concepts.js";
import type { EnvelopeOption } from "@027apps/finances/movements.js";
import type { Rule, RuleMatchType } from "@027apps/finances/rules.js";
import { normalizeClassificationCoherence } from "@027apps/finances/domain/coherence.js";
import { FailureAlert } from "@/components/finances/import-review";
import {
  ClassificationFields,
  categoryLabel,
  type ClassificationValue,
} from "@/components/finances/classification-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, inputClass } from "@/components/ui/form";
import { Select } from "@/components/ui/select";
import {
  freshIdempotencyKey,
  requestCreateRule,
  requestDeleteRule,
  requestSetConceptVariable,
  requestUpdateRule,
  type FinancesFailure,
} from "@/lib/finances-client";
import { DialogActions } from "@/components/ui/action-dock";

type Translate = (text: string, params?: Record<string, string | number>) => string;

export interface FinancesRulesManagerProps {
  rules: Rule[];
  accounts: { id: string; name: string }[];
  catalogue: LocalizedCatalogue;
  concepts: ConceptPatternView[];
  conceptAuthors: Record<string, string>;
  envelopes?: EnvelopeOption[];
  canEdit?: boolean;
  messages: TranslationMap;
  locale: Locale;
}

const EMPTY_RULE_CLASSIFICATION: ClassificationValue = {
  category_key: null,
  nature: "one_off",
  recurring: "no",
  cost_type: "variable",
  beneficiary: "household",
  reimbursable: "no",
  envelope_id: null,
};

const RULE_MATCHES: readonly RuleMatchType[] = ["exact", "prefix", "contains"];

function matchLabel(match: RuleMatchType, tr: Translate): string {
  if (match === "prefix") return tr("Prefix");
  if (match === "contains") return tr("Contains");
  return tr("Exact");
}

function serverFieldError(failure: FinancesFailure, field: string): string | undefined {
  const raw = failure.details?.fieldErrors;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const value = (raw as Record<string, unknown>)[field];
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  if (typeof value === "string") return value;
  return undefined;
}

function formatStamp(value: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
      new Date(value),
    );
  } catch {
    return value;
  }
}

function CategoryOptions({ catalogue, tr }: { catalogue: LocalizedCatalogue; tr: Translate }) {
  return (
    <>
      {catalogue.groups.map((group) => {
        const leaves = catalogue.leaves.filter((leaf) => leaf.group_key === group.key);
        if (leaves.length === 0) return null;
        return (
          <optgroup key={group.key} label={group.label}>
            {leaves.map((leaf) => (
              <option key={leaf.key} value={leaf.key}>
                {leaf.label}
              </option>
            ))}
          </optgroup>
        );
      })}
      {catalogue.groups.length === 0 ? <option value="">{tr("Uncategorised")}</option> : null}
    </>
  );
}

/**
 * Rules and variable concepts (spec §10.1): edit pattern/category, silence or
 * reactivate a rule, delete manual rules only, and toggle the `category_variable`
 * flag of the generic concept dictionary. Past movements are never rewritten.
 */
// The component owns rule editing/deletion dialogs and the concept toggle list.
// eslint-disable-next-line complexity
export function FinancesRulesManager({
  rules: initialRules,
  accounts,
  catalogue,
  concepts: initialConcepts,
  conceptAuthors,
  envelopes = [],
  canEdit = true,
  messages,
  locale,
}: FinancesRulesManagerProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const [rules, setRules] = useState<Rule[]>(initialRules);
  const [concepts, setConcepts] = useState<ConceptPatternView[]>(initialConcepts);
  const [failure, setFailure] = useState<FinancesFailure | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Rule | null>(null);
  const [editPattern, setEditPattern] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [deleting, setDeleting] = useState<Rule | null>(null);
  const [newPattern, setNewPattern] = useState("");
  const [newMatch, setNewMatch] = useState<RuleMatchType>("exact");
  const [newClassification, setNewClassification] = useState<ClassificationValue>(EMPTY_RULE_CLASSIFICATION);
  const [newErrors, setNewErrors] = useState<{ pattern?: string; category_key?: string }>({});
  const editRef = useRef<HTMLDialogElement>(null);
  const deleteRef = useRef<HTMLDialogElement>(null);
  const createRef = useRef<HTMLDialogElement>(null);
  const accountName = new Map(accounts.map((account) => [account.id, account.name]));

  function openCreate() {
    setFailure(null);
    setNotice(null);
    setNewPattern("");
    setNewMatch("exact");
    setNewClassification(EMPTY_RULE_CLASSIFICATION);
    setNewErrors({});
    createRef.current?.showModal();
  }

  function updateNewClassification(patch: Partial<ClassificationValue>) {
    setNewClassification((current) =>
      normalizeClassificationCoherence({
        ...current,
        ...patch,
      }),
    );
  }

  // Validates the new rule's fields locally, maps API field errors back to
  // them and sends the coherent classification in one POST.
  // eslint-disable-next-line complexity
  async function createRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accountId = accounts[0]?.id;
    const pattern = newPattern.trim();
    const errors: { pattern?: string; category_key?: string } = {};
    if (pattern === "") errors.pattern = tr("Pattern is required");
    if (!newClassification.category_key) errors.category_key = tr("Choose a category");
    setNewErrors(errors);
    if (Object.keys(errors).length > 0 || !accountId || !newClassification.category_key) return;
    setBusy(true);
    setFailure(null);
    const classification = normalizeClassificationCoherence({
      ...newClassification,
      category_key: newClassification.category_key,
    });
    const result = await requestCreateRule(
      {
        account_id: accountId,
        pattern,
        category_key: classification.category_key,
        match: newMatch,
        ...(classification.nature ? { nature: classification.nature } : {}),
        ...(classification.recurring ? { recurring: classification.recurring } : {}),
        ...(classification.cost_type ? { cost_type: classification.cost_type } : {}),
        ...(classification.beneficiary ? { beneficiary: classification.beneficiary } : {}),
        ...(classification.reimbursable ? { reimbursable: classification.reimbursable } : {}),
        envelope_id: classification.envelope_id,
      },
      freshIdempotencyKey(),
    );
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      const patternError = serverFieldError(result.failure, "pattern");
      const categoryError = serverFieldError(result.failure, "category_key");
      setNewErrors({
        ...(patternError ? { pattern: patternError } : {}),
        ...(categoryError ? { category_key: categoryError } : {}),
      });
      return;
    }
    setRules((current) => [...current, result.value]);
    setNotice(tr("Rule created."));
    createRef.current?.close();
  }

  function openEdit(rule: Rule) {
    setFailure(null);
    setNotice(null);
    setEditing(rule);
    setEditPattern(rule.pattern);
    setEditCategory(rule.category_key);
    editRef.current?.showModal();
  }

  function openDelete(rule: Rule) {
    setFailure(null);
    setNotice(null);
    setDeleting(rule);
    deleteRef.current?.showModal();
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setBusy(true);
    setFailure(null);
    const result = await requestUpdateRule(
      editing.id,
      { pattern: editPattern, category_key: editCategory },
      freshIdempotencyKey(),
    );
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setRules((current) => current.map((rule) => (rule.id === editing.id ? result.value : rule)));
    setNotice(tr("Rule saved."));
    editRef.current?.close();
  }

  async function toggleActive(rule: Rule) {
    setBusy(true);
    setFailure(null);
    setNotice(null);
    const result = await requestUpdateRule(
      rule.id,
      { active: !rule.active },
      freshIdempotencyKey(),
    );
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setRules((current) => current.map((entry) => (entry.id === rule.id ? result.value : entry)));
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    setFailure(null);
    const result = await requestDeleteRule(deleting.id, freshIdempotencyKey());
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setRules((current) => current.filter((rule) => rule.id !== deleting.id));
    setNotice(tr("Rule deleted."));
    deleteRef.current?.close();
  }

  async function toggleConcept(concept: ConceptPatternView) {
    setBusy(true);
    setFailure(null);
    setNotice(null);
    const result = await requestSetConceptVariable(concept.id, !concept.category_variable);
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setConcepts((current) =>
      current.map((entry) => (entry.id === concept.id ? result.value : entry)),
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {notice ? (
        <p role="status" className="rounded-control border border-border bg-muted px-3 py-2 text-xs">
          {notice}
        </p>
      ) : null}
      {failure ? <FailureAlert failure={failure} messages={messages} /> : null}

      <section aria-labelledby="finances-rules-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="finances-rules-title" className="text-sm font-bold">
            {tr("Rules")}
          </h2>
          {canEdit ? (
            <Button
              type="button"
              className="min-h-11"
              data-testid="finances-new-rule"
              onClick={openCreate}
            >
              {tr("New rule")}
            </Button>
          ) : null}
        </div>
        {rules.length === 0 ? (
          <p role="status" className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
            {tr("No rules yet.")}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-card border border-border bg-surface p-3">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">{tr("Rules")}</caption>
              <thead className="text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th scope="col" className="px-2 py-2">{tr("Pattern")}</th>
                  <th scope="col" className="px-2 py-2">{tr("Group")}</th>
                  <th scope="col" className="px-2 py-2">{tr("Category")}</th>
                  <th scope="col" className="px-2 py-2">{tr("Origin")}</th>
                  <th scope="col" className="px-2 py-2">{tr("Hits")}</th>
                  <th scope="col" className="px-2 py-2">{tr("Status")}</th>
                  {canEdit ? (
                    <th scope="col" className="px-2 py-2">{tr("Actions")}</th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => (
                  <tr key={rule.id} data-testid={`finances-rule-${rule.id}`} className="border-t border-border align-top">
                    <td className="px-2 py-2">
                      <span className="font-mono">{rule.pattern}</span>
                      <span className="ml-2 text-[11px] text-muted-foreground">{rule.match}</span>
                    </td>
                    <td className="px-2 py-2">
                      {rule.account_id ? accountName.get(rule.account_id) ?? rule.account_id : "—"}
                    </td>
                    <td className="px-2 py-2">{categoryLabel(rule.category_key, catalogue, tr)}</td>
                    <td className="px-2 py-2">{rule.origin === "manual" ? tr("Manual") : tr("Confirmation")}</td>
                    <td className="px-2 py-2 font-mono tabular-nums">{rule.hits}</td>
                    <td className="px-2 py-2">
                      <Badge variant={rule.active ? "success" : "neutral"}>
                        {rule.active ? tr("Active") : tr("Silenced")}
                      </Badge>
                    </td>
                    <td className="px-2 py-2">
                      {canEdit ? (
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            variant="secondary"
                            className="min-h-11"
                            data-testid={`finances-edit-rule-${rule.id}`}
                            disabled={busy}
                            onClick={() => openEdit(rule)}
                          >
                            {tr("Edit")}
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            className="min-h-11"
                            data-testid={`finances-toggle-rule-${rule.id}`}
                            disabled={busy}
                            onClick={() => void toggleActive(rule)}
                          >
                            {rule.active ? tr("Silence") : tr("Activate")}
                          </Button>
                          {rule.origin === "manual" ? (
                            <Button
                              type="button"
                              variant="destructive"
                              className="min-h-11"
                              data-testid={`finances-delete-rule-${rule.id}`}
                              disabled={busy}
                              onClick={() => openDelete(rule)}
                            >
                              {tr("Delete")}
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="finances-concepts-title" className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="finances-concepts-title" className="text-sm font-bold">
            {tr("Variable concepts")}
          </h2>
          <p className="text-xs text-muted-foreground">
            {tr(
              "Generic bank concepts start as variable: confirming them does not learn a rule until you mark them as fixed.",
            )}
          </p>
        </div>
        {concepts.length === 0 ? (
          <p role="status" className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
            {tr("No concepts yet.")}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-card border border-border bg-surface p-3">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">{tr("Variable concepts")}</caption>
              <thead className="text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th scope="col" className="px-2 py-2">{tr("Pattern")}</th>
                  <th scope="col" className="px-2 py-2">{tr("Match")}</th>
                  <th scope="col" className="px-2 py-2">{tr("Reason")}</th>
                  <th scope="col" className="px-2 py-2">{tr("Changed by")}</th>
                  <th scope="col" className="px-2 py-2">{tr("Updated")}</th>
                  <th scope="col" className="px-2 py-2">{tr("Status")}</th>
                  <th scope="col" className="px-2 py-2">{tr("Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {concepts.map((concept) => (
                  <tr
                    key={concept.id}
                    data-testid={`finances-concept-${concept.id}`}
                    className="border-t border-border align-top"
                  >
                    <td className="px-2 py-2 font-mono">{concept.pattern}</td>
                    <td className="px-2 py-2">{concept.match === "prefix" ? tr("Prefix") : tr("Exact")}</td>
                    <td className="px-2 py-2">{concept.reason}</td>
                    <td className="px-2 py-2">
                      {concept.updated_by
                        ? conceptAuthors[concept.updated_by] ?? concept.updated_by
                        : "—"}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      {formatStamp(concept.updated_at, locale)}
                    </td>
                    <td className="px-2 py-2">
                      <Badge variant={concept.category_variable ? "warning" : "neutral"}>
                        {concept.category_variable ? tr("Variable") : tr("Fixed")}
                      </Badge>
                    </td>
                    <td className="px-2 py-2">
                      <Button
                        type="button"
                        variant="secondary"
                        className="min-h-11"
                        data-testid={`finances-toggle-concept-${concept.id}`}
                        disabled={busy}
                        onClick={() => void toggleConcept(concept)}
                      >
                        {concept.category_variable ? tr("Mark as fixed") : tr("Mark as variable")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog ref={createRef} labelledBy="finances-new-rule-title" onClose={() => setFailure(null)} variant="wide">
        <form onSubmit={createRule} className="flex min-w-0 flex-col gap-3" noValidate>
          <h2 id="finances-new-rule-title" className="text-sm font-bold">
            {tr("New rule")}
          </h2>
          <FormField
            id="finances-new-rule-pattern"
            label={tr("Pattern")}
            error={newErrors.pattern}
            errorId="finances-new-rule-pattern-error"
          >
            <input
              id="finances-new-rule-pattern"
              className={inputClass}
              value={newPattern}
              maxLength={160}
              required
              aria-invalid={newErrors.pattern ? true : undefined}
              aria-describedby={newErrors.pattern ? "finances-new-rule-pattern-error" : undefined}
              onChange={(event) => {
                setNewPattern(event.target.value);
                if (newErrors.pattern) setNewErrors((current) => ({ ...current, pattern: undefined }));
              }}
            />
          </FormField>
          <FormField id="finances-new-rule-match" label={tr("Match")}>
            <Select
              id="finances-new-rule-match"
              value={newMatch}
              onChange={(event) => setNewMatch(event.target.value as RuleMatchType)}
            >
              {RULE_MATCHES.map((match) => (
                <option key={match} value={match}>
                  {matchLabel(match, tr)}
                </option>
              ))}
            </Select>
          </FormField>
          <ClassificationFields
            idPrefix="finances-new-rule"
            value={newClassification}
            catalogue={catalogue}
            envelopes={envelopes}
            messages={messages}
            categoryError={newErrors.category_key}
            onChange={(patch) => {
              updateNewClassification(patch);
              if (newErrors.category_key && patch.category_key) {
                setNewErrors((current) => ({ ...current, category_key: undefined }));
              }
            }}
          />
          {failure ? <FailureAlert failure={failure} messages={messages} /> : null}
          <DialogActions>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              onClick={() => createRef.current?.close()}
              disabled={busy}
            >
              {tr("Cancel")}
            </Button>
            <Button type="submit" className="min-h-11" disabled={busy} aria-busy={busy}>
              {busy ? tr("Saving…") : tr("Create rule")}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog ref={editRef} labelledBy="finances-edit-rule-title" onClose={() => setFailure(null)}>
        <form onSubmit={saveEdit} className="flex flex-col gap-3">
          <h2 id="finances-edit-rule-title" className="text-sm font-bold">
            {tr("Edit rule")}
          </h2>
          <FormField id="finances-rule-pattern" label={tr("Pattern")}>
            <input
              id="finances-rule-pattern"
              className={inputClass}
              value={editPattern}
              maxLength={160}
              required
              onChange={(event) => setEditPattern(event.target.value)}
            />
          </FormField>
          <FormField id="finances-rule-category" label={tr("Category")}>
            <Select
              id="finances-rule-category"
              value={editCategory}
              onChange={(event) => setEditCategory(event.target.value)}
            >
              <CategoryOptions catalogue={catalogue} tr={tr} />
            </Select>
          </FormField>
          {failure ? <FailureAlert failure={failure} messages={messages} /> : null}
          <DialogActions>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              onClick={() => editRef.current?.close()}
              disabled={busy}
            >
              {tr("Cancel")}
            </Button>
            <Button type="submit" className="min-h-11" disabled={busy} aria-busy={busy}>
              {busy ? tr("Saving…") : tr("Save changes")}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog ref={deleteRef} labelledBy="finances-delete-rule-title" onClose={() => setFailure(null)}>
        <div className="flex flex-col gap-3">
          <h2 id="finances-delete-rule-title" className="text-sm font-bold">
            {tr("Delete rule")}
          </h2>
          <p className="text-xs text-muted-foreground">
            {tr("Delete the manual rule {pattern}?", { pattern: deleting?.pattern ?? "" })}
          </p>
          {failure ? <FailureAlert failure={failure} messages={messages} /> : null}
          <DialogActions>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              onClick={() => deleteRef.current?.close()}
              disabled={busy}
            >
              {tr("Cancel")}
            </Button>
            <Button
              type="button"
              variant="danger"
              className="min-h-11"
              data-testid="finances-confirm-delete-rule"
              disabled={busy}
              onClick={() => void confirmDelete()}
            >
              {busy ? tr("Saving…") : tr("Delete")}
            </Button>
          </DialogActions>
        </div>
      </Dialog>
    </div>
  );
}
