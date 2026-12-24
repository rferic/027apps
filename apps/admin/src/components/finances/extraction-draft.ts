import type {
  ExtractionPartResult,
  ExtractionPlanResponse,
} from "@/lib/finances-client";

/**
 * Local persistence for the whole in-progress import (PWA). Stores the
 * statement bytes, the signed chunk plan and every finished chunk outcome in
 * IndexedDB so a long analysis can resume after backgrounding, reload or tab
 * close. Cleared when the review draft is saved, on explicit cancel, or when
 * records are corrupt. Server-side nothing is stored.
 */

export type FinancesExtractionPlan = Extract<ExtractionPlanResponse, { mode: "chunked" }>;

export interface FinancesExtractionJobRecord {
  version: 1;
  accountId: string;
  bankAccountId: string;
  fileName: string;
  mime: string;
  bytes: ArrayBuffer;
  plan: FinancesExtractionPlan | null;
  parts: ExtractionPartResult[];
  updatedAt: number;
}

const DB_NAME = "027apps-finances-import";
const DB_VERSION = 1;
const STORE = "extraction-jobs";

/** A persisted statement is dropped after 24 hours at rest (F-05). */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function financesExtractionJobKey(userId: string, accountId: string): string {
  return `extraction:${userId}:${accountId}`;
}

function indexedDb(): IDBFactory | null {
  try {
    if (typeof indexedDB === "undefined") return null;
    return indexedDB;
  } catch {
    return null;
  }
}

function openDatabase(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    const factory = indexedDb();
    if (!factory) {
      resolve(null);
      return;
    }
    try {
      const request = factory.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

// eslint-disable-next-line complexity
function validJob(value: unknown): value is FinancesExtractionJobRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const job = value as Record<string, unknown>;
  if (job.version !== 1) return false;
  if (
    typeof job.accountId !== "string" ||
    typeof job.bankAccountId !== "string" ||
    typeof job.fileName !== "string" ||
    typeof job.mime !== "string"
  ) {
    return false;
  }
  if (!(job.bytes instanceof ArrayBuffer)) return false;
  if (!Array.isArray(job.parts)) return false;
  if (job.plan !== null && typeof job.plan !== "object") return false;
  return true;
}

export async function saveFinancesExtractionJob(
  key: string,
  job: FinancesExtractionJobRecord,
): Promise<void> {
  const db = await openDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(job, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    } finally {
      db.close();
    }
  });
}

export async function loadFinancesExtractionJob(
  key: string,
): Promise<FinancesExtractionJobRecord | null> {
  const db = await openDatabase();
  if (!db) return null;
  const value = await new Promise<unknown>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    } finally {
      db.close();
    }
  });
  if (value === undefined || value === null) return null;
  if (!validJob(value)) {
    await clearFinancesExtractionJob(key);
    return null;
  }
  // F-05: the persisted statement bytes are sensitive; discard after the TTL.
  if (Date.now() - value.updatedAt > MAX_AGE_MS) {
    await clearFinancesExtractionJob(key);
    return null;
  }
  return { ...value, bytes: value.bytes as ArrayBuffer };
}

export async function clearFinancesExtractionJob(key: string): Promise<void> {
  const db = await openDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    } finally {
      db.close();
    }
  });
}

/** Removes every saved extraction job for one user (logout/account change, F-05). */
export async function clearFinancesExtractionJobsForUser(userId: string): Promise<void> {
  const db = await openDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const prefix = `extraction:${userId}:`;
      const request = store.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (cursor) {
          if (typeof cursor.key === "string" && cursor.key.startsWith(prefix)) cursor.delete();
          cursor.continue();
          return;
        }
        resolve();
      };
      request.onerror = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    } finally {
      db.close();
    }
  });
}
