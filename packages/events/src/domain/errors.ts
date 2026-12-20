/** Stable domain error codes mapped to API errors (ADR 0007, spec §9.1). */
export type EventsDomainErrorCode =
  | "validation_failed"
  | "not_found"
  | "forbidden"
  | "source_managed"
  | "owner_cannot_leave";

export class EventsDomainError extends Error {
  constructor(
    readonly code: EventsDomainErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "EventsDomainError";
  }
}

export function validationError(
  message: string,
  details?: Record<string, unknown>,
): EventsDomainError {
  return new EventsDomainError("validation_failed", message, details);
}
