// Kio's public links, in one place: the footer, the Kio Connect guide and
// anything else that names a way to reach Kio read them from here.
//
// Only real, verified addresses go here. A social account Kio has not given
// yet stays `null` and is simply not shown; nothing is invented to fill a gap.

import { LEGAL_CONTACT } from '@/components/legal/to-confirm'

// The address Kio already publishes in its Terms and Privacy Policy.
export const CONTACT_EMAIL = LEGAL_CONTACT

export type SocialKey = 'x' | 'linkedin' | 'instagram' | 'youtube' | 'github' | 'telegram'

export interface SocialLink { key: SocialKey; label: string; url: string | null }

// To add one: put its full https address here. Until then it is not shown.
//   x          Kio's X (Twitter) profile
//   linkedin   Kio's LinkedIn company page
//   instagram  Kio's Instagram profile
//   youtube    Kio's YouTube channel (e.g. for the product demo)
//   github     a public Kio GitHub organisation, if there is one
//   telegram   a public Kio channel or community (not Nova's bot)
export const SOCIAL_LINKS: SocialLink[] = [
  { key: 'x',         label: 'Kio on X',         url: null },
  { key: 'linkedin',  label: 'Kio on LinkedIn',  url: null },
  { key: 'instagram', label: 'Kio on Instagram', url: null },
  { key: 'youtube',   label: 'Kio on YouTube',   url: null },
  { key: 'github',    label: 'Kio on GitHub',    url: null },
  { key: 'telegram',  label: 'Kio on Telegram',  url: null },
]

// A link is shown only when it is a plain https address.
export function isSafeExternal(url: string | null | undefined): url is string {
  if (!url) return false
  try { const u = new URL(url); return u.protocol === 'https:' && !u.username && !u.password } catch { return false }
}

export const visibleSocialLinks = (links: SocialLink[] = SOCIAL_LINKS) => links.filter((l): l is SocialLink & { url: string } => isSafeExternal(l.url))

// Kio's own pages that the footer's Connect column links to. (The Chrome
// Web Store listing is shown only through components/extension/store-button.tsx.)
export const PRODUCT_LINKS = {
  kivoConnect: '/integrations/kivo-connect',  // the public MCP setup guide
} as const
