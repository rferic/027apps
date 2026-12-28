export interface ResolvedDbEnv {
  SUPABASE_DB_URL: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  [key: string]: string | undefined;
}

export function parseEnvFile(content: string): Record<string, string>;
export function parseSupabaseStatus(content: string): Record<string, string>;
export function resolveDbEnv(options?: {
  root?: string;
  env?: Record<string, string | undefined>;
  readFile?: (file: string) => string | null;
  runSupabaseStatus?: () => string | null;
}): ResolvedDbEnv;
