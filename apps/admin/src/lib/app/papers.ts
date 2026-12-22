import type { Caller } from "@027apps/core/api/types.js";
import {
  localizedCatalogue,
  type DocumentCategoryColor,
  type DocumentCategoryIcon,
} from "@027apps/papers/catalogue.js";
import { buildPaperFolders, resolvePaperFolderPath, type PaperFolderGroup } from "@027apps/papers/folders.js";
import type { PaperViewMode } from "@027apps/papers/preferences.js";
import { DocumentsDomainError } from "@027apps/papers/errors.js";
import { dueSoon, type ExpiryProjection } from "@027apps/papers/expiry.js";
import { listHolders, type DocumentHolderListItem } from "@027apps/papers/holders.js";
import { listDocuments } from "@027apps/papers/list.js";
import {
  applyRenewalAction,
  archiveDocument,
  createDocument,
  deleteDocument,
  disableDocumentAlerts,
  enableDocumentAlerts,
  getDefaultDocumentVisibility,
  getDocumentDetail,
  instanceToday,
  isDocumentEventLinkAvailable,
  listDocumentSummaries,
  listRenewalHistory,
  updateDocument,
  type CreateDocumentInput,
  type DocumentEventLinkView,
  type DocumentRenewalCycle,
  type DocumentsDeps,
  type RenewalActionInput,
  type UpdateDocumentInput,
} from "@027apps/papers/service.js";
import { presentDocument, type DocumentView } from "@027apps/papers/views.js";
import { documentsDeps } from "@/lib/papers";
import type { PanelUser } from "@/lib/panel-guard";
import type { PaperListQuery } from "./papers-query";

/**
 * Server-side data and mutations for the app's Papers screens. It reuses the
 * module's use cases with the same dependency provider as `/api/v1/papers` and
 * gates every call on the module scopes, so the browser never fetches the API
 * and a member without the module grant cannot reach it through a server
 * action. Only metadata is handled: no function here stores or reads files.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PaperMode = "read" | "write";

interface PaperAccess {
  deps: DocumentsDeps;
  caller: Caller;
}

function sessionCaller(user: PanelUser): Caller {
  return { kind: "session", userId: user.id, role: user.role };
}

/**
 * Resolves the module grant for the signed-in profile and returns the
 * dependencies pointed at that caller and locale. `null` is a uniform denial:
 * the screen answers 404 and an action answers forbidden.
 */
async function paperAccess(
  user: PanelUser,
  locale: string,
  mode: PaperMode,
): Promise<PaperAccess | null> {
  const { door, documents } = await documentsDeps();
  const caller = sessionCaller(user);
  const scopes = door.moduleScopes ? await door.moduleScopes(caller, "papers") : null;
  if (!scopes) return null;
  const required = mode === "write" ? "papers:read_write" : "papers:read";
  if (!scopes.includes(required)) return null;
  return { deps: { ...documents, caller, locale }, caller };
}

async function requireWrite(
  user: PanelUser,
  locale: string,
): Promise<PaperAccess> {
  const access = await paperAccess(user, locale, "write");
  if (!access) throw new DocumentsDomainError("forbidden", "no write access to papers");
  return access;
}

async function safeHolders(
  deps: DocumentsDeps,
  userId: string,
): Promise<DocumentHolderListItem[]> {
  try {
    return await listHolders(deps, userId);
  } catch {
    return [];
  }
}

async function safeAvailability(deps: DocumentsDeps, userId: string): Promise<boolean> {
  try {
    return await isDocumentEventLinkAvailable(deps, userId);
  } catch {
    return false;
  }
}

async function safeDefaultVisibility(deps: DocumentsDeps): Promise<"household" | "private"> {
  try {
    return await getDefaultDocumentVisibility(deps.db);
  } catch {
    return "household";
  }
}

async function safeHistory(
  deps: DocumentsDeps,
  documentId: string,
): Promise<DocumentRenewalCycle[]> {
  try {
    return await listRenewalHistory(deps, documentId);
  } catch {
    return [];
  }
}

