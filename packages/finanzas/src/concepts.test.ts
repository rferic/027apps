import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import {
  SEEDED_CONCEPT_PATTERNS,
  listConceptPatterns,
  setConceptPatternVariable,
  upsertConceptPatternFlag,
} from "./concepts";

const CONCEPT = "66666666-6666-4666-8666-111111111111";
const ACTOR = "33333333-3333-4333-8333-333333333333";
const NOW = new Date("2026-12-14T10:00:00.000Z");

function row(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: CONCEPT,
    pattern: "bizum",
    match: "prefix",
    category_variable: true,
    reason: "Generic bank pattern: the category is variable by default.",
    source: "seed",
    updated_by: null,
    created_at: "2026-12-14T09:00:00.000Z",
    updated_at: "2026-12-14T09:00:00.000Z",
    ...overrides,
  };
}

function fakeDb(options: { rows?: Record<string, unknown>[] } = {}): {
  db: QueryClient;
  statements: { sql: string; params: unknown[] }[];
} {
  const statements: { sql: string; params: unknown[] }[] = [];
  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (sql.includes("insert into module_finanzas.concept_patterns")) {
        return { rows: options.rows ?? [row()] };
      }
      if (sql.includes("update module_finanzas.concept_patterns")) {
        return { rows: options.rows ?? [row()] };
      }
      if (sql.includes("from module_finanzas.concept_patterns")) {
        return { rows: options.rows ?? [row()] };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  return { db, statements };
}

async function domainError(run: () => Promise<unknown>): Promise<DomainError> {
  return run().then(
    () => {
      throw new Error("expected a DomainError");
    },
    (error: unknown) => {
      if (error instanceof DomainError) return error;
      throw error;
    },
  );
}

describe("concept dictionary service", () => {
  it("ships the seeded variable patterns (core names and variants)", () => {
    expect(SEEDED_CONCEPT_PATTERNS).toHaveLength(27);
    expect(SEEDED_CONCEPT_PATTERNS.every((pattern) => pattern.pattern === pattern.pattern.toLowerCase())).toBe(true);
    expect(SEEDED_CONCEPT_PATTERNS.find((pattern) => pattern.pattern === "bizum")).toEqual({
      pattern: "bizum",
      match: "prefix",
    });
  });

  it("lists the dictionary and can filter to variable rows", async () => {
    const { db, statements } = fakeDb();
    const concepts = await listConceptPatterns({ db });
    expect(concepts).toHaveLength(1);
    expect(concepts[0]).toMatchObject({
      id: CONCEPT,
      pattern: "bizum",
      match: "prefix",
      category_variable: true,
      reason: "Generic bank pattern: the category is variable by default.",
      source: "seed",
      updated_by: null,
    });
    expect(statements[0]!.sql).toContain("($1::boolean is null or category_variable = $1)");
    expect(statements[0]!.params).toEqual([null]);

    await listConceptPatterns({ db }, { categoryVariable: true });
    expect(statements[1]!.params).toEqual([true]);
  });

  it("toggles the flag and records actor, timestamp and reason", async () => {
    const { db, statements } = fakeDb({
      rows: [
        row({
          category_variable: false,
          reason: "Unmarked as a variable category in the panel",
          source: "panel",
          updated_by: ACTOR,
          updated_at: "2026-12-14T10:00:00.000Z",
        }),
      ],
    });
    const updated = await setConceptPatternVariable(
      { db, now: () => NOW },
      ACTOR,
      CONCEPT,
      { category_variable: false },
    );
    expect(updated).toMatchObject({
      id: CONCEPT,
      category_variable: false,
      source: "panel",
      updated_by: ACTOR,
      updated_at: "2026-12-14T10:00:00.000Z",
    });
    expect(statements[0]!.sql).toContain("updated_by = $4");
    expect(statements[0]!.params).toEqual([
      CONCEPT,
      false,
      "Unmarked as a variable category in the panel",
      ACTOR,
      "2026-12-14T10:00:00.000Z",
    ]);
  });

  it("upserts the flag from a review confirmation with actor and timestamp", async () => {
    const { db, statements } = fakeDb({
      rows: [row({ category_variable: false, source: "review", updated_by: ACTOR, updated_at: "2026-12-14T10:00:00.000Z" })],
    });
    const result = await upsertConceptPatternFlag(db, {
      pattern: "bizum maria garcia",
      categoryVariable: false,
      reason: "Remembered as a fixed category in the review",
      source: "review",
      actorId: ACTOR,
      now: "2026-12-14T10:00:00.000Z",
      id: CONCEPT,
    });
    expect(result).toMatchObject({
      category_variable: false,
      source: "review",
      updated_by: ACTOR,
      updated_at: "2026-12-14T10:00:00.000Z",
    });
    expect(statements[0]!.sql).toContain("on conflict (pattern, match) do update");
    expect(statements[0]!.params).toEqual([
      CONCEPT,
      "bizum maria garcia",
      false,
      "Remembered as a fixed category in the review",
      "review",
      ACTOR,
      "2026-12-14T10:00:00.000Z",
    ]);
  });

  it("rejects malformed ids and missing rows", async () => {
    const { db } = fakeDb();
    expect(
      (await domainError(() => setConceptPatternVariable({ db }, ACTOR, "nope", { category_variable: true })))
        .code,
    ).toBe("validation_failed");
    const missing = fakeDb({ rows: [] });
    expect(
      (
        await domainError(() =>
          setConceptPatternVariable({ db: missing.db }, ACTOR, CONCEPT, { category_variable: false }),
        )
      ).code,
    ).toBe("not_found");
  });
});
