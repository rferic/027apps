"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form";
import { upgradeModule } from "@/lib/module-mutations";
import { runModuleUpgrade } from "@/lib/module-upgrade";
import type { MutationFailure } from "@/lib/mutation-result";

/**
 * Inline update action for a module row: applies the packaged version and
 * refreshes the server-rendered list so the version and button update together.
 * The Core checks the admin scope again; a failure stays next to the button.
 */
export function ModuleUpdateButton({
  moduleKey,
  version,
  messages,
}: {
  moduleKey: string;
  /** The packaged version the update applies. */
  version: string;
  messages: TranslationMap;
}) {
  const router = useRouter();
  const gate = useRef(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<MutationFailure | null>(null);

  async function handleUpgrade() {
    if (gate.current) return;
    setPending(true);
    setFailure(null);
    try {
      await runModuleUpgrade(gate, {
        moduleKey,
        mutate: upgradeModule,
        refresh: () => router.refresh(),
        onFailure: setFailure,
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="pointer-events-auto relative z-10 flex flex-col items-start gap-1">
      <Button
        type="button"
        variant="secondary"
        className="min-h-11"
        onClick={handleUpgrade}
        disabled={pending}
      >
        {t("Update", messages)} v{version}
      </Button>
      {failure ? (
        <FormAlert
          className="mt-1"
          message={t("We couldn't save the changes.", messages)}
          code={failure.code}
          requestId={failure.requestId}
          messages={messages}
        />
      ) : null}
    </div>
  );
}
