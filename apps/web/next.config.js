import { fileURLToPath } from "node:url"

/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    unoptimized: true,
  },
  // three and simplex-noise are ESM-only; transpile them for SSR compatibility
  // @repo/api ships TypeScript source; the dashboard runs its companion rule.
  transpilePackages: ["three", "simplex-noise", "@repo/api"],
  // The monorepo root, where node_modules and the shared packages live. Next
  // looks for it itself, but stops at the nearest .git directory, and a stray
  // one inside this app would make it stop here and resolve nothing hoisted.
  turbopack: { root: fileURLToPath(new URL("../..", import.meta.url)) },
  // Sent with every page and response from this app. The app is never meant
  // to be shown inside another site's frame, and nothing it serves should be
  // read as a different content type than it declares.
  // thekio.in is the site (Release 2, 6 Dec 2026). Pages asked for on the old
  // domain move there for good (308), so search engines and bookmarks follow.
  // What installed clients and sign-in still call on the old domain is not
  // redirected: the API, OAuth and Connect (consent) pages, .well-known, and
  // Next's own assets.
  async redirects() {
    return [{
      // The Kio Connect guide's old address (before the rebrand), on any host.
      source: "/integrations/kivo-connect",
      destination: "/integrations/kio-connect",
      permanent: true,
    }, {
      source: "/:path((?!api/|api$|\\.well-known/|connect/|connect$|oauth/|_next/|favicon\\.ico|icon\\.svg|apple-icon\\.png).*)",
      has: [{ type: "host", value: "(www\\.)?thekivo\\.in" }],
      destination: "https://www.thekio.in/:path",
      permanent: true,
    }]
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }]
  },
  async rewrites() {
    const apiUrl = process.env.API_URL ?? "http://localhost:3001"

    return [
      // NOTE: every auth POST (/api/login, /api/signup, /api/signup/verify,
      // /api/signup/resend, /api/forgot-password, /api/reset-password) is
      // handled by a local route handler, not a rewrite: the handler checks
      // the request's origin and tells the API which browser is asking.
      {
        source: "/api/logout",
        destination: `${apiUrl}/api/logout`,
      },
      {
        source: "/api/me",
        destination: `${apiUrl}/api/me`,
      },
      {
        source: "/api/onboarding",
        destination: `${apiUrl}/api/onboarding`,
      },
      {
        source: "/api/auth/google",
        destination: `${apiUrl}/api/auth/google`,
      },
      {
        source: "/api/auth/google/callback",
        destination: `${apiUrl}/api/auth/google/callback`,
      },
      {
        source: "/api/dashboard",
        destination: `${apiUrl}/api/dashboard`,
      },
      {
        source: "/api/home",
        destination: `${apiUrl}/api/home`,
      },
      {
        source: "/api/goals",
        destination: `${apiUrl}/api/goals`,
      },
      {
        source: "/api/planner",
        destination: `${apiUrl}/api/planner`,
      },
      {
        source: "/api/coach",
        destination: `${apiUrl}/api/coach`,
      },
      {
        source: "/api/progress",
        destination: `${apiUrl}/api/progress`,
      },
      {
        source: "/api/insights",
        destination: `${apiUrl}/api/insights`,
      },
      {
        source: "/api/insights/weekly-reviews",
        destination: `${apiUrl}/api/insights/weekly-reviews`,
      },
      {
        source: "/api/creature",
        destination: `${apiUrl}/api/creature`,
      },
      {
        source: "/api/creature-rename",
        destination: `${apiUrl}/api/creature-rename`,
      },
      {
        source: "/api/creature/evolution",
        destination: `${apiUrl}/api/creature/evolution`,
      },
      {
        source: "/api/settings",
        destination: `${apiUrl}/api/settings`,
      },
      {
        source: "/api/settings/notifications",
        destination: `${apiUrl}/api/settings/notifications`,
      },
      {
        source: "/api/settings/password-reset",
        destination: `${apiUrl}/api/settings/password-reset`,
      },
      {
        source: "/api/usage",
        destination: `${apiUrl}/api/usage`,
      },
      {
        source: "/api/delete-account",
        destination: `${apiUrl}/api/delete-account`,
      },
      {
        source: "/api/nav",
        destination: `${apiUrl}/api/nav`,
      },
      {
        source: "/api/telegram",
        destination: `${apiUrl}/api/telegram`,
      },
      {
        source: "/api/telegram/generate-token",
        destination: `${apiUrl}/api/telegram/generate-token`,
      },
      {
        source: "/api/telegram/check-connection",
        destination: `${apiUrl}/api/telegram/check-connection`,
      },
      {
        source: "/api/nova/:path*",
        destination: `${apiUrl}/api/nova/:path*`,
      },
      // Billing: the account's plan, trial, checkout and portal. The
      // provider's webhook goes to the API's own address, not through here.
      {
        source: "/api/billing",
        destination: `${apiUrl}/api/billing`,
      },
      {
        source: "/api/billing/:path(trial|checkout|portal)",
        destination: `${apiUrl}/api/billing/:path`,
      },
      // Kio Connect (MCP for ChatGPT, Claude): the endpoint, OAuth and its
      // metadata live on the API and are reached through this origin, the
      // issuer, so the consent page can use the Kio session.
      { source: "/api/mcp", destination: `${apiUrl}/api/mcp` },
      { source: "/api/oauth/:path*", destination: `${apiUrl}/api/oauth/:path*` },
      { source: "/api/connect/:path*", destination: `${apiUrl}/api/connect/:path*` },
      { source: "/.well-known/oauth-protected-resource", destination: `${apiUrl}/.well-known/oauth-protected-resource` },
      { source: "/.well-known/oauth-protected-resource/api/mcp", destination: `${apiUrl}/.well-known/oauth-protected-resource/api/mcp` },
      { source: "/.well-known/oauth-authorization-server", destination: `${apiUrl}/.well-known/oauth-authorization-server` },
      {
        source: "/api/personality",
        destination: `${apiUrl}/api/personality`,
      },
      {
        source: "/api/journey",
        destination: `${apiUrl}/api/journey`,
      },
    ]
  },
}

export default nextConfig