export interface PaperListRow {
  id: string;
  categoryKey: string;
  categoryLabel: string;
  categoryColor: DocumentCategoryColor;
  categoryIcon: DocumentCategoryIcon;
  groupLabel: string;
  groupColor: DocumentCategoryColor;
  groupIcon: DocumentCategoryIcon;
  subject: string | null;
  holderName: string | null;
  state: DocumentView["state"];
  numberLast4: string | null;
  archived: boolean;
  alertsEnabled: boolean;
  expiry: ExpiryProjection;
}

export interface PaperDueSoonItem {
  id: string;
  categoryLabel: string;
  categoryColor: DocumentCategoryColor;
  categoryIcon: DocumentCategoryIcon;
  subject: string | null;
  holderLabel: string | null;
  expiry: ExpiryProjection;
}

export interface PaperListData {
  today: string;
  rows: PaperListRow[];
  dueSoon: PaperDueSoonItem[];
  holders: DocumentHolderListItem[];
  available: boolean;
  filterError: string | null;
  view: PaperViewMode;
  folders: PaperFolderGroup[];
  folderGroupKey: string | null;
  folderCategoryKey: string | null;
}

function categoryOf(locale: string, key: string) {
  const found = localizedCatalogue(locale).categories.find((category) => category.key === key);
  return found ?? {
    label: key,
    color: "slate" as const,
    icon: "file" as const,
  };
}

function dueSoonItems(
  summaries: Awaited<ReturnType<typeof listDocumentSummaries>>,
  locale: string,
  today: string,
): PaperDueSoonItem[] {
  return dueSoon(summaries, today).map(({ document, expiry }) => {
    const category = categoryOf(locale, document.category_key);
    return {
      id: document.id,
      categoryLabel: category.label,
      categoryColor: category.color,
      categoryIcon: category.icon,
      subject: document.subject,
      holderLabel: document.holder_name,
      expiry,
    };
  });
}

function filterErrorOf(
  query: PaperListQuery,
  catalogue: ReturnType<typeof localizedCatalogue>,
): string | null {
  if (
    query.category_key &&
    !catalogue.categories.some((category) => category.key === query.category_key)
  ) {
    return "category_not_found";
  }
  if (
    query.group_key &&
    !catalogue.groups.some((group) => group.key === query.group_key)
  ) {
    return "category_not_found";
  }
  return null;
}

function listRowOf(
  item: ReturnType<
    typeof listDocuments<Awaited<ReturnType<typeof listDocumentSummaries>>[number]>
  >[number],
): PaperListRow {
  return {
    id: item.document.id,
    categoryKey: item.category.key,
    categoryLabel: item.category.label,
    categoryColor: item.category.color,
    categoryIcon: item.category.icon,
    groupLabel: item.group.label,
    groupColor: item.group.color,
    groupIcon: item.group.icon,
    subject: item.document.subject,
    holderName: item.document.holder_name,
    state: item.document.state,
    numberLast4: item.document.number_last4,
    archived: item.document.archived_at !== null,
    alertsEnabled: item.document.alerts_enabled,
    expiry: item.expiry,
  };
}

type Catalogue = ReturnType<typeof localizedCatalogue>;

function listViewState(
  query: PaperListQuery,
  catalogue: Catalogue,
): {
  view: PaperViewMode;
  filterError: string | null;
  folderPath: ReturnType<typeof resolvePaperFolderPath> | null;
} {
  const view = query.view ?? "all";
  if (view !== "folders") {
    return { view, filterError: filterErrorOf(query, catalogue), folderPath: null };
  }
  const folderPath = resolvePaperFolderPath(catalogue, query.group_key, query.category_key);
  return {
    view,
    filterError: folderPath.ok ? null : "category_not_found",
    folderPath,
  };
}

function baseListOptions(query: PaperListQuery, locale: string, today: string) {
  return {
    today,
    locale,
    sort: query.sort,
    include_archived: query.include_archived,
    ...(query.q ? { q: query.q } : {}),
    ...(query.state ? { state: query.state } : {}),
    ...(query.expiry_status ? { expiry_status: query.expiry_status } : {}),
  };
}

