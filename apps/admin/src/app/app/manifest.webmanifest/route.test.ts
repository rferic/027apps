import { describe, expect, it } from "vitest";
import { GET } from "./route";
import { MANIFEST_CONTENT_TYPE } from "@/lib/pwa/manifest";

function request(headers: Record<string, string>): Request {
  return new Request("https://027apps.test/app/manifest.webmanifest", { headers });
}

describe("GET /app/manifest.webmanifest", () => {
  it("answers the installable manifest with the /app scope", async () => {
    const response = await GET(request({ "accept-language": "en-US,en;q=0.9" }));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(MANIFEST_CONTENT_TYPE);
    expect(response.headers.get("vary")).toBe("Cookie, Accept-Language");

    const manifest = await response.json();
    expect(manifest.scope).toBe("/app/");
    expect(manifest.start_url).toBe("/app/");
    expect(manifest.start_url.startsWith(manifest.scope)).toBe(true);
    expect(manifest.id).toBe("/app/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.lang).toBe("en");
  });

  it("resolves the locale from Accept-Language", async () => {
    const response = await GET(request({ "accept-language": "es-ES,es;q=0.9,en;q=0.8" }));

    await expect(response.json()).resolves.toMatchObject({ lang: "es" });
  });

  it("lets the locale cookie win over the header", async () => {
    const response = await GET(
      request({ cookie: "027_locale=fr", "accept-language": "de-DE,de;q=0.9" }),
    );

    await expect(response.json()).resolves.toMatchObject({ lang: "fr" });
  });
});
