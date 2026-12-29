import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  FINANCES_CATEGORIES,
  FINANCES_COLOR_SLOTS,
  FINANCES_GROUPS,
  FINANCES_LOCALES,
} from "./catalogue.generated";
import {
  FINANCES_ATTRIBUTE_DOMAINS,
  localizedCatalogue,
} from "./catalogue";
import { ICON_NAMES, iconPath, isIconName } from "@027apps/core/icons";
import { FINANCES_FALLBACK_ICON, isFinancesIconKey } from "./icons";

/**
 * The closed catalogue is content from the spec (§5.1): 14 groups and 69 leaves
 * with their keys, directions and nine-locale labels. The generated files are
 * compared against the spec table itself so a typo or a missing leaf fails here,
 * and the SQL seed must carry every key exactly once.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SPEC = resolve(ROOT, "../../docs/tasks/sprint-26-finanzas/spec.md");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"] as const;
const NEW_SHOPPING_KEYS = [
  "shopping.home",
  "shopping.sports",
  "shopping.toys",
  "shopping.books",
  "shopping.gifts",
  "shopping.jewelry",
  "shopping.pets",
  "shopping.general",
] as const;
const NEW_SHOPPING_KEY_SET = new Set<string>(NEW_SHOPPING_KEYS);
const NEW_TRANSFER_KEYS = ["otros.transferencias"] as const;
const NEW_TRANSFER_KEY_SET = new Set<string>(NEW_TRANSFER_KEYS);
const NEW_TRANSFER_LABELS: Record<string, string> = {
  en: "Transfers",
  es: "Transferencias",
  ca: "Transferències",
  it: "Trasferimenti",
  fr: "Virements",
  de: "Überweisungen",
  pt: "Transferências",
  gl: "Transferencias",
  eu: "Transferentziak",
};
const NEW_SHOPPING_LABELS: Record<string, Record<string, string>> = {
  "shopping.home": {
    en: "Home and furniture",
    es: "Hogar y muebles",
    ca: "Llar i mobles",
    it: "Casa e arredamento",
    fr: "Maison et mobilier",
    de: "Haus und Möbel",
    pt: "Casa e mobília",
    gl: "Lar e mobles",
    eu: "Etxea eta altzariak",
  },
  "shopping.sports": {
    en: "Sports and outdoor",
    es: "Deporte y aire libre",
    ca: "Esport i aire lliure",
    it: "Sport e aria aperta",
    fr: "Sport et plein air",
    de: "Sport und Outdoor",
    pt: "Desporto e ar livre",
    gl: "Deporte e aire libre",
    eu: "Kirola eta aire zabala",
  },
  "shopping.toys": {
    en: "Toys and games",
    es: "Juguetes y juegos",
    ca: "Joguines i jocs",
    it: "Giocattoli e giochi",
    fr: "Jouets et jeux",
    de: "Spielzeug und Spiele",
    pt: "Brinquedos e jogos",
    gl: "Xoguetes e xogos",
    eu: "Jostailuak eta jolasak",
  },
  "shopping.books": {
    en: "Books and stationery",
    es: "Libros y papelería",
    ca: "Llibres i papereria",
    it: "Libri e cartoleria",
    fr: "Livres et papeterie",
    de: "Bücher und Schreibwaren",
    pt: "Livros e papelaria",
    gl: "Libros e papelería",
    eu: "Liburuak eta papergintza",
  },
  "shopping.gifts": {
    en: "Gifts and flowers",
    es: "Regalos y flores",
    ca: "Regals i flors",
    it: "Regali e fiori",
    fr: "Cadeaux et fleurs",
    de: "Geschenke und Blumen",
    pt: "Presentes e flores",
    gl: "Regalos e flores",
    eu: "Opariak eta loreak",
  },
  "shopping.jewelry": {
    en: "Jewellery and accessories",
    es: "Joyería y complementos",
    ca: "Joieria i complements",
    it: "Gioielleria e accessori",
    fr: "Bijoux et accessoires",
    de: "Schmuck und Accessoires",
    pt: "Joalharia e acessórios",
    gl: "Xoiería e complementos",
    eu: "Bitxiak eta osagarriak",
  },
  "shopping.pets": {
    en: "Pet supplies",
    es: "Artículos para mascotas",
    ca: "Articles per a mascotes",
    it: "Prodotti per animali",
    fr: "Fournitures pour animaux",
    de: "Tierbedarf",
    pt: "Artigos para animais",
    gl: "Artigos para mascotas",
    eu: "Maskoten osagarriak",
  },
  "shopping.general": {
    en: "General shopping",
    es: "Compras generales",
    ca: "Compres generals",
    it: "Acquisti generali",
    fr: "Achats divers",
    de: "Allgemeine Einkäufe",
    pt: "Compras gerais",
    gl: "Compras xerais",
    eu: "Erosketa orokorrak",
  },
};
const NEW_SHOPPING_ICONS: Record<string, string> = {
  "shopping.home": "armchair",
  "shopping.sports": "dumbbell",
  "shopping.toys": "shapes",
  "shopping.books": "book-open",
  "shopping.gifts": "heart",
  "shopping.jewelry": "sparkles",
  "shopping.pets": "paw",
  "shopping.general": "shopping-bag",
};

function specTable(
  heading: string,
  extras: readonly string[],
): { key: string; labels: Record<string, string>; [extra: string]: unknown }[] {
  const markdown = readFileSync(SPEC, "utf8");
  const start = markdown.indexOf(heading);
  expect(start, heading).toBeGreaterThanOrEqual(0);
  const lines = markdown.slice(start).split("\n").slice(1);
  const rows: { key: string; labels: Record<string, string>; [extra: string]: unknown }[] = [];
  let header = false;
  for (const line of lines) {
    if (!line.startsWith("|")) {
      if (rows.length > 0) break;
      continue;
    }
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
    if (cells.every((cell) => /^-+$/.test(cell))) {
      header = true;
      continue;
    }
    if (!header) continue;
    const match = /^`([^`]+)`$/.exec(cells[0] ?? "");
    if (!match) continue;
    const row: { key: string; labels: Record<string, string>; [extra: string]: unknown } = {
      key: match[1]!,
      labels: Object.fromEntries(LOCALES.map((locale, index) => [locale, cells[index + 1]!])),
    };
    for (const [index, extra] of extras.entries()) {
      row[extra] = (cells[LOCALES.length + 1 + index] ?? "").replace(/^`|`$/g, "");
    }
    rows.push(row);
  }
  return rows;
}

describe("finances category catalogue", () => {
  it("seeds exactly 14 groups and 69 leaves with unique keys", () => {
    expect(FINANCES_GROUPS).toHaveLength(14);
    expect(FINANCES_CATEGORIES).toHaveLength(69);
    expect(new Set(FINANCES_GROUPS.map((row) => row.key)).size).toBe(14);
    expect(new Set(FINANCES_CATEGORIES.map((row) => row.key)).size).toBe(69);
  });

  it("matches the spec table key by key, label by label and icon/colour by icon/colour", () => {
    const groups = specTable("**Grupos (14).**", ["color_slot", "icon"]);
    const categories = specTable("**Hojas (69).**", ["icon"]);
    expect(groups).toHaveLength(14);
    expect(categories).toHaveLength(69);
    expect(
      FINANCES_GROUPS.map((row) => ({
        key: row.key,
        labels: row.labels,
        color_slot: row.color_slot,
        icon: row.icon,
      })),
    ).toEqual(groups);
    expect(
      FINANCES_CATEGORIES.map((row) => ({
        key: row.key,
        labels: row.labels,
        icon: row.icon,
      })),
    ).toEqual(categories);
  });

  it("gives every group a distinct valid colour slot and every group and leaf a real palette icon", () => {
    expect(FINANCES_COLOR_SLOTS).toEqual([
      "teal",
      "cyan",
      "amber",
      "orange",
      "rose",
      "emerald",
      "violet",
      "fuchsia",
      "blue",
      "sky",
      "slate",
      "red",
      "indigo",
      "lime",
    ]);
    expect(new Set(FINANCES_COLOR_SLOTS).size).toBe(FINANCES_COLOR_SLOTS.length);
    expect(new Set(FINANCES_GROUPS.map((group) => group.color_slot)).size).toBe(14);
    const used = new Set<string>();
    for (const group of FINANCES_GROUPS) {
      expect(FINANCES_COLOR_SLOTS, group.key).toContain(group.color_slot);
      expect(isFinancesIconKey(group.icon), `${group.key} ${group.icon}`).toBe(true);
      expect(iconPath(group.icon).length, group.key).toBeGreaterThan(0);
      used.add(group.icon);
    }
    expect(new Set(FINANCES_GROUPS.map((group) => group.color_slot))).toEqual(
      new Set(FINANCES_COLOR_SLOTS),
    );
    for (const category of FINANCES_CATEGORIES) {
      expect(isFinancesIconKey(category.icon), `${category.key} ${category.icon}`).toBe(true);
      expect(iconPath(category.icon).length, category.key).toBeGreaterThan(0);
      used.add(category.icon);
    }
    // Every catalogue icon lives in the shared registry and the Finances
    // catalogue uses 74 distinct glyphs from it.
    expect(used.size).toBe(74);
    for (const icon of used) {
      expect(ICON_NAMES, icon).toContain(icon);
      expect(isIconName(icon), icon).toBe(true);
      expect(iconPath(icon), icon).toMatch(/^[Mm]/);
      expect(iconPath(icon), icon).not.toMatch(/[<>]/);
    }
    expect(iconPath("does-not-exist")).toBe(iconPath(FINANCES_FALLBACK_ICON));
  });

  it("keeps every key well formed, every leaf under a real group and every direction closed", () => {
    const groupKeys = new Set(FINANCES_GROUPS.map((row) => row.key));
    for (const group of FINANCES_GROUPS) {
      expect(group.key).toMatch(/^[a-z_]+$/);
      expect(group.key).not.toContain(".");
      expect(group.sort_order).toBeGreaterThan(0);
    }
    for (const category of FINANCES_CATEGORIES) {
      expect(category.key).toMatch(/^[a-z_]+\.[a-z_]+$/);
      expect(groupKeys.has(category.group_key), category.key).toBe(true);
      expect(category.key.startsWith(`${category.group_key}.`), category.key).toBe(true);
      expect(["expense", "income", "internal"]).toContain(category.direction);
      expect(category.sort_order).toBeGreaterThan(0);
      if (category.group_key === "income") expect(category.direction).toBe("income");
      else if (category.group_key === "internal") expect(category.direction).toBe("internal");
      else expect(category.direction).toBe("expense");
    }
  });

  it("adds the eight shopping leaves after personal_care with expense direction and their labels and icons", () => {
    const shopping = FINANCES_CATEGORIES.filter((category) => category.group_key === "shopping");
    expect(shopping.map((category) => category.key)).toEqual([
      "shopping.clothing",
      "shopping.electronics",
      "shopping.personal_care",
      ...NEW_SHOPPING_KEYS,
    ]);
    const personalCare = shopping.find((category) => category.key === "shopping.personal_care")!;
    const ordered = [...shopping].sort((left, right) => left.sort_order - right.sort_order);
    expect(ordered.map((category) => category.key)).toEqual(shopping.map((category) => category.key));
    for (const key of NEW_SHOPPING_KEYS) {
      const category = FINANCES_CATEGORIES.find((row) => row.key === key);
      expect(category, key).toBeDefined();
      expect(category!.group_key).toBe("shopping");
      expect(category!.direction).toBe("expense");
      expect(category!.labels).toEqual(NEW_SHOPPING_LABELS[key]);
      expect(category!.label).toBe(NEW_SHOPPING_LABELS[key]!.en);
      expect(category!.icon).toBe(NEW_SHOPPING_ICONS[key]);
      expect(category!.sort_order).toBeGreaterThan(personalCare.sort_order);
    }
    const shoppingSorted = FINANCES_CATEGORIES.filter((category) => category.group_key === "shopping").sort(
      (left, right) => left.sort_order - right.sort_order,
    );
    expect(shoppingSorted.map((category) => category.key)).toEqual(shopping.map((category) => category.key));
  });

  it("adds the external transfers leaf under otros, separate from internal.transfer", () => {
    const category = FINANCES_CATEGORIES.find((row) => row.key === "otros.transferencias");
    expect(category).toBeDefined();
    expect(category!.group_key).toBe("otros");
    expect(category!.direction).toBe("expense");
    expect(category!.labels).toEqual(NEW_TRANSFER_LABELS);
    expect(category!.label).toBe("Transfers");
    expect(category!.icon).toBe("arrows-left-right");
    const varios = FINANCES_CATEGORIES.find((row) => row.key === "otros.varios")!;
    expect(category!.sort_order).toBeGreaterThan(varios.sort_order);
    const internal = FINANCES_CATEGORIES.find((row) => row.key === "internal.transfer")!;
    expect(internal.group_key).toBe("internal");
    expect(internal.direction).toBe("internal");
    expect(internal.labels.es).toBe("Traspaso entre cuentas propias");
    expect(category!.labels.es).toBe("Transferencias");
  });

  it("has every label translated in all nine locale files", () => {
    expect([...FINANCES_LOCALES].sort()).toEqual([...LOCALES].sort());
    for (const locale of LOCALES) {
      const path = resolve(ROOT, "locales", `${locale}.json`);
      expect(existsSync(path), locale).toBe(true);
      const copy = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>;
      for (const group of FINANCES_GROUPS) {
        expect(copy[group.label], `${locale} ${group.key}`).toBe(group.labels[locale]);
      }
      for (const category of FINANCES_CATEGORIES) {
        expect(copy[category.label], `${locale} ${category.key}`).toBe(category.labels[locale]);
      }
    }
  });

  it("serves the catalogue localized in the request locale with the five domains", () => {
    const spanish = localizedCatalogue("es-ES");
    expect(spanish.locale).toBe("es");
    expect(spanish.groups).toHaveLength(14);
    expect(spanish.leaves).toHaveLength(69);
    expect(spanish.categories).toBe(spanish.leaves);
    expect(spanish.groups[0]).toEqual({
      key: "home",
      label: "Hogar",
      sort_order: 1,
      color_slot: "teal",
      icon: "house",
    });
    expect(spanish.leaves.find((leaf) => leaf.key === "food.groceries")).toEqual({
      key: "food.groceries",
      group_key: "food",
      direction: "expense",
      label: "Supermercado",
      sort_order: 12,
      icon: "shopping-cart",
    });
    expect(spanish.groups.find((group) => group.key === "banca")).toEqual({
      key: "banca",
      label: "Ahorro e inversión",
      sort_order: 10,
      color_slot: "sky",
      icon: "piggy-bank",
    });
    expect(spanish.leaves.filter((leaf) => leaf.group_key === "banca")).toMatchObject([
      { key: "banca.savings", direction: "expense", label: "Ahorro" },
      { key: "banca.pots", direction: "expense", label: "Huchas" },
      { key: "banca.investment", direction: "expense", label: "Inversión" },
      { key: "banca.pensions", direction: "expense", label: "Pensiones" },
    ]);
    expect(spanish.leaves.find((leaf) => leaf.key === "finance.fees")?.group_key).toBe("finance");
    expect(spanish.attribute_domains).toEqual({
      nature: ["one_off", "subscription", "refund", "fee", "transfer"],
      recurring: ["yes", "no"],
      cost_type: ["fixed", "variable"],
      beneficiary: ["me", "partner", "children", "household", "others"],
      reimbursable: ["yes", "no", "pending"],
    });
    expect(spanish.attribute_domains).toBe(FINANCES_ATTRIBUTE_DOMAINS);

    const unknown = localizedCatalogue("xx");
    expect(unknown.locale).toBe("en");
    expect(unknown.groups[0]?.label).toBe("Home");
  });

  it("mirrors every catalogue icon in the generated Android icon map", () => {
    const android = readFileSync(
      resolve(
        ROOT,
        "../../apps/android/app/src/main/java/com/rferic/zero27apps/ui/icons/AppIcons.kt",
      ),
      "utf8",
    );
    const registry = JSON.parse(
      readFileSync(resolve(ROOT, "../../packages/core/src/icons/registry.json"), "utf8"),
    ) as { name: string; path: string }[];
    const used = new Set([
      ...FINANCES_GROUPS.map((group) => group.icon),
      ...FINANCES_CATEGORIES.map((category) => category.icon),
    ]);
    for (const icon of used) {
      const entry = registry.find((candidate) => candidate.name === icon);
      expect(entry, icon).toBeDefined();
      expect(iconPath(icon)).toBe(entry!.path);
      expect(android, icon).toContain(`"${icon}" to "${entry!.path}"`);
    }
  });

  it("keeps the frozen 1.7.0 upgrade and the 1.8.0 palette migration in sync", () => {
    const legacyColors: Record<string, string> = {
      home: "teal",
      utilities: "sky",
      food: "amber",
      vehicle: "slate",
      health: "rose",
      family: "emerald",
      leisure: "violet",
      shopping: "indigo",
      finance: "teal",
      banca: "emerald",
      internal: "slate",
      income: "emerald",
      otros: "slate",
      trabajo: "violet",
    };
    const legacy = readFileSync(resolve(ROOT, "sql/008-category-icons.sql"), "utf8");
    for (const group of FINANCES_GROUPS) {
      expect(legacy).toContain(`('${group.key}', '${legacyColors[group.key]}', '${group.icon}')`);
    }
    // 008 is frozen at the 1.7.0 catalogue: it carries the 60 base leaves only.
    for (const category of FINANCES_CATEGORIES.filter(
      (row) => !NEW_SHOPPING_KEY_SET.has(row.key) && !NEW_TRANSFER_KEY_SET.has(row.key),
    )) {
      expect(legacy).toContain(`('${category.key}', '${category.icon}')`);
    }
    for (const key of [...NEW_SHOPPING_KEYS, ...NEW_TRANSFER_KEYS]) {
      expect(legacy).not.toContain(key);
    }

    const upgrade = readFileSync(resolve(ROOT, "sql/009-category-palette.sql"), "utf8");
    const downgrade = readFileSync(resolve(ROOT, "sql/009-category-palette.down.sql"), "utf8");
    expect(upgrade).toContain(
      FINANCES_COLOR_SLOTS.map((slot) => `'${slot}'`).join(", "),
    );
    for (const group of FINANCES_GROUPS) {
      expect(upgrade).toContain(`('${group.key}', '${group.color_slot}')`);
      expect(downgrade).toContain(`('${group.key}', '${legacyColors[group.key]}')`);
    }
    expect(downgrade).toContain(
      "check (color_slot in ('teal', 'indigo', 'violet', 'amber', 'rose', 'emerald', 'sky', 'slate'))",
    );
  });

  it("maps all 14 slots in panel/PWA CSS with distinct readable light and dark colours", () => {
    const css = readFileSync(resolve(ROOT, "../../apps/admin/src/app/globals.css"), "utf8");
    const light = new Map<string, string>();
    const dark = new Map<string, string>();
    for (const slot of FINANCES_COLOR_SLOTS) {
      expect(css, `--module-${slot}`).toMatch(
        new RegExp(`--module-${slot}:\\s*light-dark\\(#([0-9a-fA-F]{6}),\\s*#([0-9a-fA-F]{6})\\);`),
      );
      const match = new RegExp(
        `--module-${slot}:\\s*light-dark\\(#([0-9a-fA-F]{6}),\\s*#([0-9a-fA-F]{6})\\);`,
      ).exec(css)!;
      light.set(slot, match[1]!.toLowerCase());
      dark.set(slot, match[2]!.toLowerCase());
      expect(css, `.fin-slot-${slot}`).toMatch(
        new RegExp(`\\.fin-slot-${slot}\\s*\\{\\s*--fin-slot:\\s*var\\(--module-${slot}\\);\\s*\\}`),
      );
    }
    expect(new Set(light.values()).size).toBe(14);
    expect(new Set(dark.values()).size).toBe(14);

    const luminance = (hex: string): number => {
      const raw = hex.replace("#", "");
      const channels = [0, 2, 4].map((index) => {
        const value = parseInt(raw.slice(index, index + 2), 16) / 255;
        return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
    };
    const contrast = (left: string, right: string): number => {
      const a = luminance(left);
      const b = luminance(right);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };
    for (const slot of FINANCES_COLOR_SLOTS) {
      for (const surface of ["#ffffff", "#f6f7f8"]) {
        expect(contrast(light.get(slot)!, surface), `${slot} light ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
      for (const surface of ["#0e0f11", "#08090a"]) {
        expect(contrast(dark.get(slot)!, surface), `${slot} dark ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("mirrors all 14 slot colours in Android with the same light/dark hex values", () => {
    const kotlin = readFileSync(
      resolve(
        ROOT,
        "../../apps/android/app/src/main/java/com/rferic/zero27apps/ui/screens/FinancesIcons.kt",
      ),
      "utf8",
    );
    const css = readFileSync(resolve(ROOT, "../../apps/admin/src/app/globals.css"), "utf8");
    const lightStart = kotlin.indexOf("financesSlotLightColors");
    const darkStart = kotlin.indexOf("financesSlotDarkColors");
    expect(lightStart).toBeGreaterThanOrEqual(0);
    expect(darkStart).toBeGreaterThan(lightStart);
    const lightBlock = kotlin.slice(lightStart, darkStart);
    const darkBlock = kotlin.slice(darkStart, kotlin.indexOf("/** Colour token for a catalogue colour slot"));
    const light = new Map<string, string>();
    const dark = new Map<string, string>();
    for (const slot of FINANCES_COLOR_SLOTS) {
      const cssMatch = new RegExp(
        `--module-${slot}:\\s*light-dark\\(#([0-9a-fA-F]{6}),\\s*#([0-9a-fA-F]{6})\\);`,
      ).exec(css)!;
      const lightMatch = new RegExp(`"${slot}" to Color\\(0xFF([0-9A-F]{6})\\)`).exec(lightBlock);
      const darkMatch = new RegExp(`"${slot}" to Color\\(0xFF([0-9A-F]{6})\\)`).exec(darkBlock);
      expect(lightMatch, `${slot} light`).not.toBeNull();
      expect(darkMatch, `${slot} dark`).not.toBeNull();
      expect(lightMatch![1]!.toLowerCase(), `${slot} light parity`).toBe(cssMatch[1]!.toLowerCase());
      expect(darkMatch![1]!.toLowerCase(), `${slot} dark parity`).toBe(cssMatch[2]!.toLowerCase());
      light.set(slot, lightMatch![1]!.toLowerCase());
      dark.set(slot, darkMatch![1]!.toLowerCase());
    }
    expect(new Set(light.values()).size).toBe(14);
    expect(new Set(dark.values()).size).toBe(14);
  });

  it("keeps the frozen SQL seed and the 1.13.0/1.14.0 migrations in sync with the generated catalogue", () => {
    const sql = readFileSync(resolve(ROOT, "sql/001-init.sql"), "utf8");
    const groupsBlock = sql.slice(
      sql.indexOf("insert into category_groups"),
      sql.indexOf("insert into categories"),
    );
    const categoriesBlock = sql.slice(
      sql.indexOf("insert into categories"),
      sql.indexOf("alter table accounts enable row level security"),
    );
    for (const group of FINANCES_GROUPS) {
      expect(sql.split(`('${group.key}'`).length - 1, group.key).toBeGreaterThanOrEqual(1);
      expect(groupsBlock).toContain(
        `('${group.key}', '${group.label}', ${group.sort_order}, '${group.color_slot}', '${group.icon}')`,
      );
    }
    // The 1.0.0 seed is frozen at the 60 base leaves with their original order.
    const baseCategories = FINANCES_CATEGORIES.filter(
      (category) => !NEW_SHOPPING_KEY_SET.has(category.key) && !NEW_TRANSFER_KEY_SET.has(category.key),
    );
    expect(baseCategories).toHaveLength(60);
    for (const [index, category] of baseCategories.entries()) {
      expect(categoriesBlock).toContain(
        `('${category.key}', '${category.group_key}', '${category.label}', '${category.direction}', ${index + 1}, '${category.icon}')`,
      );
    }
    const groupTuples = groupsBlock.match(/^\s+\(/gm) ?? [];
    const categoryTuples = categoriesBlock.match(/^\s+\(/gm) ?? [];
    expect(groupTuples).toHaveLength(14);
    expect(categoryTuples).toHaveLength(60);

    const upgrade = readFileSync(resolve(ROOT, "sql/014-shopping-categories.sql"), "utf8");
    const downgrade = readFileSync(resolve(ROOT, "sql/014-shopping-categories.down.sql"), "utf8");
    expect(upgrade).not.toMatch(/\bdo\b/i);
    expect(upgrade).toContain("insert into categories");
    expect(upgrade).toContain("where not exists");
    const upgradeTuples = upgrade.match(/^\s+\(/gm) ?? [];
    expect(upgradeTuples).toHaveLength(8);
    for (const key of NEW_SHOPPING_KEYS) {
      const category = FINANCES_CATEGORIES.find((row) => row.key === key)!;
      expect(upgrade).toContain(
        `('${category.key}', '${category.group_key}', '${category.label}', '${category.direction}', ${category.sort_order}, '${category.icon}')`,
      );
      expect(downgrade).toContain(`'${key}'`);
    }
    expect(downgrade).toContain("not exists (select 1 from rules");
    expect(downgrade).toContain("not exists (select 1 from movements");

    const transferUpgrade = readFileSync(resolve(ROOT, "sql/015-other-transfers.sql"), "utf8");
    const transferDowngrade = readFileSync(resolve(ROOT, "sql/015-other-transfers.down.sql"), "utf8");
    expect(transferUpgrade).not.toMatch(/\bdo\b/i);
    expect(transferUpgrade).toContain("insert into categories");
    expect(transferUpgrade).toContain("where not exists");
    expect(transferUpgrade.match(/^\s+\(/gm) ?? []).toHaveLength(1);
    const transfer = FINANCES_CATEGORIES.find((row) => row.key === "otros.transferencias")!;
    expect(transferUpgrade).toContain(
      `('${transfer.key}', '${transfer.group_key}', '${transfer.label}', '${transfer.direction}', ${transfer.sort_order}, '${transfer.icon}')`,
    );
    expect(transferDowngrade).toContain("'otros.transferencias'");
    expect(transferDowngrade).toContain("not exists (select 1 from rules");
    expect(transferDowngrade).toContain("not exists (select 1 from movements");
  });
});
