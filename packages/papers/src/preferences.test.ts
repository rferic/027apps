import { describe, expect, it } from "vitest";
import {
  PAPER_VIEW_STORAGE_KEY,
  paperViewMemoryAction,
  paperViewSearchParams,
  parsePaperViewPreference,
  readPaperViewPreference,
  serializePaperViewPreference,
  validatePaperViewPreference,
  writePaperViewPreference,
  type PaperViewStorage,
} from "./preferences";

const CATALOGUE = {
  groups: [{ key: "personal" }, { key: "vehicle" }, { key: "other" }],
  categories: [
    { key: "personal.dni", group_key: "personal" },
    { key: "vehicle.insurance", group_key: "vehicle" },
    { key: "other.other", group_key: "other" },
  ],
};

function memoryStorage(initial: Record<string, string> = {}): PaperViewStorage & {
  values: Map<string, string>;
} {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe("paper view preference storage", () => {
  it("defaults to All for missing, malformed and unknown values", () => {
    for (const raw of [
      null,
      undefined,
      "",
      "not json",
      "[]",
      "null",
      JSON.stringify({ view: "unknown" }),
      JSON.stringify({ view: "folders", groupKey: 4 }),
      JSON.stringify({ view: "folders", categoryKey: "vehicle.insurance" }),
      JSON.stringify({ view: "folders", groupKey: "has space" }),
    ]) {
      expect(parsePaperViewPreference(raw)).toEqual({ view: "all" });
    }
  });

  it("round-trips All, the folder root and the last group/category", () => {
    const root = { view: "folders" as const };
    const group = { view: "folders" as const, groupKey: "vehicle" };
    const category = {
      view: "folders" as const,
      groupKey: "vehicle",
      categoryKey: "vehicle.insurance",
    };
    expect(parsePaperViewPreference(serializePaperViewPreference(root))).toEqual(root);
    expect(parsePaperViewPreference(serializePaperViewPreference(group))).toEqual(group);
    expect(parsePaperViewPreference(serializePaperViewPreference(category))).toEqual(category);
    expect(parsePaperViewPreference(serializePaperViewPreference({ view: "all" }))).toEqual({
      view: "all",
    });
  });

  it("writes and reads through a storage without touching other keys", () => {
    const storage = memoryStorage({ other: "keep" });
    writePaperViewPreference(storage, {
      view: "folders",
      groupKey: "vehicle",
      categoryKey: "vehicle.insurance",
    });
    expect(storage.values.get("other")).toBe("keep");
    expect(readPaperViewPreference(storage)).toEqual({
      view: "folders",
      groupKey: "vehicle",
      categoryKey: "vehicle.insurance",
    });
    expect(readPaperViewPreference(null)).toEqual({ view: "all" });
  });

  it("ignores a storage that throws", () => {
    const broken: PaperViewStorage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(readPaperViewPreference(broken)).toEqual({ view: "all" });
    expect(() => writePaperViewPreference(broken, { view: "folders" })).not.toThrow();
  });

  it("validates against the closed catalogue and falls back to All", () => {
    expect(
      validatePaperViewPreference(
        { view: "folders", groupKey: "vehicle", categoryKey: "vehicle.insurance" },
        CATALOGUE,
      ),
    ).toEqual({ view: "folders", groupKey: "vehicle", categoryKey: "vehicle.insurance" });
    expect(validatePaperViewPreference({ view: "folders", groupKey: "vehicle" }, CATALOGUE)).toEqual(
      { view: "folders", groupKey: "vehicle" },
    );
    expect(validatePaperViewPreference({ view: "folders" }, CATALOGUE)).toEqual({
      view: "folders",
    });
    expect(
      validatePaperViewPreference({ view: "folders", groupKey: "gone" }, CATALOGUE),
    ).toEqual({ view: "all" });
    expect(
      validatePaperViewPreference(
        { view: "folders", groupKey: "personal", categoryKey: "vehicle.insurance" },
        CATALOGUE,
      ),
    ).toEqual({ view: "all" });
    expect(
      validatePaperViewPreference(
        { view: "folders", groupKey: "vehicle", categoryKey: "vehicle.gone" },
        CATALOGUE,
      ),
    ).toEqual({ view: "all" });
  });

  it("builds query params and preserves unrelated filters", () => {
    const folder = paperViewSearchParams(
      { view: "folders", groupKey: "vehicle", categoryKey: "vehicle.insurance" },
      "q=seguro&sort=category",
    );
    expect(folder.get("view")).toBe("folders");
    expect(folder.get("group_key")).toBe("vehicle");
    expect(folder.get("category_key")).toBe("vehicle.insurance");
    expect(folder.get("q")).toBe("seguro");
    expect(folder.get("sort")).toBe("category");

    const all = paperViewSearchParams(
      { view: "all" },
      "view=folders&group_key=vehicle&category_key=vehicle.insurance&q=seguro",
    );
    expect(all.get("view")).toBe("all");
    expect(all.get("group_key")).toBeNull();
    expect(all.get("category_key")).toBeNull();
    expect(all.get("q")).toBe("seguro");
  });
});

describe("paperViewMemoryAction", () => {
  it("syncs an explicit URL into storage without navigating", () => {
    const storage = memoryStorage();
    expect(
      paperViewMemoryAction({
        explicit: true,
        view: "folders",
        groupKey: "vehicle",
        categoryKey: "vehicle.insurance",
        catalogue: CATALOGUE,
        storage,
        pathname: "/panel/papers/papers",
        search: "?view=folders&group_key=vehicle&category_key=vehicle.insurance",
      }),
    ).toBeNull();
    expect(storage.values.get(PAPER_VIEW_STORAGE_KEY)).toBe(
      JSON.stringify({
        view: "folders",
        groupKey: "vehicle",
        categoryKey: "vehicle.insurance",
      }),
    );

    expect(
      paperViewMemoryAction({
        explicit: true,
        view: "all",
        catalogue: CATALOGUE,
        storage,
        pathname: "/app/papers",
        search: "?q=seguro",
      }),
    ).toBeNull();
    expect(storage.values.get(PAPER_VIEW_STORAGE_KEY)).toBe(JSON.stringify({ view: "all" }));
  });

  it("restores a stored folder view on a plain list visit", () => {
    const storage = memoryStorage({
      [PAPER_VIEW_STORAGE_KEY]: JSON.stringify({
        view: "folders",
        groupKey: "vehicle",
        categoryKey: "vehicle.insurance",
      }),
    });
    expect(
      paperViewMemoryAction({
        explicit: false,
        view: "all",
        catalogue: CATALOGUE,
        storage,
        pathname: "/panel/papers/papers",
        search: "",
      }),
    ).toBe("/panel/papers/papers?view=folders&group_key=vehicle&category_key=vehicle.insurance");
  });

  it("restores the folder root and stays on All when nothing is stored or valid", () => {
    const root = memoryStorage({
      [PAPER_VIEW_STORAGE_KEY]: JSON.stringify({ view: "folders" }),
    });
    expect(
      paperViewMemoryAction({
        explicit: false,
        view: "all",
        catalogue: CATALOGUE,
        storage: root,
        pathname: "/app/papers",
        search: "",
      }),
    ).toBe("/app/papers?view=folders");

    expect(
      paperViewMemoryAction({
        explicit: false,
        view: "all",
        catalogue: CATALOGUE,
        storage: memoryStorage({ [PAPER_VIEW_STORAGE_KEY]: "{broken" }),
        pathname: "/app/papers",
        search: "",
      }),
    ).toBeNull();
    expect(
      paperViewMemoryAction({
        explicit: false,
        view: "all",
        catalogue: CATALOGUE,
        storage: memoryStorage({
          [PAPER_VIEW_STORAGE_KEY]: JSON.stringify({ view: "folders", groupKey: "gone" }),
        }),
        pathname: "/app/papers",
        search: "",
      }),
    ).toBeNull();
  });
});
