import { describe, expect, it } from "vitest";
import { localizedCatalogue } from "./catalogue";
import { buildPaperFolders, resolvePaperFolderPath } from "./folders";

const CATALOGUE = localizedCatalogue("en");

describe("buildPaperFolders", () => {
  it("keeps the closed catalogue order and counts visible documents per category and group", () => {
    const folders = buildPaperFolders(CATALOGUE, [
      "personal.dni",
      "personal.passport",
      "vehicle.insurance",
      "vehicle.insurance",
    ]);
    expect(folders).toHaveLength(10);
    expect(folders.map((group) => group.key)).toEqual(CATALOGUE.groups.map((group) => group.key));
    const personal = folders.find((group) => group.key === "personal");
    expect(personal).toMatchObject({
      label: "Personal and identity",
      color: "sky",
      icon: "user",
      count: 2,
    });
    const expectedPersonal = CATALOGUE.categories.filter(
      (category) => category.group_key === "personal",
    );
    expect(personal?.categories).toHaveLength(expectedPersonal.length);
    expect(personal?.categories.map((category) => category.key)).toEqual(
      expectedPersonal.map((category) => category.key),
    );
    expect(personal?.categories.find((category) => category.key === "personal.dni")).toMatchObject({
      label: "Identity card",
      color: "sky",
      icon: "id-card",
      count: 1,
    });
    const vehicle = folders.find((group) => group.key === "vehicle");
    expect(vehicle?.count).toBe(2);
    expect(vehicle?.categories.find((category) => category.key === "vehicle.insurance")?.count).toBe(2);
    const empty = folders.find((group) => group.key === "education");
    expect(empty?.count).toBe(0);
    expect(empty?.categories.every((category) => category.count === 0)).toBe(true);
    expect(folders.reduce((sum, group) => sum + group.count, 0)).toBe(4);
  });

  it("sums 39 categories across 10 groups and ignores keys outside the catalogue", () => {
    const folders = buildPaperFolders(CATALOGUE, ["personal.dni", "not.a.category"]);
    expect(folders).toHaveLength(10);
    expect(folders.reduce((sum, group) => sum + group.categories.length, 0)).toBe(39);
    expect(folders.reduce((sum, group) => sum + group.count, 0)).toBe(1);
  });
});

describe("resolvePaperFolderPath", () => {
  it("accepts the root, a group and a category under its group", () => {
    expect(resolvePaperFolderPath(CATALOGUE, undefined, undefined)).toEqual({ ok: true });
    expect(resolvePaperFolderPath(CATALOGUE, "vehicle", undefined)).toEqual({
      ok: true,
      groupKey: "vehicle",
    });
    expect(resolvePaperFolderPath(CATALOGUE, "vehicle", "vehicle.insurance")).toEqual({
      ok: true,
      groupKey: "vehicle",
      categoryKey: "vehicle.insurance",
    });
    // A lone category resolves to its own group.
    expect(resolvePaperFolderPath(CATALOGUE, undefined, "vehicle.insurance")).toEqual({
      ok: true,
      groupKey: "vehicle",
      categoryKey: "vehicle.insurance",
    });
  });

  it("rejects unknown groups, unknown categories and mismatched pairs", () => {
    expect(resolvePaperFolderPath(CATALOGUE, "gone", undefined)).toEqual({ ok: false });
    expect(resolvePaperFolderPath(CATALOGUE, "vehicle", "vehicle.gone")).toEqual({ ok: false });
    expect(resolvePaperFolderPath(CATALOGUE, "personal", "vehicle.insurance")).toEqual({
      ok: false,
    });
  });
});
