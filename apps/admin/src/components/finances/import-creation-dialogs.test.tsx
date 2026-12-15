import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { AddBankAccountDialog, CreateAccountDialog } from "./import-creation-dialogs";

const messages = JSON.parse(
  readFileSync(
    new URL("../../../../../packages/finances/locales/es.json", import.meta.url),
    "utf8",
  ),
) as TranslationMap;

const ACCOUNT = "11111111-1111-4111-8111-111111111111";

describe("Finances import creation dialogs", () => {
  it("renders nothing while closed and the create-account form when open", () => {
    expect(
      renderToStaticMarkup(
        <CreateAccountDialog
          open={false}
          onOpenChange={() => undefined}
          currencies={["EUR", "USD"]}
          defaultCurrency="EUR"
          messages={messages}
          onCreated={vi.fn()}
        />,
      ),
    ).toBe("");
    const html = renderToStaticMarkup(
      <CreateAccountDialog
        open
        onOpenChange={() => undefined}
        currencies={["EUR", "USD"]}
        defaultCurrency="EUR"
        messages={messages}
        onCreated={vi.fn()}
      />,
    );
    expect(html).toContain("Nueva cuenta");
    expect(html).toContain('data-testid="finances-import-account-name"');
    expect(html).toContain("Moneda");
    expect(html).toContain("Crear cuenta");
    expect(html).toContain("Cancelar");
  });

  it("renders the add-bank-account form for the selected account", () => {
    const html = renderToStaticMarkup(
      <AddBankAccountDialog
        open
        onOpenChange={() => undefined}
        accountId={ACCOUNT}
        accountName="Familia"
        messages={messages}
        onCreated={vi.fn()}
      />,
    );
    expect(html).toContain("Añadir cuenta bancaria");
    expect(html).toContain("Familia");
    expect(html).toContain('data-testid="finances-import-bank-name"');
    expect(html).toContain("Entidad");
    expect(html).toContain("Últimos 4 dígitos del IBAN");
  });
});