function folderPathKeys(folderPath: ReturnType<typeof resolvePaperFolderPath> | null): {
  groupKey: string | null;
  categoryKey: string | null;
} {
  if (!folderPath || !folderPath.ok) return { groupKey: null, categoryKey: null };
  return {
    groupKey: folderPath.groupKey ?? null,
    categoryKey: folderPath.categoryKey ?? null,
  };
}

interface ListInputs {
  summaries: Awaited<ReturnType<typeof listDocumentSummaries>>;
  holders: DocumentHolderListItem[];
  available: boolean;
  today: string;
}

function emptyListData(
  view: PaperViewMode,
  inputs: ListInputs,
  filterError: string,
): PaperListData {
  return {
    today: inputs.today,
    rows: [],
    dueSoon: [],
    holders: inputs.holders,
    available: inputs.available,
    filterError,
    view,
    folders: [],
    folderGroupKey: null,
    folderCategoryKey: null,
  };
}

function folderListData({
  inputs,
  locale,
  query,
  catalogue,
  folderPath,
}: {
  inputs: ListInputs;
  locale: string;
  query: PaperListQuery;
  catalogue: Catalogue;
  folderPath: ReturnType<typeof resolvePaperFolderPath> | null;
}): PaperListData {
  const base = listDocuments(
    inputs.summaries,
    baseListOptions(query, locale, inputs.today),
  );
  const folders = buildPaperFolders(
    catalogue,
    base.map((item) => item.document.category_key),
  );
  const { groupKey, categoryKey } = folderPathKeys(folderPath);
  const rows = categoryKey
    ? base.filter((item) => item.document.category_key === categoryKey)
    : [];
  return {
    today: inputs.today,
    rows: rows.map(listRowOf),
    dueSoon: dueSoonItems(inputs.summaries, locale, inputs.today),
    holders: inputs.holders,
    available: inputs.available,
    filterError: null,
    view: "folders",
    folders,
    folderGroupKey: groupKey,
    folderCategoryKey: categoryKey,
  };
}

function allListData(
  inputs: ListInputs,
  locale: string,
  query: PaperListQuery,
): PaperListData {
  const options = {
    ...baseListOptions(query, locale, inputs.today),
    ...(query.category_key ? { category_key: query.category_key } : {}),
    ...(query.group_key ? { group_key: query.group_key } : {}),
  };
  const projected = listDocuments(inputs.summaries, options);
  return {
    today: inputs.today,
    rows: projected.map(listRowOf),
    dueSoon: dueSoonItems(inputs.summaries, locale, inputs.today),
    holders: inputs.holders,
    available: inputs.available,
    filterError: null,
    view: "all",
    folders: [],
    folderGroupKey: null,
    folderCategoryKey: null,
  };
}

/**
 * The PWA list: visible summaries filtered by category, group, state and
 * expiry band, ordered by expiry or by the closed category order, plus the
 * due-soon window computed from every visible document. In the folder view
 * the same visible rows feed the catalogue folder counts (without the folder
 * path itself), and an opened category projects only its rows. Never selects
 * the full number; the row carries only `number_last4`.
 */
export async function loadPaperList(
  user: PanelUser,
  locale: string,
  query: PaperListQuery,
): Promise<PaperListData | null> {
  const access = await paperAccess(user, locale, "read");
  if (!access) return null;
  const { deps } = access;
  const catalogue = localizedCatalogue(locale);
  const state = listViewState(query, catalogue);
  const [summaries, holders, available, today] = await Promise.all([
    listDocumentSummaries(deps, user.id),
    safeHolders(deps, user.id),
    safeAvailability(deps, user.id),
    instanceToday(deps, deps.db),
  ]);
  const inputs: ListInputs = { summaries, holders, available, today };
  if (state.filterError) return emptyListData(state.view, inputs, state.filterError);
  if (state.view === "folders" && state.folderPath && state.folderPath.ok) {
    return folderListData({ inputs, locale, query, catalogue, folderPath: state.folderPath });
  }
  return allListData(inputs, locale, query);
}

