import type { MetadataRoute } from "next"

// Search engines read the public pages only; the signed-in app and the API
// are not for search results.
const SITE = (process.env.NEXT_PUBLIC_APP_URL || "https://www.thekio.in").replace(/\/$/, "")
const APP = ["/api/", "/home", "/today", "/coach", "/journey", "/progress", "/goals", "/creature", "/settings", "/profile", "/planner", "/calendar", "/focus", "/knowledge", "/map", "/notes", "/saved", "/learning-dna", "/guide", "/build", "/templates", "/connect", "/assistants", "/telegram", "/onboarding", "/quiz", "/forgot-password", "/reset-password"]

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: APP }],
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  }
}
