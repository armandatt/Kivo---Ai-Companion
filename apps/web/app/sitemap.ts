import type { MetadataRoute } from "next"

// The public pages, on thekio.in (the site's address from 6 Dec 2026).
const SITE = (process.env.NEXT_PUBLIC_APP_URL || "https://www.thekio.in").replace(/\/$/, "")

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date()
  return [
    { url: `${SITE}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE}/integrations/kivo-connect`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE}/signup`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ]
}
