import type { Metadata } from "next";
import { AiIntegration } from "@/components/landing/ai-integration";
import { landingMetadata } from "@/lib/landing/metadata";
import { requestLocale } from "@/lib/request-locale";
import { requestOrigin } from "@/lib/request-origin";
import "../../landing.css";

/** The language and the instance address come from the request: no static shell. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();
  return landingMetadata(locale, "ai");
}

/**
 * How the people of this instance connect their own assistant: OAuth, no keys.
 * The MCP address is read from the request, so every deployment shows its own.
 */
export default async function AiIntegrationPage() {
  const [locale, origin] = await Promise.all([requestLocale(), requestOrigin()]);
  return <AiIntegration locale={locale} mcpUrl={`${origin}/mcp`} />;
}
