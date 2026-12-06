import type { Metadata } from "next"
import { headers } from "next/headers"
import { multiCurrencyEnabled } from "@repo/api/billing/plans"
import { Header } from "@/components/header"
import { LandingHero } from "@/components/landing/hero"
import { BuildSection, Capabilities, CreatureSection, ExtensionSection, FocusSection, Journey, MapSection, MentorSection, NotesSection, UseCases, WorkspaceSection } from "@/components/landing/sections"
import { Pricing } from "@/components/pricing"
import { FAQ } from "@/components/faq"
import { FinalCTA } from "@/components/final-cta"
import { Footer } from "@/components/footer"

// The landing page tells one story: Kio is a learning OS with an AI-powered
// second brain. Nova builds it with you, the map is the second brain itself, then
// one topic seen whole (mapped, understood and planned), learning from notes and
// papers, saving what you read (Nova for Chrome), then the loop that keeps it going (Nova writes first on Telegram,
// the focus room, the creature's world), then the rest. The sections share one background, lit down the page. Each product section has a working sample
// preview (components/landing); they run in the browser and save nothing.
// The visitor's country picks the currency shown in Pricing once multi-currency
// is on; until then nothing is read and the page stays static.
export const metadata: Metadata = { alternates: { canonical: "/" } }

// Who and what Kio is, for search engines (schema.org): the product, its maker
// and the site, so a search for "Kio" finds thekio.in.
const SITE = (process.env.NEXT_PUBLIC_APP_URL || "https://www.thekio.in").replace(/\/$/, "")
const STRUCTURED = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": `${SITE}/#org`, name: "Kio", legalName: "KIO LABS PRIVATE LIMITED", url: `${SITE}/`, logo: `${SITE}/apple-icon.png`, email: "contact@thekio.in",
      address: { "@type": "PostalAddress", streetAddress: "K-1137, Sector K, Ashiyana, LDA Colony", addressLocality: "Lucknow", postalCode: "226012", addressRegion: "Uttar Pradesh", addressCountry: "IN" } },
    { "@type": "WebSite", "@id": `${SITE}/#site`, name: "Kio", alternateName: ["Kio app", "Kio AI"], url: `${SITE}/`, publisher: { "@id": `${SITE}/#org` } },
    { "@type": "SoftwareApplication", name: "Kio", applicationCategory: "EducationalApplication", operatingSystem: "Web, Chrome", url: `${SITE}/`, publisher: { "@id": `${SITE}/#org` },
      description: "Kio is an AI second brain for learners: a Knowledge Map of everything you study, an AI tutor grounded in your notes, and Nova, who plans your day. Works in ChatGPT and Claude.",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } },
  ],
}

export default async function Home() {
  const country = multiCurrencyEnabled() ? (await headers()).get("x-vercel-ip-country") : null
  return (
    <div className="min-h-screen bg-background">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED) }} />
      <Header />
      <main className="relative" style={{ background: '#060810' }}>
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute left-1/2 top-[90vh] h-[60rem] w-[70rem] max-w-full -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(0,229,160,0.06),transparent)]" />
          <div className="absolute left-0 top-[35%] h-[50rem] w-[50rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(99,102,241,0.05),transparent)]" />
          <div className="absolute right-0 top-[58%] h-[56rem] w-[56rem] translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(0,229,160,0.05),transparent)]" />
        </div>
        <LandingHero />
        <BuildSection />
        <MapSection />
        <WorkspaceSection />
        <NotesSection />
        <ExtensionSection />
        <MentorSection />
        <FocusSection />
        <CreatureSection />
        <Capabilities />
        <UseCases />
        <Journey />
        <Pricing country={country} />
        <FAQ />
        <FinalCTA />
      </main>
      <Footer />
    </div>
  )
}