export interface PaperDetailData {
  view: DocumentView;
  link: DocumentEventLinkView | null;
  cycles: DocumentRenewalCycle[];
  today: string;
}

/** One visible document with its link view, renewal history and today. */
export async function loadPaperDetail(
  user: PanelUser,
  locale: string,
  documentId: string,
): Promise<PaperDetailData | null> {
  if (!UUID.test(documentId)) return null;
  const access = await paperAccess(user, locale, "read");
  if (!access) return null;
  const { deps } = access;
  try {
    const [today, detail] = await Promise.all([
      instanceToday(deps, deps.db),
      getDocumentDetail(deps, user.id, documentId),
    ]);
    const cycles = await safeHistory(deps, documentId);
    return {
      view: presentDocument(detail.document, { locale, today }),
      link: detail.event_link,
      cycles,
      today,
    };
  } catch (error) {
    if (error instanceof DocumentsDomainError && error.code === "not_found") return null;
    throw error;
  }
}

export interface PaperCreateFormData {
  holders: DocumentHolderListItem[];
  available: boolean;
  defaultVisibility: "household" | "private";
}

/** The holders, default visibility and event availability for the create form. */
export async function loadPaperCreateForm(
  user: PanelUser,
  locale: string,
): Promise<PaperCreateFormData | null> {
  const access = await paperAccess(user, locale, "read");
  if (!access) return null;
  const { deps } = access;
  const [holders, available, defaultVisibility] = await Promise.all([
    safeHolders(deps, user.id),
    safeAvailability(deps, user.id),
    safeDefaultVisibility(deps),
  ]);
  return { holders, available, defaultVisibility };
}

export interface PaperEditFormData {
  view: DocumentView;
  available: boolean;
}

/** One visible document plus event availability for the edit form. */
export async function loadPaperEditForm(
  user: PanelUser,
  locale: string,
  documentId: string,
): Promise<PaperEditFormData | null> {
  if (!UUID.test(documentId)) return null;
  const access = await paperAccess(user, locale, "read");
  if (!access) return null;
  const { deps } = access;
  try {
    const [today, detail, available] = await Promise.all([
      instanceToday(deps, deps.db),
      getDocumentDetail(deps, user.id, documentId),
      safeAvailability(deps, user.id),
    ]);
    return {
      view: presentDocument(detail.document, { locale, today }),
      available,
    };
  } catch (error) {
    if (error instanceof DocumentsDomainError && error.code === "not_found") return null;
    throw error;
  }
}

/* ===== Writes: same use cases and module gate as the API ===== */

export async function createPaper(
  user: PanelUser,
  locale: string,
  input: CreateDocumentInput,
): Promise<{ id: string }> {
  const { deps } = await requireWrite(user, locale);
  const result = await createDocument(deps, user.id, { ...input, locale });
  return { id: result.document.id };
}

export async function updatePaper(
  user: PanelUser,
  locale: string,
  documentId: string,
  input: UpdateDocumentInput,
): Promise<{ id: string }> {
  const { deps } = await requireWrite(user, locale);
  const result = await updateDocument(deps, user.id, documentId, { ...input, locale });
  return { id: result.document.id };
}

export async function deletePaper(user: PanelUser, documentId: string): Promise<void> {
  const { deps } = await requireWrite(user, "en");
  await deleteDocument(deps, user.id, documentId);
}

export async function renewPaper(
  user: PanelUser,
  documentId: string,
  input: RenewalActionInput,
): Promise<void> {
  const { deps } = await requireWrite(user, "en");
  await applyRenewalAction(deps, user.id, documentId, input);
}

export async function archivePaper(
  user: PanelUser,
  documentId: string,
  archived: boolean,
): Promise<void> {
  const { deps } = await requireWrite(user, "en");
  await archiveDocument(deps, user.id, documentId, archived);
}

export async function setPaperAlerts(
  user: PanelUser,
  locale: string,
  documentId: string,
  enabled: boolean,
): Promise<void> {
  const { deps } = await requireWrite(user, locale);
  if (enabled) await enableDocumentAlerts(deps, user.id, documentId, { locale });
  else await disableDocumentAlerts(deps, user.id, documentId);
}
