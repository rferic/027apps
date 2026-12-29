import { panelError, panelSuccess, type Translate } from "@027apps/routines/admin/shared";

/** `?error=` and `?ok=` route feedback for the Routines PWA screens. */
export function RoutinesNotice({
  code,
  kind,
  tr,
}: {
  code: string | null | undefined;
  kind: "error" | "ok";
  tr: Translate;
}) {
  const message = kind === "error" ? panelError(code ?? undefined, tr) : panelSuccess(code ?? undefined, tr);
  if (!message) return null;
  return (
    <p
      role={kind === "error" ? "alert" : "status"}
      data-code={kind === "error" ? (code ?? undefined) : undefined}
      className={
        kind === "error"
          ? "rounded-control border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive"
          : "rounded-control border border-success/40 bg-success/10 px-3 py-2 text-xs font-semibold text-success"
      }
    >
      {message}
    </p>
  );
}
