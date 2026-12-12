import { describe, expect, it } from "vitest";
import { appModuleFor, appModuleName } from "./module-name";
import type { AppModule } from "./types";

function appModule(overrides: Partial<AppModule> = {}): AppModule {
  return {
    key: "owe-no",
    name: "Gastos",
    version: "1.4.0",
    state: "active",
    actions: [],
    color: "emerald",
    iconSvg: null,
    ...overrides,
  };
}

describe("appModuleName", () => {
  it("uses the instance's resolved name, never the factory one", () => {
    const modules = [appModule({ key: "owe-no", name: "Gastos" })];

    expect(appModuleName(modules, "owe-no", "OweNo")).toBe("Gastos");
  });

  it("keeps the factory name only when the list does not carry the module", () => {
    expect(appModuleName([], "owe-no", "OweNo")).toBe("OweNo");
    expect(appModuleName([appModule({ key: "todo", name: "Tareas" })], "owe-no", "OweNo")).toBe(
      "OweNo",
    );
  });

  it("finds the module by its technical key, not by its public name", () => {
    const modules = [appModule({ key: "todo", name: "Tareas" }), appModule()];

    expect(appModuleFor(modules, "todo")?.name).toBe("Tareas");
    expect(appModuleFor(modules, "Tareas")).toBeUndefined();
  });
});
