import { describe, expect, it } from "vitest";
import { checkLandingContent } from "../../../../scripts/check-landing-content.mjs";

const moduleCard = {
  key: "finances",
  status: "available",
  surface: "both",
  order: 1,
  name: "Finances",
  heroTabId: "finances",
  tagline: "Know where the money goes.",
  description: "Shared groups and bank accounts.",
  features: ["One", "Two", "Three"],
  showcase: {
    hero: { light: "/showcase/a-light.png", dark: "/showcase/a-dark.png", alt: "Finances", caption: "Hero" },
    shots: [
      { light: "/showcase/b-light.png", dark: "/showcase/b-dark.png", alt: "Finances · Report", label: "Report" },
    ],
  },
  selfHost: "Shared groups and statements.",
};

const locales = {
  es: {
    "Know where the money goes.": "Sabe a dónde va el dinero.",
    "Shared groups and statements.": "Grupos compartidos y extractos.",
  },
  ca: {
    "Know where the money goes.": "Sap on van els diners.",
    "Shared groups and statements.": "Grups compartits i extractes.",
  },
  gl: {
    "Know where the money goes.": "Sabe a onde vai o diñeiro.",
    "Shared groups and statements.": "Grupos compartidos e extractos.",
  },
  eu: {
    "Know where the money goes.": "Jakin dirua nora doan.",
    "Shared groups and statements.": "Talde partekatuak eta estraktuak.",
  },
  pt: {
    "Know where the money goes.": "Saiba para onde vai o dinheiro.",
    "Shared groups and statements.": "Grupos partilhados e extratos.",
  },
  fr: {
    "Know where the money goes.": "Savoir où passe l'argent.",
    "Shared groups and statements.": "Groupes partagés et relevés.",
  },
  it: {
    "Know where the money goes.": "Scopri dove vanno i soldi.",
    "Shared groups and statements.": "Gruppi condivisi ed estratti.",
  },
  de: {
    "Know where the money goes.": "Wissen, wohin das Geld geht.",
    "Shared groups and statements.": "Geteilte Gruppen und Auszüge.",
  },
};

function input(overrides: Record<string, unknown> = {}) {
  return {
    modules: [moduleCard],
    keys: ["Know where the money goes.", "Shared groups and statements."],
    packagedModules: [{ key: "finances" }],
    catalog: ["Know where the money goes.", "Shared groups and statements."],
    locales,
    captureExists: () => true,
    ...overrides,
  };
}

describe("checkLandingContent", () => {
  it("passes with a complete card and every translation", () => {
    expect(checkLandingContent(input()).errors).toEqual([]);
  });

  it("fails when a packaged module has no landing card", () => {
    const result = checkLandingContent(input({ packagedModules: [{ key: "finances" }, { key: "papers" }] }));

    expect(result.errors.join(" ")).toContain('module "papers"');
    expect(result.errors.join(" ")).toContain("no landing card");
  });

  it("fails when an available card is missing part of its ficha", () => {
    const result = checkLandingContent(
      input({ modules: [{ ...moduleCard, tagline: "", showcase: { hero: moduleCard.showcase.hero, shots: [] } }] }),
    );

    expect(result.errors.join(" ")).toContain("tagline");
    expect(result.errors.join(" ")).toContain("shots");
  });

  it("fails when a capture file does not exist", () => {
    const result = checkLandingContent(input({ captureExists: () => false }));

    expect(result.errors.join(" ")).toContain("capture not found");
  });

  it("fails when a used key is missing from the English catalog", () => {
    const result = checkLandingContent(
      input({ catalog: ["Know where the money goes."] }),
    );

    expect(result.errors.join(" ")).toContain("Shared groups and statements.");
    expect(result.errors.join(" ")).toContain("catalog.en.json");
  });

  it("fails when a language is missing a translation", () => {
    const result = checkLandingContent(
      input({ locales: { ...locales, de: { "Know where the money goes.": "Wissen, wohin das Geld geht." } } }),
    );

    expect(result.errors.join(" ")).toContain('de: missing translation for "Shared groups and statements."');
  });

  it("fails when a translation is empty", () => {
    const result = checkLandingContent(
      input({ locales: { ...locales, fr: { ...locales.fr, "Shared groups and statements.": "  " } } }),
    );

    expect(result.errors.join(" ")).toContain('fr: missing translation for "Shared groups and statements."');
  });
});
