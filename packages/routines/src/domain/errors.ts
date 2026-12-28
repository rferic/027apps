/** Stable domain error codes mapped to API errors (ADR 0007, spec §9.1). */
export type RoutinesDomainErrorCode =
  | "validation_failed"
  | "insufficient_scope"
  | "not_found"
  | "occurrence_not_found"
  | "occurrence_open"
  | "occurrence_closed"
  | "owner_cannot_leave"
  | "owner_protected"
  | "snooze_limit_reached"
  | "forbidden"
  | "routine_paused";

export class RoutinesDomainError extends Error {
  constructor(
    readonly code: RoutinesDomainErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "RoutinesDomainError";
  }
}

export function validationError(
  field: string,
  message = `Invalid ${field}`,
  details?: Record<string, unknown>,
): RoutinesDomainError {
  return new RoutinesDomainError("validation_failed", message, { field, ...details });
}

export function isRoutinesDomainError(value: unknown): value is RoutinesDomainError {
  return value instanceof RoutinesDomainError;
}
