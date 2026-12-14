import path from "node:path";
import type { NextConfig } from "next";

/**
 * Module packages are read with `readFile`, so the tracer cannot see them. The
 * trace root moves to the monorepo and every path a module can be read from is
 * included: manifests and install metadata, plus the SQL, docs, locales, icons
 * and admin pages the panel serves. Keeping the list explicit avoids shipping
 * the whole repository into every function.
 */
const MODULE_PACKAGE_FILES = [
  "../../packages/*/manifest.json",
  "../../packages/*/package.json",
  // The installer reads `docs.readme` from the package root (todo uses
  // README.md there), and an untraced file makes every install answer 500.
  "../../packages/*/README.md",
  "../../packages/*/sql/**/*",
  "../../packages/*/docs/**/*",
  "../../packages/*/locales/**/*",
  "../../packages/*/assets/**/*",
  "../../packages/*/admin/**/*",
];

const nextConfig: NextConfig = {
  // E2E runs its own dev server with a separate build directory. Sharing
  // `.next` with a production build leaves dev chunks that do not match the
  // server render, the client never hydrates and forms submit natively in a
  // reload loop. `pnpm build && playwright test` must work in the same tree.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  outputFileTracingRoot: path.join(__dirname, "../.."),
  outputFileTracingIncludes: { "/*": MODULE_PACKAGE_FILES },
  // The trace root is the monorepo, so workspace folders follow it into the
  // function. Tests and their harness never run there.
  outputFileTracingExcludes: {
    "/*": [
      "../../packages/db-tests/**",
      "../../packages/*/src/**/*.test.*",
      "../../packages/*/vitest.config.*",
      "../../packages/*/tsconfig.json",
    ],
  },
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Server actions stay at the 1 MB default: raising it lifted the cap for
  // every action, not just one. The Splitwise CSV upload (up to 2 MB) has its
  // own route handler under `/app/api/owe-no/[id]/import`, which enforces the
  // 2 MB file cap and the same origin check as the rest of `/app`.
  experimental: {
    serverActions: { bodySizeLimit: "1mb" },
  },
  // Dev-only: allow tunneled origins (remote validation from a phone), the
  // loopback IP and the local network. Next blocks dev assets and the HMR
  // socket from unknown cross-origin hosts, which stops the client from
  // hydrating (the language switcher would render but never run; the same
  // happens when the phone opens the LAN address). Matched on the Origin hostname.
  allowedDevOrigins: ["127.0.0.1", "*.trycloudflare.com", "*.ngrok-free.app", "*.ngrok.io", "192.168.1.*", "027apps.local", "027apps.test"],
  transpilePackages: ["@027apps/core", "@027apps/i18n", "@027apps/fixture", "@027apps/owe-no", "@027apps/finanzas"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return {
      // `/api/v1/notnow` and `/api/v1/oweno` are the modules' public routes
      // (each module's public slug). `/api/v1/todo` and `/api/v1/owe-no` are the
      // deprecated ones: the Android app in production still calls them, so they
      // are rewritten internally to the canonical handler.
      //
      // A rewrite, never a redirect. A 308 on a POST breaks the app: Ktor does
      // not follow redirects for unsafe methods by default. The rewrite keeps
      // the URL the client sees, the method and the body untouched, so guards,
      // scopes, rate limit and idempotency are the canonical ones. Removing
      // either entry is a breaking change for shipped clients.
      beforeFiles: [
        {
          source: "/api/v1/todo/:path*",
          destination: "/api/v1/notnow/:path*",
        },
        {
          source: "/api/v1/owe-no/:path*",
          destination: "/api/v1/oweno/:path*",
        },
        // Static mockup pages live as `public/<dir>/index.html`; Next only
        // resolves the file path directly, so rewrite the directory URL the
        // owner opens (`/mockups/finanzas/`) to its index.
        {
          source: "/mockups/finanzas",
          destination: "/mockups/finanzas/index.html",
        },
        {
          source: "/mockups/finanzas/",
          destination: "/mockups/finanzas/index.html",
        },
      ],
    };
  },
  async redirects() {
    // The panel sections now live under `/panel`; old bookmarks keep working.
    return ["modules", "members", "categories", "invitations", "keys", "settings", "docs"].map(
      (section) => ({
        source: `/${section}/:path*`,
        destination: `/panel/${section}/:path*`,
        permanent: false,
      }),
    );
  },
  async headers() {
    return [
      {
        // Baseline hardening for every response (CSP lives in proxy.ts because
        // its nonce must rotate per request).
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          // No panel feature uses these browser APIs; HSTS is sent by the platform.
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        // An HTTP header overrides the page's `<meta name="referrer">`, so the
        // metadata alone would still leak the invitation token in the Referer
        // when the user follows an outbound link. Declared after the global
        // rule because Next applies the last matching entry: with
        // `no-referrer` the token never leaves the URL. `X-Robots-Tag` mirrors
        // `metadata.robots` for crawlers that ignore the meta tag.
        //
        // The same applies to every page whose URL carries a credential or a
        // recovery token, and to the phone-migration link in the path.
        source: "/invite/:token",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/migrate/:token",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        // The recovery token travels in the query string of this one.
        source: "/auth/confirm",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/forgot-password",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/reset-password",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/welcome",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default nextConfig;
