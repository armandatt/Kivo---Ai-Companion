'use client'

// NovaMarkdown: one renderer for what Nova writes (Tutor v2, Dec 2026). Used
// by the Tutor beside a note and by Nova's chat. It is the notes reader
// (note-body.tsx: GitHub-style Markdown, tables, KaTeX maths, callouts,
// links), so Nova's answers read in the notes' own typography in both
// themes, plus what an answer needs and a note does not:
//   - code blocks with the language, syntax highlighting and Copy;
//   - Mermaid diagrams, loaded only when an answer has one, parsed before
//     drawing (strict security, no HTML labels); one that does not parse is
//     left out and the text stands on its own;
//   - while an answer is being written, its unfinished end is closed or held
//     back (stream-heal.ts), so blocks never jump when they complete.
// Nothing the model writes is ever treated as HTML: the reader builds React
// elements; highlight.js escapes the code it marks up; Mermaid's SVG is
// drawn in strict mode.

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import c from 'highlight.js/lib/languages/c'
import cpp from 'highlight.js/lib/languages/cpp'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import python from 'highlight.js/lib/languages/python'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import go from 'highlight.js/lib/languages/go'
import rust from 'highlight.js/lib/languages/rust'
import { NoteBody, type CodeRender } from '../notes/note-body'
import { healPartial } from './stream-heal'
import { artifactBlock } from './note-artifacts'
import { isArtifactLang } from '@repo/api/nova/product/note-artifacts'

const LANGS = { bash, c, cpp, java, javascript, json, python, sql, typescript, go, rust }
for (const [name, def] of Object.entries(LANGS)) if (!hljs.getLanguage(name)) hljs.registerLanguage(name, def)
const ALIAS: Record<string, string> = { js: 'javascript', ts: 'typescript', py: 'python', sh: 'bash', shell: 'bash', 'c++': 'cpp', golang: 'go', rs: 'rust' }

export function highlighted(text: string, lang: string | undefined): { html: string; lang: string | null } {
  const name = lang ? ALIAS[lang] ?? lang : null
  if (name && hljs.getLanguage(name)) return { html: hljs.highlight(text, { language: name, ignoreIllegals: true }).value, lang: name }
  return { html: escapeHtml(text), lang: null }
}
const escapeHtml = (s: string) => s.split('&').join('&amp;').split('<').join('&lt;').split('>').join('&gt;')

export function CodeBlock({ text, lang }: { text: string; lang?: string }) {
  const [copied, setCopied] = useState(false)
  const out = useMemo(() => highlighted(text, lang), [text, lang])
  return (
    <figure className="nova-code my-4 overflow-hidden rounded-xl border border-[color:var(--note-rule)] bg-[color:var(--note-code-bg)]" data-nova-code={lang ?? ''}>
      <figcaption className="flex items-center justify-between border-b border-[color:var(--note-rule)] px-3 py-1.5 font-sans text-[11px] text-subtle">
        <span className="font-mono lowercase">{lang || 'code'}</span>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-foreground/70 transition-colors hover:bg-white/5 hover:text-foreground"
          onClick={() => { void navigator.clipboard?.writeText(text).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500) }).catch(() => {}) }}
          aria-label="Copy code"
          data-copy-code
        >
          {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />} {copied ? 'Copied' : 'Copy'}
        </button>
      </figcaption>
      {/* highlight.js output: the code escaped, with spans for its tokens. */}
      <pre className="overflow-x-auto px-4 py-3 font-mono text-[13px] leading-relaxed text-foreground/90"><code className="hljs" dangerouslySetInnerHTML={{ __html: out.html }} /></pre>
    </figure>
  )
}

// A diagram: drawn only if it parses; otherwise nothing (the text carries it).
let mermaidLoad: Promise<typeof import('mermaid').default> | null = null
const loadMermaid = () => (mermaidLoad ??= import('mermaid').then(m => {
  const dark = document.documentElement.dataset.kivoTheme === 'dark'
  m.default.initialize({ startOnLoad: false, securityLevel: 'strict', theme: dark ? 'dark' : 'neutral', htmlLabels: false, flowchart: { htmlLabels: false } })
  return m.default
}))
let diagrams = 0

// fallback: what to show when it does not parse (a note shows its source,
// so nothing the learner wrote disappears); an answer shows nothing.
export function MermaidBlock({ source, fallback = null }: { source: string; fallback?: ReactNode }) {
  const [svg, setSvg] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    loadMermaid()
      .then(async m => {
        const ok = await m.parse(source, { suppressErrors: true })
        if (!ok) throw new Error('parse')
        const { svg } = await m.render(`nova-diagram-${++diagrams}`, source)
        if (live) setSvg(svg)
      })
      .catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [source])
  if (failed) return <>{fallback}</>
  return svg
    ? <figure className="nova-diagram my-4 overflow-x-auto rounded-xl border border-[color:var(--note-rule)] p-3 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full" data-nova-diagram dangerouslySetInnerHTML={{ __html: svg }} />
    : <div className="my-4 h-24 animate-pulse rounded-xl bg-[color:var(--note-code-bg)]" aria-label="Drawing the diagram" data-nova-diagram-pending />
}

// Code blocks, diagrams and the interactive blocks (note-artifacts.tsx). In a
// note, a block that does not read is shown as its text.
export function codeRenderer(o: { inNote: boolean; onQuizAnswer?: (question: string, correct: boolean) => void } = { inNote: false }): CodeRender {
  return (text, lang, key) => {
    if (lang === 'mermaid') return <MermaidBlock key={key} source={text} fallback={o.inNote ? <CodeBlock text={text} lang="mermaid" /> : null} />
    if (isArtifactLang(lang)) return artifactBlock(lang!, text, key, o.onQuizAnswer) ?? <CodeBlock key={key} text={text} lang={lang} />
    return <CodeBlock key={key} text={text} lang={lang} />
  }
}
const renderCode = codeRenderer()

export function NovaMarkdown({ text, streaming = false, cite, className }: {
  text: string
  // Still being written: the unfinished end is closed or held back.
  streaming?: boolean
  // [S2] marks: drawn by the caller (numbered sources), or left out.
  cite?: (label: string, key: string) => ReactNode | null
  className?: string
}) {
  const body = streaming ? healPartial(text) : text
  return (
    <div className={`nova-markdown [&_.note-prose]:text-[15px] [&_.note-prose]:leading-[1.7] ${className ?? ''}`} data-nova-markdown={streaming ? 'streaming' : 'done'}>
      <NoteBody body={body} links={[]} cite={cite} code={renderCode} compact />
    </div>
  )
}
