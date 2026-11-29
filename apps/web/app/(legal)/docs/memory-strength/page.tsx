import type { Metadata } from "next"
import Link from "next/link"
import { KivoWordmark } from "@/components/brand/kivo-brand"
import { MEMORY, RATING_WORD, type Rating } from "@repo/api/nova/engines/memory-strength.config"

export const metadata: Metadata = {
  title: "Memory strength · Kivo",
  description: "How Kivo estimates how likely you are to remember a topic today, from your own focus sessions and ratings.",
}

const RATINGS: Rating[] = ["struggled", "okay", "good", "crushed_it"]
const pct = (n: number) => `${Math.round(n * 100)}%`

// The public explainer for the bar on a topic (MASTERY_V2, 29 Nov). Every
// number here is read from engines/memory-strength.config.ts, so the page
// and the maths never disagree. Mirrored in docs/product/MASTERY.md.
export default function MemoryStrengthPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-20 pt-10 text-foreground sm:px-6">
      <Link href="/" aria-label="Kivo home"><KivoWordmark /></Link>
      <h1 className="mt-10 text-3xl font-semibold tracking-tight">Memory strength</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-foreground/75">The bar on a topic answers one question: <strong>how likely you are to remember it today</strong>. It is not how much of the topic you have covered (that is its status, which you set: Not started, In progress, Completed), and it is not time spent. A topic can be Completed and still be Getting there: you finished it, and it is fading.</p>

      <h2 className="mt-10 text-lg font-semibold">How it is worked out</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-foreground/75">Each topic has a <strong>stability</strong>: how many days your memory of it lasts before it fades noticeably. Every finished focus session of {MEMORY.minMinutes} minutes or more on the topic, with your answer to “How did it go?”, changes it.</p>
      <pre className="mt-4 overflow-x-auto rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm">strength = e^(−days since last study ÷ stability)</pre>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-foreground/60"><tr><th className="py-2 pr-4 font-medium">Your rating</th><th className="py-2 pr-4 font-medium">First session: stability</th><th className="py-2 font-medium">Each later session</th></tr></thead>
          <tbody className="divide-y divide-white/8">
            {RATINGS.map(r => <tr key={r}><td className="py-2 pr-4">{RATING_WORD[r]}</td><td className="py-2 pr-4">{MEMORY.firstStability[r]} day{MEMORY.firstStability[r] === 1 ? "" : "s"}</td><td className="py-2">× {MEMORY.growth[r]}</td></tr>)}
          </tbody>
        </table>
      </div>
      <ul className="mt-4 list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed text-foreground/75">
        <li>A session less than {MEMORY.crammingHours} hours after the one before counts at half effect: cramming adds less.</li>
        <li>Stability never goes past {MEMORY.maxStabilityDays} days, and a session never lowers it.</li>
        <li>Your next review is when strength would fall to {pct(MEMORY.reviewAt)}: about {(Math.log(1 / MEMORY.reviewAt)).toFixed(2)} × stability after your last session.</li>
        <li>A session you didn’t rate counts as {RATING_WORD[MEMORY.unratedAs]}, and the topic’s working says so.</li>
      </ul>

      <h2 className="mt-10 text-lg font-semibold">The labels</h2>
      <ul className="mt-2 space-y-1.5 text-[15px] text-foreground/75">
        <li><strong>Strong</strong>: {pct(MEMORY.strongFrom)} or more (never after a single session)</li>
        <li><strong>Solid</strong>: {pct(MEMORY.solidFrom)} to {Math.round(MEMORY.strongFrom * 100) - 1}%</li>
        <li><strong>Getting there</strong>: {pct(MEMORY.gettingThereFrom)} to {Math.round(MEMORY.solidFrom * 100) - 1}%</li>
        <li><strong>Shaky</strong>: under {pct(MEMORY.gettingThereFrom)}</li>
        <li><strong>New</strong>: no finished session yet, so no bar</li>
      </ul>

      <h2 className="mt-10 text-lg font-semibold">An example</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-foreground/75">Your first session on a topic, rated Good: stability starts at {MEMORY.firstStability.good} days. Three days later, rated Okay: {MEMORY.firstStability.good} × {MEMORY.growth.okay} = {(MEMORY.firstStability.good * MEMORY.growth.okay).toFixed(1)} days. Two days after that, strength is e^(−2 ÷ {(MEMORY.firstStability.good * MEMORY.growth.okay).toFixed(1)}) = {Math.round(Math.exp(-2 / (MEMORY.firstStability.good * MEMORY.growth.okay)) * 100)}%.</p>

      <h2 className="mt-10 text-lg font-semibold">What it is not</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-foreground/75">Your ratings are your own, so this is an estimate, not a test score. With only one session it is marked as an early estimate. Your topic’s status never changes it, and it never changes your status. Open a topic on your Knowledge Map to see its working with your own numbers. Claude and ChatGPT, through Kivo Connect, get the same numbers and working.</p>
    </main>
  )
}
