import { describe, expect, it } from "vitest";
import {
  addGuestName,
  addParticipantUser,
  filterParticipantCandidates,
  formatGuestNames,
  normalizeParticipantSearch,
  parseGuestNames,
  removeGuestName,
  removeParticipantUser,
  toggleParticipantUser,
} from "./participants.js";

const CANDIDATES = [
  { id: "u-1", displayName: "José Pérez" },
  { id: "u-2", displayName: "Ana López", email: "ana@example.com" },
  { id: "u-3", displayName: "Luis" },
];

describe("participant search", () => {
  it("normalizes accents and case", () => {
    expect(normalizeParticipantSearch("  José  ")).toBe("jose");
    expect(normalizeParticipantSearch("ANA")).toBe("ana");
  });

  it("filters by display name accent-insensitively and excludes selected people", () => {
    expect(filterParticipantCandidates(CANDIDATES, "jose", new Set()).map((c) => c.id)).toEqual([
      "u-1",
    ]);
    expect(filterParticipantCandidates(CANDIDATES, "lopez", new Set()).map((c) => c.id)).toEqual([
      "u-2",
    ]);
    expect(
      filterParticipantCandidates(CANDIDATES, "", new Set(["u-2"])).map((c) => c.id),
    ).toEqual(["u-1", "u-3"]);
  });

  it("also matches the email when the candidate exposes one", () => {
    expect(
      filterParticipantCandidates(CANDIDATES, "ana@example", new Set()).map((c) => c.id),
    ).toEqual(["u-2"]);
    expect(filterParticipantCandidates(CANDIDATES, "nobody", new Set())).toEqual([]);
  });
});

describe("participant selection", () => {
  it("adds, removes and toggles people without duplicates", () => {
    const ana = { id: "u-2", displayName: "Ana" };
    const luis = { id: "u-3", displayName: "Luis" };
    let selected = addParticipantUser([], ana);
    selected = addParticipantUser(selected, ana);
    expect(selected).toEqual([ana]);
    selected = toggleParticipantUser(selected, luis);
    expect(selected).toEqual([ana, luis]);
    selected = toggleParticipantUser(selected, ana);
    expect(selected).toEqual([luis]);
    expect(removeParticipantUser(selected, "u-3")).toEqual([]);
  });
});

describe("guest names", () => {
  it("adds trimmed unique names, parses comma lists and formats them back", () => {
    expect(addGuestName([], "  Abuela ")).toEqual(["Abuela"]);
    expect(addGuestName(["Abuela"], "abuela")).toEqual(["Abuela"]);
    expect(addGuestName(["Abuela"], "   ")).toEqual(["Abuela"]);
    expect(parseGuestNames("Abuela, Tía Ana , , abuela")).toEqual(["Abuela", "Tía Ana"]);
    expect(formatGuestNames(["Abuela", "Tía Ana"])).toBe("Abuela, Tía Ana");
    expect(removeGuestName(["Abuela", "Tía Ana"], "tía ana")).toEqual(["Abuela"]);
  });
});
