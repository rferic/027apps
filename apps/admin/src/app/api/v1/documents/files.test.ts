import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Documents has no file routes (spec 2026-12-14 §2.1, §10.1): every published
 * /documents operation speaks JSON only, no handler reads multipart or file
 * bytes, and there is no `GET /documents/{id}/file` path or file field in the
 * DTOs. The full number appears only in the reveal response.
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../../../../../../");
const OPENAPI = JSON.parse(
  readFileSync(path.join(REPO_ROOT, "docs/api/openapi.json"), "utf8"),
) as {
  paths: Record<string, Record<string, Record<string, unknown>>>;
  components: { schemas: Record<string, Record<string, unknown>> };
};

function walk(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.name === "route.ts") files.push(full);
  }
  return files;
}

function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.entries(record).flatMap(([key, entry]) => [key, ...keysOf(entry)]);
  }
  return [];
}

describe("Documents API file contract", () => {
  it("has no file/upload route files and reads no multipart or binary body", () => {
    const files = walk(HERE);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const segments = path.relative(HERE, file).split(path.sep).map((part) => part.toLowerCase());
      for (const forbidden of ["file", "files", "attachment", "attachments", "upload", "uploads"]) {
        expect(segments, file).not.toContain(forbidden);
      }
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/formData\s*\(/);
      expect(source, file).not.toMatch(/bodyMode\s*:\s*["']multipart["']/);
      expect(source, file).not.toMatch(/arrayBuffer\s*\(/);
      expect(source, file).not.toMatch(/\bmultipart\b/);
    }
  });

  it("publishes exactly the JSON-only /documents operations without a file route", () => {
    const paths = Object.keys(OPENAPI.paths)
      .filter((route) => route === "/documents" || route.startsWith("/documents/"))
      .sort();
    expect(paths).toEqual(
      [
        "/documents",
        "/documents/{id}",
        "/documents/{id}/number",
        "/documents/{id}/renewal",
        "/documents/{id}/archive",
        "/documents/{id}/event",
        "/documents/categories",
        "/documents/holders",
        "/documents/holders/{id}",
      ].sort(),
    );
    expect(OPENAPI.paths["/documents/{id}/file"]).toBeUndefined();
    expect(OPENAPI.paths["/documents/{id}/files"]).toBeUndefined();

    for (const route of paths) {
      for (const [method, operation] of Object.entries(OPENAPI.paths[route]!)) {
        const requestBody = (operation as { requestBody?: { content?: Record<string, unknown> } })
          .requestBody;
        if (requestBody?.content) {
          expect(Object.keys(requestBody.content), `${method} ${route}`).toEqual(["application/json"]);
        }
      }
    }
  });

  it("never exposes a number or file field in the document DTOs", () => {
    const documentSchemas = Object.entries(OPENAPI.components.schemas).filter(([name]) =>
      name.startsWith("Document"),
    );
    expect(documentSchemas.length).toBeGreaterThan(0);
    for (const [name, schema] of documentSchemas) {
      const keys = keysOf(schema);
      for (const forbidden of ["files", "attachments", "file", "attachment"]) {
        expect(keys, name).not.toContain(forbidden);
      }
    }
    const document = OPENAPI.components.schemas.Document as {
      properties?: Record<string, unknown>;
    };
    expect(document?.properties).toBeDefined();
    expect(document.properties).not.toHaveProperty("number");
    expect(document.properties).toHaveProperty("number_last4");
  });
});
