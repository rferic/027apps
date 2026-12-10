import { describe, expect, it } from "vitest";
import { validateManifest } from "@027apps/core/modules/manifest.js";
import { mcpModuleInfoFor } from "./module-info";

/** A package manifest as the installer accepts it, with its English sentence. */
const FIXTURE = validateManifest({
  key: "demo-module",
  name: "DemoModule",
  branding: { description: "A demo module.", icon: "assets/icon.svg", color: "teal" },
  version: "1.0.0",
  contract: 1,
  is_public: true,
  i18n: ["en", "es"],
  mcp: {
    description: "Shared expenses between friends and family.",
    questions: ["Who owes whom?"],
  },
  docs: { readme: "README.md" },
});

const DEFINITION = { key: "demo-module", slug: "demo" };

describe("mcpModuleInfoFor", () => {
  it("shows the instance's name for the reader's language", () => {
    const info = mcpModuleInfoFor(DEFINITION, FIXTURE, "es", { es: "Gastos" });

    expect(info.name).toBe("Gastos");
    expect(info.key).toBe("demo-module");
    expect(info.slug).toBe("demo");
  });

  it("never shows the manifest's English sentence outside English", () => {
    const info = mcpModuleInfoFor(DEFINITION, FIXTURE, "es", { es: "Gastos" });

    expect(info.description).toBe("");
    expect(info.description).not.toContain("Shared expenses");
  });

  it("keeps the package's own sentence for an English reader", () => {
    const info = mcpModuleInfoFor(DEFINITION, FIXTURE, "en");

    expect(info.name).toBe("DemoModule");
    expect(info.description).toBe("Shared expenses between friends and family.");
  });

  it("falls back to the package name when the language has no rename", () => {
    const info = mcpModuleInfoFor(DEFINITION, FIXTURE, "ca", { es: "Gastos" });

    expect(info.name).toBe("DemoModule");
  });

  it("falls back to the slug when the package is missing", () => {
    expect(mcpModuleInfoFor(DEFINITION, null, "es", { es: "  " }).name).toBe("demo");
  });
});
