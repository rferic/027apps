import { OweDomainError } from "@027apps/owe-no/domain/errors.js";
import type { ImportFailure } from "@/lib/app/owe-no-import";

/**
 * Why the Splitwise preview or commit failed, as the upload route answers it.
 * The domain's own codes collapse into the few sentences the screen shows; the
 * guard's `maintenance` and `rate_limited` are not domain codes and come from
 * the route itself.
 */
export function importFailure(error: unknown): ImportFailure {
  if (error instanceof OweDomainError) {
    if (error.code === "not_found" || error.code === "forbidden") return "forbidden";
    if (error.code === "conflict") return "conflict";
    const code = error.details?.code;
    if (code === "file_too_large") return "file_too_large";
    if (code === "too_many_rows") return "too_many_rows";
    if (code === "invalid_rows") return "validation_failed";
    return "validation_failed";
  }
  return "failed";
}
