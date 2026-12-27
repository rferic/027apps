/**
 * Provider consumption port: the panel asks one provider how much the server
 * consumes. Vercel is the only implementation (`vercel.ts`); the interface
 * exists so an instance that does not live on Vercel is not left without an
 * answer, not to write adapters nobody uses.
 *
 * The token is read-only and lives only on the server: adapters receive the
 * plaintext for the call, never return it and never log it or put it in a URL.
 */

export const PROVIDER_IDS = ["vercel"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

/** Outcome of a read, before the service stamps `readAt` and caches it. */
export type ProviderOutcomeState =
  | "ok"
  | "no_billing"
  | "no_data"
  | "invalid_credentials"
  | "provider_error";

/** A calendar day of billing in micros of `currency` (FOCUS daily grain). */
export interface DailyCharge {
  /** Provider billing day (`YYYY-MM-DD`, America/Los_Angeles for Vercel). */
  date: string;
  amountMicros: number;
}

/** One normalized usage metric the plan exposes. */
export interface ProviderMetric {
  /** Stable provider metric slug, e.g. `function_invocations`. */
  key: string;
  value: number;
  /** Canonical unit key (`count`, `hours`, `gb_hours`, `gb`), translated in the UI. */
  unit: string;
}

export interface ProviderReadOutcome {
  state: ProviderOutcomeState;
  currency: string | null;
  charges: DailyCharge[];
  metrics: ProviderMetric[];
  errorCode: string | null;
}

export interface ProviderVerifyResult {
  ok: boolean;
  reason?: "invalid_credentials" | "unavailable";
}

export interface ProviderReadInput {
  token: string;
  now: Date;
  /** Days of daily charges to request; defaults to 30 and is capped at 365. */
  rangeDays?: number;
}

export interface ProviderAdapter {
  readonly id: ProviderId;
  /**
   * Real read-only call made when saving a token. A token the provider refuses
   * or does not answer for is not accepted.
   */
  verify(token: string): Promise<ProviderVerifyResult>;
  /** Reads charges and usage; provider/network failures come back as outcomes, never throws. */
  read(input: ProviderReadInput): Promise<ProviderReadOutcome>;
}
